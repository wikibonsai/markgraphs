import assert from 'node:assert/strict';

import * as tree from '../../src/tree';
import type { Dom } from '../dom';
import { dom, frame, undom } from '../dom';

/**
 * what a user of a mount can see: the host, the labels on it, what is open, and what the hooks were
 * told
 */
interface MountFacts {
  host: { classes: string; paper: string | undefined; canvases: number };
  /** each label as `index:name`, in index order */
  labels: string[];
  /** each fold toggle as `index:expanded` */
  toggles: string[];
  dots: number;
  visible: number;
  open: boolean[];
  events: string[];
}

interface MountCase {
  tree?: tree.TreeInput;
  /** the host's width and height */
  size?: [number, number];
  opts?: tree.MountOpts;
  /** hooks beyond the pick, fold, hover and moved ones, each telling `events` */
  hooks?: (events: string[]) => tree.MountOpts;
  act?: (m: tree.TreeMount, d: Dom, events: string[]) => void;
  expected: MountFacts;
}

interface ReadCase {
  tree?: tree.TreeInput;
  /** the host's width and height */
  size?: [number, number];
  opts?: tree.MountOpts;
  act?: (m: tree.TreeMount, d: Dom) => void;
  /** what is compared, read after the act and a frame */
  read: (m: tree.TreeMount, d: Dom) => unknown;
  expected: unknown;
}

/** the view a frame was drawn with, its look left out */
interface ViewFacts {
  W: number; H: number; dpr: number;
  k: number; kx: number; tx: number; ty: number;
  tall: number; wide: number;
  inset: tree.Inset;
}

interface ThrowCase {
  /** how many canvases get a 2d context */
  contexts: boolean | number;
  tree: tree.TreeInput;
  error: RegExp;
}

interface HostKeptCase {
  /** how many canvases get a 2d context */
  contexts: boolean | number;
  tree: tree.TreeInput;
}

interface CallThrowCase {
  call: (m: tree.TreeMount) => void;
  error: RegExp;
}

interface OtherDocumentCase {
  /** the style elements in the head of the host's document, then of the global one */
  expected: [number, number];
}

interface NoDocumentCase {
  error: RegExp;
}

/** r > (a-b > c, d), e */
const TREE: tree.TreeNode = {
  name: 'r', children: [
    { name: 'a-b', children: [{ name: 'c', children: [] }, { name: 'd', children: [] }] },
    { name: 'e', children: [] },
  ],
};
const ALL: string[] = ['0:r', '1:a b', '2:c', '3:d', '4:e'];
const NODES: number[] = [0, 1, 2, 3, 4];
const HOST: MountFacts['host'] = { classes: 'mg', paper: 'dark', canvases: 1 };
/** TREE as mounted: every branch open, nothing told */
const WHOLE: MountFacts = {
  host: HOST,
  labels: ALL,
  toggles: ['0:true', '1:true'],
  dots: 0,
  visible: 5,
  open: [true, true, false, false, false],
  events: [],
};
/** TREE with a-b folded */
const FOLDED: MountFacts = {
  ...WHOLE,
  labels: ['0:r', '1:a b', '4:e'],
  toggles: ['0:true', '1:false'],
  visible: 3,
  open: [true, false, false, false, false],
};

function facts(m: tree.TreeMount, d: Dom, events: string[]): MountFacts {
  const of = (selector: string, key: string): string[] => {
    const pairs: [number, string][] = [...d.host.querySelectorAll<HTMLElement>(selector)].map(
      (e: HTMLElement): [number, string] => [
        Number(e.dataset[key]),
        key === 'i' ? e.textContent ?? '' : e.getAttribute('aria-expanded') ?? '',
      ],
    );
    pairs.sort((a: [number, string], b: [number, string]): number => a[0] - b[0]);
    return pairs.map(([i, v]: [number, string]): string => `${i}:${v}`);
  };
  return {
    host: {
      classes: d.host.className,
      paper: d.host.dataset.paper,
      canvases: d.host.querySelectorAll('canvas').length,
    },
    labels: of('.lab .nm', 'i'),
    toggles: of('.lab .tg', 't'),
    dots: d.host.querySelectorAll('.dots i').length,
    visible: m.visible(),
    open: m.model.names.map((_: string, i: number): boolean => m.isOpen(i)),
    events,
  };
}

const hooks = (events: string[]): tree.MountOpts => ({
  onPick: (i: number): void => { events.push(`pick ${i}`); },
  onUnpick: (): void => { events.push('unpick'); },
  onFold: (i: number, open: boolean): void => { events.push(`fold ${i} ${open}`); },
  onHover: (i: number): void => { events.push(`hover ${i}`); },
  onMoved: (): void => { events.push('moved'); },
});

function view(m: tree.TreeMount): ViewFacts {
  const f: tree.Frame = m.frame();
  return {
    W: f.W,
    H: f.H,
    dpr: f.dpr,
    k: f.k,
    kx: f.kx,
    tx: f.tx,
    ty: f.ty,
    tall: f.tall,
    wide: f.wide,
    inset: f.inset,
  };
}
/** the scale and offsets a frame was drawn with */
function placed(m: tree.TreeMount): tree.ViewTarget {
  const f: tree.Frame = m.frame();
  return { k: f.k, tx: f.tx, ty: f.ty };
}
const scale = (m: tree.TreeMount): number => m.frame().k;

const key = (d: Dom, target: EventTarget, k: string, mods: KeyboardEventInit = {}): void => {
  target.dispatchEvent(new d.window.KeyboardEvent('keydown', { key: k, bubbles: true, ...mods }));
};
// (jsdom has no PointerEvent: a MouseEvent with the pointer's fields)
const pointer = (d: Dom, target: EventTarget, type: string, at: [number, number]): void => {
  const e: MouseEvent = new d.window.MouseEvent(type, {
    clientX: at[0],
    clientY: at[1],
    bubbles: true,
    button: 0,
  });
  Object.assign(e, { pointerId: 1, pointerType: 'mouse' });
  target.dispatchEvent(e);
};
function nameOf(d: Dom, i: number): HTMLElement {
  return d.host.querySelector(`.lab .nm[data-i="${i}"]`) as HTMLElement;
}
/** the style elements in a document's head */
function styles(d: Dom): number {
  return d.window.document.head.querySelectorAll('style[data-markgraphs]').length;
}

describe('contract: a tree mounted on a host', () => {

  afterEach(() => { undom(); });

  const testMount = (cse: MountCase) => (): void => {
    const d: Dom = dom(...(cse.size ?? [800, 600]));
    const events: string[] = [];
    const m: tree.TreeMount = tree.mountTree(d.host, cse.tree ?? TREE, {
      reducedMotion: true,
      ...hooks(events),
      ...cse.hooks?.(events),
      ...cse.opts,
    });
    cse.act?.(m, d, events);
    frame(d);
    assert.deepStrictEqual(facts(m, d, events), cse.expected);
  };

  const testRead = (cse: ReadCase) => (): void => {
    const d: Dom = dom(...(cse.size ?? [800, 600]));
    const m: tree.TreeMount = tree.mountTree(d.host, cse.tree ?? TREE, {
      reducedMotion: true,
      ...cse.opts,
    });
    frame(d);
    cse.act?.(m, d);
    frame(d);
    assert.deepStrictEqual(cse.read(m, d), cse.expected);
  };

  const testThrows = (cse: ThrowCase) => (): void => {
    const d: Dom = dom(800, 600, cse.contexts);
    assert.throws(() => tree.mountTree(d.host, cse.tree), cse.error);
  };

  const testHostKept = (cse: HostKeptCase) => (): void => {
    const d: Dom = dom(800, 600, cse.contexts);
    // (the wording is pinned by testThrows)
    assert.throws(() => tree.mountTree(d.host, cse.tree));
    assert.deepStrictEqual(
      { classes: d.host.className, children: d.host.childNodes.length },
      { classes: '', children: 0 },
    );
  };

  const testCallThrows = (cse: CallThrowCase) => (): void => {
    const d: Dom = dom();
    const m: tree.TreeMount = tree.mountTree(d.host, TREE, { reducedMotion: true });
    frame(d);
    assert.throws(() => cse.call(m), cse.error);
  };

  const testOtherDocument = (cse: OtherDocumentCase) => (): void => {
    const own: Dom = dom();
    // (the second dom's window and document are the globals)
    const globals: Dom = dom();
    tree.mountTree(own.host, TREE);
    assert.deepStrictEqual([styles(own), styles(globals)], cse.expected);
  };

  /** a host whose `ownerDocument` is null, as a document node's is */
  const testNoDocument = (cse: NoDocumentCase) => (): void => {
    const d: Dom = dom();
    Object.defineProperty(d.host, 'ownerDocument', { value: null });
    assert.throws(() => tree.mountTree(d.host, TREE), { message: cse.error });
  };

  describe('happy path', () => {

    it('a mount draws a label per node, every branch open', testMount({ expected: WHOLE }));

    it('a mount wears the paper it is given', testMount({
      opts: { paper: 'light' },
      expected: { ...WHOLE, host: { ...HOST, paper: 'light' } },
    }));

    it('toggle folds a branch and tells onFold', testMount({
      act: (m: tree.TreeMount): void => { m.toggle(1); },
      expected: { ...FOLDED, events: ['fold 1 false'] },
    }));

    it('collapseAll folds every branch under the root', testMount({
      act: (m: tree.TreeMount): void => { m.collapseAll(); },
      expected: FOLDED,
    }));

    it('expandAll opens every branch again', testMount({
      act: (m: tree.TreeMount): void => { m.collapseAll(); m.expandAll(); },
      expected: WHOLE,
    }));

    it('select picks and tells onPick; select(-1) drops it and tells onUnpick', testMount({
      act: (m: tree.TreeMount): void => { m.select(2); m.select(-1); },
      expected: { ...WHOLE, events: ['pick 2', 'unpick'] },
    }));

    it('reset opens the defaults and drops the pick', testMount({
      act: (m: tree.TreeMount): void => { m.select(2); m.toggle(1); m.reset(); },
      expected: { ...WHOLE, events: ['pick 2', 'fold 1 false', 'unpick'] },
    }));

    it('reveal opens a node\'s ancestors and picks it', testMount({
      act: (m: tree.TreeMount): void => { m.collapseAll(); m.reveal(3); },
      expected: { ...WHOLE, events: ['pick 3'] },
    }));

    it('focusBranch opens a folded branch', testMount({
      act: (m: tree.TreeMount): void => { m.toggle(1); m.focusBranch(1); },
      expected: { ...WHOLE, events: ['fold 1 false', 'fold 1 true'] },
    }));

    it('find takes a name as read, its dashes as spaces', testMount({
      act: (m: tree.TreeMount): void => { m.select(m.find('a b')); },
      expected: { ...WHOLE, events: ['pick 1'] },
    }));

    it('setPaper wears the next paper', testMount({
      act: (m: tree.TreeMount): void => { m.setPaper('light'); },
      expected: { ...WHOLE, host: { ...HOST, paper: 'light' } },
    }));

    it('setData draws the next tree in place of the last', testMount({
      act: (m: tree.TreeMount): void => { m.setData({ names: ['x', 'y'], parents: [-1, 0] }); },
      expected: {
        ...WHOLE,
        labels: ['0:x', '1:y'],
        toggles: ['0:true'],
        visible: 2,
        open: [true, false],
      },
    }));

    it('decorate puts its dots under a name', testMount({
      opts: { decorate: (i: number): string[] => i === 2 ? ['#f00', '#0f0'] : [] },
      expected: { ...WHOLE, dots: 2 },
    }));

    it('dispose leaves the host as it was', testMount({
      act: (m: tree.TreeMount): void => { m.dispose(); },
      expected: {
        ...WHOLE,
        host: { classes: '', paper: undefined, canvases: 0 },
        labels: [],
        toggles: [],
      },
    }));

    it('a name click picks it and tells onPick', testMount({
      act: (m: tree.TreeMount, d: Dom): void => { frame(d); nameOf(d, 2).click(); },
      expected: { ...WHOLE, events: ['pick 2'] },
    }));

    it('a knot click folds its branch and tells onFold', testMount({
      act: (m: tree.TreeMount, d: Dom): void => {
        frame(d);
        (d.host.querySelector('.lab .tg[data-t="1"]') as HTMLElement).click();
      },
      expected: { ...FOLDED, events: ['fold 1 false'] },
    }));

    it('a double click on a name folds its branch', testMount({
      act: (m: tree.TreeMount, d: Dom): void => {
        frame(d);
        nameOf(d, 1).dispatchEvent(new d.window.MouseEvent('dblclick', { bubbles: true }));
      },
      expected: { ...FOLDED, events: ['fold 1 false'] },
    }));

    it('a pointer over a name tells onHover; leaving the host tells it -1', testMount({
      act: (m: tree.TreeMount, d: Dom): void => {
        frame(d);
        pointer(d, nameOf(d, 2), 'pointermove', [10, 10]);
        pointer(d, d.host, 'pointerleave', [0, 0]);
      },
      expected: { ...WHOLE, events: ['hover 2', 'hover -1'] },
    }));

    it('a wheel moves the view and tells onMoved', testMount({
      act: (m: tree.TreeMount, d: Dom): void => {
        d.host.dispatchEvent(new d.window.WheelEvent('wheel', {
          deltaX: 30,
          bubbles: true,
          cancelable: true,
        }));
      },
      expected: { ...WHOLE, events: ['moved'] },
    }));

    it('a drag moves the view, tells onMoved, and its release does not click', testMount({
      act: (m: tree.TreeMount, d: Dom): void => {
        frame(d);
        d.host.setPointerCapture = (): void => {};
        pointer(d, nameOf(d, 4), 'pointerdown', [100, 100]);
        pointer(d, d.host, 'pointermove', [140, 100]);
        pointer(d, d.host, 'pointerup', [140, 100]);
        nameOf(d, 4).click();
      },
      expected: { ...WHOLE, events: ['moved'] },
    }));

    it('keys on the host by default: [ folds all, ] opens all', testMount({
      act: (m: tree.TreeMount, d: Dom): void => { key(d, d.host, '['); },
      expected: FOLDED,
    }));

    it('keys on the window when asked', testMount({
      opts: { keys: 'window' },
      act: (m: tree.TreeMount, d: Dom): void => { key(d, d.window, '['); },
      expected: FOLDED,
    }));

    it('the arrows walk: down picks the first, right opens or steps in, left folds', testMount({
      act: (m: tree.TreeMount, d: Dom): void => {
        for (const k of ['ArrowDown', 'ArrowRight', 'ArrowLeft']) { key(d, d.host, k); }
      },
      expected: { ...FOLDED, events: ['pick 0', 'pick 1', 'fold 1 false'] },
    }));

    it('r resets, Escape drops the pick', testMount({
      act: (m: tree.TreeMount, d: Dom): void => {
        m.toggle(1);
        m.select(4);
        key(d, d.host, 'r');
        m.select(4);
        key(d, d.host, 'Escape');
      },
      expected: { ...WHOLE, events: ['fold 1 false', 'pick 4', 'unpick', 'pick 4', 'unpick'] },
    }));

    it('walk steps as the arrow keys do: down, right, right, down, left', testMount({
      act: (m: tree.TreeMount): void => {
        const keys: string[] = ['ArrowDown', 'ArrowRight', 'ArrowRight', 'ArrowDown', 'ArrowLeft'];
        for (const k of keys) { m.walk(k); }
      },
      expected: { ...WHOLE, events: ['pick 0', 'pick 1', 'pick 2', 'pick 3', 'pick 1'] },
    }));

    it('onFrame, behind and front are each told every frame', testMount({
      hooks: (events: string[]): tree.MountOpts => ({
        behind: (): void => { events.push('behind'); },
        front: (): void => { events.push('front'); },
        onFrame: (f: tree.Frame): void => { events.push(`frame ${f.W}x${f.H}`); },
      }),
      act: (m: tree.TreeMount, d: Dom): void => { frame(d); m.zoom(2); },
      expected: {
        ...WHOLE,
        events: ['behind', 'front', 'frame 800x600', 'moved', 'behind', 'front', 'frame 800x600'],
      },
    }));

    it('a hidden root\'s limbs ask the host\'s edge where they meet it', testMount({
      opts: { root: 'hide' },
      hooks: (events: string[]): tree.MountOpts => ({
        edge: (sy: number, f: tree.Frame): number => {
          if (!events.includes(`edge ${f.W}`)) { events.push(`edge ${f.W}`); }
          return 0;
        },
      }),
      expected: {
        ...WHOLE,
        labels: ['2:c', '3:d'],
        toggles: [],
        visible: 4,
        open: [false, true, false, false, true],
        events: ['edge 800'],
      },
    }));

    it('foldUnder opens a tree too wide to fit at that scale on its root only', testMount({
      size: [300, 600],
      opts: { foldUnder: 2 },
      expected: FOLDED,
    }));

    it('setGrowth asks after every node each frame', testMount({
      act: (m: tree.TreeMount, d: Dom, events: string[]): void => {
        m.setGrowth((i: number): number => {
          if (!events.includes(`grow ${i}`)) { events.push(`grow ${i}`); }
          return 1;
        });
        frame(d);
      },
      expected: { ...WHOLE, events: ['grow 0', 'grow 1', 'grow 2', 'grow 3', 'grow 4'] },
    }));

    it('frame answers the host\'s size, the view, the tree\'s world size and the inset', testRead({
      read: view,
      expected: {
        W: 800,
        H: 600,
        dpr: 1,
        k: 1.15,
        kx: 1.15,
        tx: 269.76250000000005,
        ty: 209.15,
        tall: 158,
        wide: 226.5,
        inset: { top: 0, right: 0, bottom: 0, left: 0 },
      },
    }));

    it('frame answers the look the tree wears', testRead({
      opts: { paper: 'light' },
      read: (m: tree.TreeMount): unknown => m.frame().look.paper,
      expected: 'light',
    }));

    it('screenY answers each node\'s row on screen', testRead({
      read: (m: tree.TreeMount): number[] => NODES.map((i: number): number => m.screenY(i)),
      expected: [308.9125, 279.3, 261.475, 297.125, 338.525],
    }));

    it('blockTop answers where each node\'s rows start on screen', testRead({
      read: (m: tree.TreeMount): number[] => NODES.map((i: number): number => m.blockTop(i)),
      expected: [249.6875, 240.775, 243.65, 279.3, 320.7],
    }));

    it('zoom scales the view about the middle', testRead({
      act: (m: tree.TreeMount): void => { m.zoom(2); },
      read: placed,
      expected: { k: 2.3, tx: 139.5250000000001, ty: 118.30000000000001 },
    }));

    it('fit brings a zoomed view back to the fitted one', testRead({
      act: (m: tree.TreeMount, d: Dom): void => { m.zoom(2); frame(d); m.fit(); },
      read: placed,
      expected: { k: 1.15, tx: 269.76250000000005, ty: 209.15 },
    }));

    it('a ctrl wheel zooms about the pointer', testRead({
      act: (m: tree.TreeMount, d: Dom): void => {
        d.host.dispatchEvent(new d.window.WheelEvent('wheel', {
          deltaY: -100,
          ctrlKey: true,
          clientX: 400,
          clientY: 300,
          bubbles: true,
          cancelable: true,
        }));
      },
      read: scale,
      expected: 2.559372067766338,
    }));

    it('+ zooms in a step', testRead({
      act: (m: tree.TreeMount, d: Dom): void => { key(d, d.host, '+'); },
      read: scale,
      expected: 1.4375,
    }));

    it('= zooms in a step, as + does', testRead({
      act: (m: tree.TreeMount, d: Dom): void => { key(d, d.host, '='); },
      read: scale,
      expected: 1.4375,
    }));

    it('- zooms out a step', testRead({
      act: (m: tree.TreeMount, d: Dom): void => { key(d, d.host, '-'); },
      read: scale,
      expected: 0.9199999999999999,
    }));

    it('f fits a zoomed view', testRead({
      act: (m: tree.TreeMount, d: Dom): void => { m.zoom(2); frame(d); key(d, d.host, 'f'); },
      read: scale,
      expected: 1.15,
    }));

    it('0 fits a zoomed view', testRead({
      act: (m: tree.TreeMount, d: Dom): void => { m.zoom(2); frame(d); key(d, d.host, '0'); },
      read: scale,
      expected: 1.15,
    }));

    it('resize reads the host\'s size again', testRead({
      act: (m: tree.TreeMount, d: Dom): void => {
        d.host.getBoundingClientRect = (): DOMRect => ({
          x: 0,
          y: 0,
          left: 0,
          top: 0,
          width: 400,
          height: 300,
          right: 400,
          bottom: 300,
          toJSON: (): string => '',
        });
        m.resize();
      },
      read: (m: tree.TreeMount, d: Dom): unknown => {
        const canvas: HTMLCanvasElement = d.host.querySelector('canvas') as HTMLCanvasElement;
        return { W: m.frame().W, H: m.frame().H, canvas: [canvas.width, canvas.height] };
      },
      expected: { W: 400, H: 300, canvas: [400, 300] },
    }));

    it('an inset keeps the fitted tree clear of it', testRead({
      opts: { inset: { top: 50, right: 100, bottom: 0, left: 0 } },
      read: (m: tree.TreeMount): unknown => ({ ...placed(m), inset: m.frame().inset }),
      expected: {
        k: 1.15,
        tx: 219.76250000000002,
        ty: 234.15,
        inset: { top: 50, right: 100, bottom: 0, left: 0 },
      },
    }));

    it('an inset function is asked with the host\'s size', testRead({
      opts: {
        inset: (W: number, H: number): tree.Inset => ({
          top: 0,
          right: 0,
          bottom: H / 6,
          left: W / 4,
        }),
      },
      read: (m: tree.TreeMount): unknown => m.frame().inset,
      expected: { top: 0, right: 0, bottom: 100, left: 200 },
    }));

    it('refit keeps the fit after a fold', testRead({
      opts: { refit: true },
      act: (m: tree.TreeMount): void => { m.toggle(1); },
      read: placed,
      expected: { k: 1.15, tx: 294.57375087738035, ty: 229.85000000000002 },
    }));

    it('rows spread to fill the height, up to the most', testRead({
      size: [800, 2000],
      opts: { rows: { least: 25, most: 60 } },
      read: (m: tree.TreeMount): number => m.frame().tall,
      expected: 245,
    }));

    it('fit.most holds the fitted scale', testRead({
      opts: { fit: { most: 0.5, squeeze: false } },
      read: scale,
      expected: 0.5,
    }));

    it('zoom.most holds a zoom in', testRead({
      opts: { zoom: { least: 0.5, most: 2 } },
      act: (m: tree.TreeMount): void => { m.zoom(100); },
      read: scale,
      expected: 2,
    }));

  });

  describe('edge', () => {

    it('toggle on a leaf does nothing', testMount({
      act: (m: tree.TreeMount): void => { m.toggle(4); },
      expected: WHOLE,
    }));

    it('a double click on a leaf\'s name does nothing', testMount({
      act: (m: tree.TreeMount, d: Dom): void => {
        frame(d);
        nameOf(d, 2).dispatchEvent(new d.window.MouseEvent('dblclick', { bubbles: true }));
      },
      expected: WHOLE,
    }));

    it('select(-1) with nothing picked does not tell onUnpick', testMount({
      act: (m: tree.TreeMount): void => { m.select(-1); },
      expected: WHOLE,
    }));

    it('[ with a branch picked folds inside the picked branch', testMount({
      act: (m: tree.TreeMount, d: Dom): void => { m.select(1); key(d, d.host, '['); },
      expected: { ...FOLDED, events: ['pick 1'] },
    }));

    it('keys none: a key does nothing', testMount({
      opts: { keys: 'none' },
      act: (m: tree.TreeMount, d: Dom): void => { key(d, d.host, '['); key(d, d.window, '['); },
      expected: WHOLE,
    }));

    it('a key with a modifier is not the tree\'s', testMount({
      act: (m: tree.TreeMount, d: Dom): void => {
        key(d, d.host, '[', { ctrlKey: true });
        key(d, d.host, '[', { metaKey: true });
        key(d, d.host, '[', { altKey: true });
      },
      expected: WHOLE,
    }));

    it('a key typed in an input on the host is not the tree\'s', testMount({
      act: (m: tree.TreeMount, d: Dom): void => {
        const input: HTMLInputElement = d.window.document.createElement('input');
        d.host.append(input);
        key(d, input, '[');
        input.remove();
      },
      expected: WHOLE,
    }));

    it('walk with a key that is not an arrow does nothing', testMount({
      act: (m: tree.TreeMount): void => { m.walk('ArrowDown'); m.walk('Enter'); },
      expected: { ...WHOLE, events: ['pick 0'] },
    }));

    it('walk up from the first child steps nowhere', testMount({
      act: (m: tree.TreeMount): void => { m.select(1); m.walk('ArrowUp'); },
      expected: { ...WHOLE, events: ['pick 1'] },
    }));

    it(
      'walk with nothing picked and a hidden root picks the first subject\'s first child',
      testMount({
        opts: { root: 'hide' },
        act: (m: tree.TreeMount): void => { m.walk('ArrowDown'); },
        expected: {
          ...WHOLE,
          labels: ['2:c', '3:d'],
          toggles: [],
          visible: 4,
          open: [false, true, false, false, true],
          events: ['pick 2'],
        },
      }),
    );

    it('find with the name as written, dashes kept, finds nothing', testMount({
      act: (m: tree.TreeMount): void => { m.select(m.find('a-b')); },
      expected: WHOLE,
    }));

    it('a lone root is one label and no toggle', testMount({
      tree: { name: 'r', children: [] },
      expected: { ...WHOLE, labels: ['0:r'], toggles: [], visible: 1, open: [false] },
    }));

    it('a hidden root has no label; its children open', testMount({
      opts: { root: 'hide' },
      expected: {
        ...WHOLE,
        labels: ['2:c', '3:d'],
        toggles: [],
        visible: 4,
        open: [false, true, false, false, true],
      },
    }));

    it('foldUnder under the scale the tree fits at opens the whole tree', testMount({
      size: [300, 600],
      opts: { foldUnder: 0.1 },
      expected: WHOLE,
    }));

    it('a node grown 0 has no label', testMount({
      act: (m: tree.TreeMount, d: Dom): void => {
        m.setGrowth((i: number): number => i === 2 ? 0 : 1);
        frame(d);
      },
      expected: { ...WHOLE, labels: ['0:r', '1:a b', '3:d', '4:e'] },
    }));

    it('setGrowth(null) stands the tree grown', testMount({
      act: (m: tree.TreeMount, d: Dom): void => {
        m.setGrowth((): number => 0);
        frame(d);
        m.setGrowth(null);
        frame(d);
      },
      expected: WHOLE,
    }));

    it('without refit a fold keeps the view where it was across', testRead({
      act: (m: tree.TreeMount): void => { m.toggle(1); },
      read: placed,
      expected: { k: 1.15, tx: 269.76250000000005, ty: 226.97500000000002 },
    }));

    it('zoom.least holds a zoom out', testRead({
      opts: { zoom: { least: 0.5, most: 2 } },
      act: (m: tree.TreeMount): void => { m.zoom(0.01); },
      read: scale,
      expected: 0.5,
    }));

    it('isOpen of a node not in the tree is false', testRead({
      read: (m: tree.TreeMount): boolean[] => [m.isOpen(-1), m.isOpen(5)],
      expected: [false, false],
    }));

    // bug: mountTree makes its elements and its style with the global document, so the style lands
    // in the global head
    it.skip(
      'a host from another document gets the style in that document\'s head, not the global one',
      testOtherDocument({ expected: [1, 0] }),
    );

  });

  describe('error', () => {

    it('a host canvas with no 2d context throws', testThrows({
      contexts: false,
      tree: TREE,
      error: /^Error: markgraphs: no 2d context on the host's canvas$/,
    }));

    it('no 2d context to measure labels with throws', testThrows({
      contexts: 1,
      tree: TREE,
      error: /^Error: markgraphs: no 2d context to measure labels with$/,
    }));

    it('a tree with no root throws', testThrows({
      contexts: true,
      tree: { names: [], parents: [] },
      error: /^Error: markgraphs: the tree has no root at index 0$/,
    }));

    // bug: mountTree touches the host before it reads the tree: a tree with no root throws but
    // leaves a canvas, the labels and class 'mg'
    it.skip('a tree with no root leaves the host as it was', testHostKept({
      contexts: true,
      tree: { names: [], parents: [] },
    }));

    // bug: mountTree appends to the host before it takes the 2d context: the throw leaves a canvas,
    // the labels and class 'mg'
    it.skip('a host canvas with no 2d context leaves the host as it was', testHostKept({
      contexts: false,
      tree: TREE,
    }));

    // bug: mountTree appends to the host before it takes the measuring context: the throw leaves a
    // canvas, the labels and class 'mg'
    it.skip('no 2d context to measure labels with leaves the host as it was', testHostKept({
      contexts: 1,
      tree: TREE,
    }));

    // bug: mountTree uses the global document, never the host's, so a host with no document is
    // mounted on
    it.skip('a host with no document throws', testNoDocument({
      error: /^markgraphs: the host has no document$/,
    }));

    // bug: mountTree uses the global document, never the host's, so a host with no document is
    // mounted on
    it.skip('a host with no document leaves the host as it was', () => {
      const d: Dom = dom();
      Object.defineProperty(d.host, 'ownerDocument', { value: null });
      // (the wording is pinned by testNoDocument)
      assert.throws(() => tree.mountTree(d.host, TREE));
      assert.deepStrictEqual(
        { classes: d.host.className, children: d.host.childNodes.length },
        { classes: '', children: 0 },
      );
    });

    // bug: setData({ names: [], parents: [] }) throws after the old tree's labels are cleared and
    // its input unbound; a name click then picks nothing
    it.skip('setData that throws keeps the old tree drawn and listening', () => {
      const d: Dom = dom();
      const events: string[] = [];
      const m: tree.TreeMount = tree.mountTree(d.host, TREE, {
        reducedMotion: true,
        ...hooks(events),
      });
      frame(d);
      assert.throws(() => m.setData({ names: [], parents: [] }), /no root/);
      frame(d);
      nameOf(d, 2).click();
      assert.deepStrictEqual(facts(m, d, events), { ...WHOLE, events: ['pick 2'] });
    });

    // bug: toggle takes any index, so toggle(-1) throws a TypeError that names no call
    it.skip('toggle(-1) throws, naming the call', testCallThrows({
      call: (m: tree.TreeMount): void => { m.toggle(-1); },
      error: /^Error: markgraphs: toggle\(-1\): /,
    }));

    // bug: toggle takes any index, so toggle(5) throws a TypeError that names no call
    it.skip('toggle past the last node throws, naming the call', testCallThrows({
      call: (m: tree.TreeMount): void => { m.toggle(5); },
      error: /^Error: markgraphs: toggle\(5\): /,
    }));

    // bug: focusBranch takes any index, so focusBranch(-1) throws a TypeError that names no call
    it.skip('focusBranch(-1) throws, naming the call', testCallThrows({
      call: (m: tree.TreeMount): void => { m.focusBranch(-1); },
      error: /^Error: markgraphs: focusBranch\(-1\): /,
    }));

    // bug: focusBranch takes any index, so focusBranch(5) throws a TypeError that names no call
    it.skip('focusBranch past the last node throws, naming the call', testCallThrows({
      call: (m: tree.TreeMount): void => { m.focusBranch(5); },
      error: /^Error: markgraphs: focusBranch\(5\): /,
    }));

    // bug: reveal takes any index, so reveal(-1) glides the view to NaN instead of throwing
    it.skip('reveal(-1), as for a name find did not find, throws, naming the call', testCallThrows({
      call: (m: tree.TreeMount): void => { m.reveal(m.find('missing')); },
      error: /^Error: markgraphs: reveal\(-1\): /,
    }));

    // bug: reveal takes any index, so reveal(5) glides the view to NaN and picks a node the tree
    // does not have
    it.skip('reveal past the last node throws, naming the call', testCallThrows({
      call: (m: tree.TreeMount): void => { m.reveal(5); },
      error: /^Error: markgraphs: reveal\(5\): /,
    }));

    // bug: select takes any index, so select(5) picks a node the tree does not have
    it.skip('select past the last node throws, naming the call', testCallThrows({
      call: (m: tree.TreeMount): void => { m.select(5); },
      error: /^Error: markgraphs: select\(5\): /,
    }));

  });

});
