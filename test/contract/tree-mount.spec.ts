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
  opts?: tree.MountOpts;
  act?: (m: tree.TreeMount, d: Dom) => void;
  expected: MountFacts;
}

interface ThrowCase {
  /** how many canvases get a 2d context */
  contexts: boolean | number;
  tree: tree.TreeInput;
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
const HOST: MountFacts['host'] = { classes: 'mg', paper: 'dark', canvases: 1 };

function facts(m: tree.TreeMount, d: Dom, events: string[]): MountFacts {
  const of = (selector: string, key: string): string[] => [...d.host.querySelectorAll<HTMLElement>(selector)]
    .map((e: HTMLElement): [number, string] => [Number(e.dataset[key]), key === 'i' ? e.textContent ?? '' : e.getAttribute('aria-expanded') ?? ''])
    .sort((a: [number, string], b: [number, string]): number => a[0] - b[0])
    .map(([i, v]: [number, string]): string => `${i}:${v}`);
  return {
    host: { classes: d.host.className, paper: d.host.dataset.paper, canvases: d.host.querySelectorAll('canvas').length },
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
});

const key = (d: Dom, target: EventTarget, k: string, mods: KeyboardEventInit = {}): void => {
  target.dispatchEvent(new d.window.KeyboardEvent('keydown', { key: k, bubbles: true, ...mods }));
};

describe('contract: a tree mounted on a host', () => {

  afterEach(() => { undom(); });

  const testMount = (cse: MountCase) => (): void => {
    const d: Dom = dom();
    const events: string[] = [];
    const m: tree.TreeMount = tree.mountTree(d.host, cse.tree ?? TREE, { reducedMotion: true, ...hooks(events), ...cse.opts });
    cse.act?.(m, d);
    frame(d);
    assert.deepStrictEqual(facts(m, d, events), cse.expected);
  };

  const testThrows = (cse: ThrowCase) => (): void => {
    const d: Dom = dom(800, 600, cse.contexts);
    assert.throws(() => tree.mountTree(d.host, cse.tree), cse.error);
  };

  // success

  it('a mount draws a label per node, every branch open', testMount({
    expected: { host: HOST, labels: ALL, toggles: ['0:true', '1:true'], dots: 0, visible: 5, open: [true, true, false, false, false], events: [] },
  }));

  it('a mount wears the paper it is given', testMount({
    opts: { paper: 'light' },
    expected: {
      host: { ...HOST, paper: 'light' },
      labels: ALL,
      toggles: ['0:true', '1:true'],
      dots: 0,
      visible: 5,
      open: [true, true, false, false, false],
      events: [],
    },
  }));

  it('toggle folds a branch and tells onFold', testMount({
    act: (m: tree.TreeMount): void => { m.toggle(1); },
    expected: {
      host: HOST,
      labels: ['0:r', '1:a b', '4:e'],
      toggles: ['0:true', '1:false'],
      dots: 0,
      visible: 3,
      open: [true, false, false, false, false],
      events: ['fold 1 false'],
    },
  }));

  it('toggle on a leaf does nothing', testMount({
    act: (m: tree.TreeMount): void => { m.toggle(4); },
    expected: { host: HOST, labels: ALL, toggles: ['0:true', '1:true'], dots: 0, visible: 5, open: [true, true, false, false, false], events: [] },
  }));

  it('collapseAll folds every branch under the root', testMount({
    act: (m: tree.TreeMount): void => { m.collapseAll(); },
    expected: {
      host: HOST,
      labels: ['0:r', '1:a b', '4:e'],
      toggles: ['0:true', '1:false'],
      dots: 0,
      visible: 3,
      open: [true, false, false, false, false],
      events: [],
    },
  }));

  it('expandAll opens every branch again', testMount({
    act: (m: tree.TreeMount): void => { m.collapseAll(); m.expandAll(); },
    expected: { host: HOST, labels: ALL, toggles: ['0:true', '1:true'], dots: 0, visible: 5, open: [true, true, false, false, false], events: [] },
  }));

  it('select picks and tells onPick; select(-1) drops it and tells onUnpick', testMount({
    act: (m: tree.TreeMount): void => { m.select(2); m.select(-1); },
    expected: {
      host: HOST,
      labels: ALL,
      toggles: ['0:true', '1:true'],
      dots: 0,
      visible: 5,
      open: [true, true, false, false, false],
      events: ['pick 2', 'unpick'],
    },
  }));

  it('reset opens the defaults and drops the pick', testMount({
    act: (m: tree.TreeMount): void => { m.select(2); m.toggle(1); m.reset(); },
    expected: {
      host: HOST,
      labels: ALL,
      toggles: ['0:true', '1:true'],
      dots: 0,
      visible: 5,
      open: [true, true, false, false, false],
      events: ['pick 2', 'fold 1 false', 'unpick'],
    },
  }));

  it('reveal opens a node\'s ancestors and picks it', testMount({
    act: (m: tree.TreeMount): void => { m.collapseAll(); m.reveal(3); },
    expected: {
      host: HOST,
      labels: ALL,
      toggles: ['0:true', '1:true'],
      dots: 0,
      visible: 5,
      open: [true, true, false, false, false],
      events: ['pick 3'],
    },
  }));

  it('focusBranch opens a folded branch', testMount({
    act: (m: tree.TreeMount): void => { m.toggle(1); m.focusBranch(1); },
    expected: {
      host: HOST,
      labels: ALL,
      toggles: ['0:true', '1:true'],
      dots: 0,
      visible: 5,
      open: [true, true, false, false, false],
      events: ['fold 1 false', 'fold 1 true'],
    },
  }));

  it('find takes a name as read, its dashes as spaces', testMount({
    act: (m: tree.TreeMount): void => { m.select(m.find('a b')); },
    expected: {
      host: HOST,
      labels: ALL,
      toggles: ['0:true', '1:true'],
      dots: 0,
      visible: 5,
      open: [true, true, false, false, false],
      events: ['pick 1'],
    },
  }));

  it('setPaper wears the next paper', testMount({
    act: (m: tree.TreeMount): void => { m.setPaper('light'); },
    expected: {
      host: { ...HOST, paper: 'light' },
      labels: ALL,
      toggles: ['0:true', '1:true'],
      dots: 0,
      visible: 5,
      open: [true, true, false, false, false],
      events: [],
    },
  }));

  it('setData draws the next tree in place of the last', testMount({
    act: (m: tree.TreeMount): void => { m.setData({ names: ['x', 'y'], parents: [-1, 0] }); },
    expected: { host: HOST, labels: ['0:x', '1:y'], toggles: ['0:true'], dots: 0, visible: 2, open: [true, false], events: [] },
  }));

  it('decorate puts its dots under a name', testMount({
    opts: { decorate: (i: number): string[] => i === 2 ? ['#f00', '#0f0'] : [] },
    expected: { host: HOST, labels: ALL, toggles: ['0:true', '1:true'], dots: 2, visible: 5, open: [true, true, false, false, false], events: [] },
  }));

  it('dispose leaves the host as it was', testMount({
    act: (m: tree.TreeMount): void => { m.dispose(); },
    expected: {
      host: { classes: '', paper: undefined, canvases: 0 },
      labels: [],
      toggles: [],
      dots: 0,
      visible: 5,
      open: [true, true, false, false, false],
      events: [],
    },
  }));

  it('keys on the host by default: [ folds all, ] opens all', testMount({
    act: (m: tree.TreeMount, d: Dom): void => { key(d, d.host, '['); },
    expected: {
      host: HOST,
      labels: ['0:r', '1:a b', '4:e'],
      toggles: ['0:true', '1:false'],
      dots: 0,
      visible: 3,
      open: [true, false, false, false, false],
      events: [],
    },
  }));

  it('keys on the window when asked', testMount({
    opts: { keys: 'window' },
    act: (m: tree.TreeMount, d: Dom): void => { key(d, d.window, '['); },
    expected: {
      host: HOST,
      labels: ['0:r', '1:a b', '4:e'],
      toggles: ['0:true', '1:false'],
      dots: 0,
      visible: 3,
      open: [true, false, false, false, false],
      events: [],
    },
  }));

  it('the arrows walk: down picks the first, right opens or steps in, left folds', testMount({
    act: (m: tree.TreeMount, d: Dom): void => { for (const k of ['ArrowDown', 'ArrowRight', 'ArrowLeft']) { key(d, d.host, k); } },
    expected: {
      host: HOST,
      labels: ['0:r', '1:a b', '4:e'],
      toggles: ['0:true', '1:false'],
      dots: 0,
      visible: 3,
      open: [true, false, false, false, false],
      events: ['pick 0', 'pick 1', 'fold 1 false'],
    },
  }));

  it('r resets, Escape drops the pick', testMount({
    act: (m: tree.TreeMount, d: Dom): void => { m.toggle(1); m.select(4); key(d, d.host, 'r'); m.select(4); key(d, d.host, 'Escape'); },
    expected: {
      host: HOST,
      labels: ALL,
      toggles: ['0:true', '1:true'],
      dots: 0,
      visible: 5,
      open: [true, true, false, false, false],
      events: ['fold 1 false', 'pick 4', 'unpick', 'pick 4', 'unpick'],
    },
  }));

  // edge

  it('keys none: a key does nothing', testMount({
    opts: { keys: 'none' },
    act: (m: tree.TreeMount, d: Dom): void => { key(d, d.host, '['); key(d, d.window, '['); },
    expected: { host: HOST, labels: ALL, toggles: ['0:true', '1:true'], dots: 0, visible: 5, open: [true, true, false, false, false], events: [] },
  }));

  it('a key with a modifier is not the tree\'s', testMount({
    act: (m: tree.TreeMount, d: Dom): void => {
      key(d, d.host, '[', { ctrlKey: true });
      key(d, d.host, '[', { metaKey: true });
      key(d, d.host, '[', { altKey: true });
    },
    expected: { host: HOST, labels: ALL, toggles: ['0:true', '1:true'], dots: 0, visible: 5, open: [true, true, false, false, false], events: [] },
  }));

  it('a key typed in an input on the host is not the tree\'s', testMount({
    act: (m: tree.TreeMount, d: Dom): void => {
      const input: HTMLInputElement = d.window.document.createElement('input');
      d.host.append(input);
      key(d, input, '[');
      input.remove();
    },
    expected: { host: HOST, labels: ALL, toggles: ['0:true', '1:true'], dots: 0, visible: 5, open: [true, true, false, false, false], events: [] },
  }));

  it('find with the name as written, dashes kept, finds nothing', testMount({
    act: (m: tree.TreeMount): void => { m.select(m.find('a-b')); },
    expected: { host: HOST, labels: ALL, toggles: ['0:true', '1:true'], dots: 0, visible: 5, open: [true, true, false, false, false], events: [] },
  }));

  it('a lone root is one label and no toggle', testMount({
    tree: { name: 'r', children: [] },
    expected: { host: HOST, labels: ['0:r'], toggles: [], dots: 0, visible: 1, open: [false], events: [] },
  }));

  it('a hidden root has no label; its children open', testMount({
    opts: { root: 'hide' },
    expected: { host: HOST, labels: ['2:c', '3:d'], toggles: [], dots: 0, visible: 4, open: [false, true, false, false, true], events: [] },
  }));

  // error

  it('a host canvas with no 2d context throws', testThrows({ contexts: false, tree: TREE, error: /^Error: markgraphs: no 2d context on the host's canvas$/ }));

  it('no 2d context to measure labels with throws', testThrows({ contexts: 1, tree: TREE, error: /^Error: markgraphs: no 2d context to measure labels with$/ }));

  it('a tree with no root throws', testThrows({ contexts: true, tree: { names: [], parents: [] }, error: /^Error: markgraphs: the tree has no root at index 0$/ }));

  // bug: mountTree(host, { names: [], parents: [] }) throws but leaves a canvas, the label layer and class 'mg' on the host;
  // expected the host as it was
  it.skip('a mount that throws leaves the host as it was', () => {
    const d: Dom = dom();
    assert.throws(() => tree.mountTree(d.host, { names: [], parents: [] }), /no root/);
    assert.deepStrictEqual({ classes: d.host.className, children: d.host.childNodes.length }, { classes: '', children: 0 });
  });

  // bug: setData({ names: [], parents: [] }) throws after the old tree's labels are cleared and its input unbound; a name click then picks nothing
  it.skip('setData that throws keeps the old tree drawn and listening', () => {
    const d: Dom = dom();
    const events: string[] = [];
    const m: tree.TreeMount = tree.mountTree(d.host, TREE, { reducedMotion: true, ...hooks(events) });
    frame(d);
    assert.throws(() => m.setData({ names: [], parents: [] }), /no root/);
    frame(d);
    (d.host.querySelector('.lab .nm[data-i="2"]') as HTMLButtonElement).click();
    assert.deepStrictEqual(facts(m, d, events), {
      host: HOST, labels: ALL, toggles: ['0:true', '1:true'], dots: 0, visible: 5, open: [true, true, false, false, false], events: ['pick 2'],
    });
  });

});
