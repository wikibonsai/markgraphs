import assert from 'node:assert/strict';

import type { Dom } from '../../dom';
import type { InputActions } from '../../../src/tree/input';
import type { TreeModel } from '../../../src/tree/model';
import { bindInput, nearest } from '../../../src/tree/input';
import { buildModel } from '../../../src/tree/model';
import { Scene } from '../../../src/tree/scene';
import { dom, undom } from '../../dom';

/** what the input did: the actions it called, and the view and host after */
interface InputFacts {
  acts: string[];
  tx: number;
  ty: number;
  cursor: string;
  dragging: boolean;
}

interface InputCase {
  inset?: number;
  /** each step gets the host, the label layer and a label button per node */
  steps: (on: Surface) => void;
  expected: InputFacts;
}

interface Surface {
  d: Dom;
  labels: HTMLElement;
  name: (i: number) => HTMLButtonElement;
  toggle: (i: number) => HTMLButtonElement;
  unbind: () => void;
}

interface NearestCase {
  x: number;
  y: number;
  inset: number;
  expected: number;
}

/** r > (a > b), c; each node's knot or leaf at (100 + 100i, 100) */
const MODEL: TreeModel = buildModel({ names: ['r', 'a', 'b', 'c'], parents: [-1, 0, 1, 0] });

const pointer = (
  on: Surface,
  type: string,
  [x, y]: [number, number],
  extra: { id?: number; button?: number; target?: Element } = {},
): void => {
  const e: MouseEvent = new on.d.window.MouseEvent(type, {
    clientX: x,
    clientY: y,
    bubbles: true,
    button: extra.button ?? 0,
  });
  Object.assign(e, { pointerId: extra.id ?? 1, pointerType: 'mouse' });
  (extra.target ?? on.d.host).dispatchEvent(e);
};
const wheel = (on: Surface, init: WheelEventInit): void => {
  on.d.host.dispatchEvent(new on.d.window.WheelEvent('wheel', {
    clientX: 400,
    clientY: 300,
    bubbles: true,
    cancelable: true,
    ...init,
  }));
};
const click = (on: Surface, type: string, target: Element): void => {
  target.dispatchEvent(new on.d.window.MouseEvent(type, { bubbles: true }));
};

describe('bindInput', () => {

  afterEach(() => { undom(); });

  const testInput = (cse: InputCase) => (): void => {
    const d: Dom = dom();
    const scene: Scene = new Scene(MODEL, (text: string): number => text.length * 8, {
      reducedMotion: true,
      rootShown: true,
      rows: { least: 31, most: 31 },
      across: 0,
      fit: { most: 1.15, squeeze: false },
    });
    scene.resize(800, 600, 1, { top: 0, right: 0, bottom: 0, left: cse.inset ?? 0 });
    scene.relayout(-1, true);
    for (let i: number = 0; i < MODEL.size; i++) {
      scene.hitX[i] = 100 + 100 * i;
      scene.hitY[i] = 100;
    }
    const labels: HTMLElement = d.window.document.createElement('div');
    d.host.append(labels);
    const button = (key: 'i' | 't', i: number): HTMLButtonElement => {
      const b: HTMLButtonElement = d.window.document.createElement('button');
      b.dataset[key] = String(i);
      labels.append(b);
      return b;
    };
    const acts: string[] = [];
    /* eslint-disable @stylistic/max-len */
    const act: InputActions = {
      toggle: (i: number): void => { acts.push(`toggle ${i}`); },
      pick: (i: number): void => { acts.push(`pick ${i}`); },
      zoom: (f: number, cx: number, cy: number): void => { acts.push(`zoom ${f.toFixed(3)} ${cx} ${cy}`); },
      hover: (i: number): void => { acts.push(`hover ${i}`); },
      moved: (): void => { acts.push('moved'); },
    };
    /* eslint-enable @stylistic/max-len */
    d.host.setPointerCapture = (): void => {};
    const at = (e: { clientX: number; clientY: number }): { x: number; y: number } => ({
      x: e.clientX,
      y: e.clientY,
    });
    const unbind: () => void = bindInput({ host: d.host, labels, at }, scene, act);
    const name = (i: number): HTMLButtonElement => button('i', i);
    const toggle = (i: number): HTMLButtonElement => button('t', i);
    cse.steps({ d, labels, name, toggle, unbind });
    const facts: InputFacts = {
      acts,
      tx: scene.tx,
      ty: scene.ty,
      cursor: d.host.style.cursor,
      dragging: d.host.classList.contains('drag'),
    };
    assert.deepStrictEqual(facts, cse.expected);
  };

  // success

  it('a press and release on a branch\'s knot toggles it', testInput({
    steps: (on: Surface): void => {
      pointer(on, 'pointerdown', [201, 100]);
      pointer(on, 'pointerup', [201, 100]);
    },
    expected: { acts: ['toggle 1'], tx: 0, ty: 0, cursor: '', dragging: false },
  }));

  it('a press and release on a leaf picks it', testInput({
    steps: (on: Surface): void => {
      pointer(on, 'pointerdown', [300, 105]);
      pointer(on, 'pointerup', [300, 105]);
    },
    expected: { acts: ['pick 2'], tx: 0, ty: 0, cursor: '', dragging: false },
  }));

  it('a drag moves the view by the pointer\'s travel', testInput({
    steps: (on: Surface): void => {
      pointer(on, 'pointerdown', [100, 300]);
      pointer(on, 'pointermove', [140, 330]);
      pointer(on, 'pointerup', [140, 330]);
    },
    expected: { acts: ['moved'], tx: 40, ty: 30, cursor: '', dragging: false },
  }));

  it('the view is dragging while the press lasts', testInput({
    steps: (on: Surface): void => {
      pointer(on, 'pointerdown', [100, 300]);
      pointer(on, 'pointermove', [140, 300]);
    },
    expected: { acts: ['moved'], tx: 40, ty: 0, cursor: '', dragging: true },
  }));

  it('hover over a knot names it and shows the pointer cursor', testInput({
    steps: (on: Surface): void => { pointer(on, 'pointermove', [400, 100]); },
    expected: { acts: ['hover 3'], tx: 0, ty: 0, cursor: 'pointer', dragging: false },
  }));

  it('hover over a label names its node', testInput({
    steps: (on: Surface): void => {
      pointer(on, 'pointermove', [700, 500], { target: on.name(2) });
    },
    expected: { acts: ['hover 2'], tx: 0, ty: 0, cursor: 'pointer', dragging: false },
  }));

  it('leaving the host drops the hover', testInput({
    steps: (on: Surface): void => {
      pointer(on, 'pointermove', [400, 100]);
      pointer(on, 'pointerleave', [900, 100]);
    },
    expected: { acts: ['hover 3', 'hover -1'], tx: 0, ty: 0, cursor: 'pointer', dragging: false },
  }));

  it('two pointers pinch to zoom about their middle', testInput({
    steps: (on: Surface): void => {
      pointer(on, 'pointerdown', [100, 300], { id: 1 });
      pointer(on, 'pointerdown', [200, 300], { id: 2 });
      pointer(on, 'pointermove', [100, 300], { id: 1 });
      pointer(on, 'pointermove', [300, 300], { id: 2 });
    },
    expected: { acts: ['zoom 2.000 200 300'], tx: 0, ty: 0, cursor: '', dragging: false },
  }));

  it('the wheel scrolls the view', testInput({
    steps: (on: Surface): void => { wheel(on, { deltaX: 10, deltaY: 20 }); },
    expected: { acts: ['moved'], tx: -10, ty: -20, cursor: '', dragging: false },
  }));

  it('the wheel with shift scrolls sideways', testInput({
    steps: (on: Surface): void => { wheel(on, { deltaY: 20, shiftKey: true }); },
    expected: { acts: ['moved'], tx: -20, ty: 0, cursor: '', dragging: false },
  }));

  it('the wheel with ctrl zooms about the pointer', testInput({
    steps: (on: Surface): void => { wheel(on, { deltaY: 100, ctrlKey: true }); },
    expected: { acts: ['zoom 0.449 400 300'], tx: 0, ty: 0, cursor: '', dragging: false },
  }));

  it('the wheel with meta zooms by lines too', testInput({
    steps: (on: Surface): void => { wheel(on, { deltaY: 2, deltaMode: 1, metaKey: true }); },
    expected: { acts: ['zoom 0.905 400 300'], tx: 0, ty: 0, cursor: '', dragging: false },
  }));

  it('a wheel by lines scrolls 24px a line', testInput({
    steps: (on: Surface): void => { wheel(on, { deltaX: 1, deltaY: 2, deltaMode: 1 }); },
    expected: { acts: ['moved'], tx: -24, ty: -48, cursor: '', dragging: false },
  }));

  it('a click on a toggle button toggles its node', testInput({
    steps: (on: Surface): void => { click(on, 'click', on.toggle(1)); },
    expected: { acts: ['toggle 1'], tx: 0, ty: 0, cursor: '', dragging: false },
  }));

  it('a click on a name picks its node', testInput({
    steps: (on: Surface): void => { click(on, 'click', on.name(2)); },
    expected: { acts: ['pick 2'], tx: 0, ty: 0, cursor: '', dragging: false },
  }));

  it('a double click on a name toggles its node', testInput({
    steps: (on: Surface): void => { click(on, 'dblclick', on.name(1)); },
    expected: { acts: ['toggle 1'], tx: 0, ty: 0, cursor: '', dragging: false },
  }));

  // edge

  it('a press and release off every knot picks nothing', testInput({
    steps: (on: Surface): void => {
      pointer(on, 'pointerdown', [700, 500]);
      pointer(on, 'pointerup', [700, 500]);
    },
    expected: { acts: ['pick -1'], tx: 0, ty: 0, cursor: '', dragging: false },
  }));

  it('a press left of the inset hits nothing', testInput({
    inset: 250,
    steps: (on: Surface): void => {
      pointer(on, 'pointerdown', [201, 100]);
      pointer(on, 'pointerup', [201, 100]);
    },
    expected: { acts: ['pick -1'], tx: 0, ty: 0, cursor: '', dragging: false },
  }));

  it('a press released on a label button is the label\'s click, not a knot\'s', testInput({
    steps: (on: Surface): void => {
      const b: HTMLButtonElement = on.name(1);
      pointer(on, 'pointerdown', [201, 100], { target: b });
      pointer(on, 'pointerup', [201, 100], { target: b });
    },
    expected: { acts: [], tx: 0, ty: 0, cursor: '', dragging: false },
  }));

  it('a move under 4px is still a click', testInput({
    steps: (on: Surface): void => {
      pointer(on, 'pointerdown', [300, 100]);
      pointer(on, 'pointermove', [302, 101]);
      pointer(on, 'pointerup', [302, 101]);
    },
    expected: { acts: ['pick 2'], tx: 0, ty: 0, cursor: '', dragging: false },
  }));

  it('a click right after a drag is the drag\'s release', testInput({
    steps: (on: Surface): void => {
      const b: HTMLButtonElement = on.name(2);
      pointer(on, 'pointerdown', [100, 300]);
      pointer(on, 'pointermove', [140, 300]);
      pointer(on, 'pointerup', [140, 300]);
      click(on, 'click', b);
    },
    expected: { acts: ['moved'], tx: 40, ty: 0, cursor: '', dragging: false },
  }));

  it('a cancelled press is no click', testInput({
    steps: (on: Surface): void => {
      pointer(on, 'pointerdown', [300, 100]);
      pointer(on, 'pointercancel', [300, 100]);
    },
    expected: { acts: [], tx: 0, ty: 0, cursor: '', dragging: false },
  }));

  it('a mouse press with another button is no press: the move hovers', testInput({
    steps: (on: Surface): void => {
      pointer(on, 'pointerdown', [100, 300], { button: 2 });
      pointer(on, 'pointermove', [400, 100]);
    },
    expected: { acts: ['hover 3'], tx: 0, ty: 0, cursor: 'pointer', dragging: false },
  }));

  it('hover over the same node again tells nothing new', testInput({
    steps: (on: Surface): void => {
      pointer(on, 'pointermove', [400, 100]);
      pointer(on, 'pointermove', [401, 100]);
    },
    expected: { acts: ['hover 3'], tx: 0, ty: 0, cursor: 'pointer', dragging: false },
  }));

  it('unbound, the host hears nothing', testInput({
    steps: (on: Surface): void => {
      on.unbind();
      pointer(on, 'pointerdown', [201, 100]);
      pointer(on, 'pointerup', [201, 100]);
      wheel(on, { deltaY: 20 });
      click(on, 'click', on.name(2));
    },
    expected: { acts: [], tx: 0, ty: 0, cursor: '', dragging: false },
  }));

});

describe('nearest', () => {

  const testNearest = (cse: NearestCase) => (): void => {
    const scene: Scene = new Scene(MODEL, (text: string): number => text.length * 8, {
      reducedMotion: true,
      rootShown: true,
      rows: { least: 31, most: 31 },
      across: 0,
      fit: { most: 1.15, squeeze: false },
    });
    scene.resize(800, 600, 1, { top: 0, right: 0, bottom: 0, left: cse.inset });
    scene.relayout(-1, true);
    for (let i: number = 0; i < MODEL.size; i++) {
      scene.hitX[i] = 100 + 100 * i;
      scene.hitY[i] = 100;
    }
    assert.equal(nearest(scene, cse.x, cse.y), cse.expected);
  };

  // success

  it('the knot within 13px', testNearest({ x: 205, y: 108, inset: 0, expected: 1 }));

  // edge

  it('13px away is out of reach', testNearest({ x: 213, y: 100, inset: 0, expected: -1 }));

  it('left of the inset is nothing', testNearest({ x: 100, y: 100, inset: 150, expected: -1 }));

});
