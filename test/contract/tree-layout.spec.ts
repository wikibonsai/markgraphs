import assert from 'node:assert/strict';

import * as tree from '../../src/tree';

interface LayoutCase {
  open: number[];
  rootShown: boolean;
  expected: { result: tree.LayoutResult; x: number[]; y: number[]; span: number[] };
}

interface ThickCase {
  model: tree.TreeModel;
  /** the nodes whose thickness is compared; every node when left out */
  nodes?: number[];
  expected: number[];
}

interface ViewCase {
  view: () => tree.ViewTarget;
  expected: tree.ViewTarget;
}

interface HoldCase {
  actual: () => number | boolean;
  expected: number | boolean;
}

/** r > (a > b), c; every label 40px */
const MODEL: tree.TreeModel = tree.buildModel({
  names: ['r', 'a', 'b', 'c'],
  parents: [-1, 0, 1, 0],
});
const V: tree.Viewport = { W: 800, H: 600, inset: { top: 0, right: 0, bottom: 0, left: 0 } };
const ZOOM: tree.ZoomOpts = { least: 0.15, most: 4 };

describe('contract: a tree laid out', () => {

  const testLayout = (cse: LayoutCase) => (): void => {
    const out: tree.LayoutOut = {
      x: new Float32Array(4),
      y: new Float32Array(4),
      span: new Float32Array(4),
    };
    const opts: tree.LayoutOpts = {
      row: 30,
      rootShown: cse.rootShown,
      labelWidth: (): number => 40,
    };
    const result: tree.LayoutResult = tree.layoutTree(MODEL, new Uint8Array(cse.open), opts, out);
    assert.deepStrictEqual(
      { result, x: [...out.x], y: [...out.y], span: [...out.span] },
      cse.expected,
    );
  };

  describe('happy path', () => {

    it('a shown root: a column per depth, a branch centred on its children', testLayout({
      open: [1, 1, 0, 0],
      rootShown: true,
      expected: {
        result: { visible: [0, 1, 2, 3], tall: 125, wide: 241.25, rows: 2 },
        x: [16, 105.5, 193.25, 105.5],
        y: [62.5, 45, 45, 80],
        span: [70, 35, 30, 30],
      },
    }));

    it('a hidden root: its children stand in their own column, spaced apart', testLayout({
      open: [0, 1, 0, 0],
      rootShown: false,
      expected: {
        result: { visible: [1, 2, 3], tall: 263, wide: 197.75, rows: 2 },
        x: [0, 62, 149.75, 62],
        y: [109.5, 65, 65, 154],
        span: [178, 35, 30, 30],
      },
    }));

  });

  describe('edge', () => {

    it('a folded branch takes one row and hides what it holds', testLayout({
      open: [1, 0, 0, 0],
      rootShown: true,
      expected: {
        result: { visible: [0, 1, 3], tall: 120, wide: 195.25, rows: 2 },
        x: [16, 105.25, 0, 105.25],
        y: [60, 45, 0, 75],
        span: [65, 30, 0, 30],
      },
    }));

    it('a folded root shows only itself', testLayout({
      open: [0, 0, 0, 0],
      rootShown: true,
      expected: {
        result: { visible: [0], tall: 85, wide: 106, rows: 1 },
        x: [16, 0, 0, 0],
        y: [45, 0, 0, 0],
        span: [30, 0, 0, 0],
      },
    }));

    it('a hidden root with its subjects folded: a row per subject', testLayout({
      open: [0, 0, 0, 0],
      rootShown: false,
      expected: {
        result: { visible: [1, 3], tall: 258, wide: 152, rows: 2 },
        x: [0, 62, 0, 62],
        y: [107, 65, 0, 149],
        span: [173, 30, 0, 30],
      },
    }));

  });

});

describe('contract: a branch\'s thickness', () => {

  const testThick = (cse: ThickCase) => (): void => {
    const nodes: number[] = cse.nodes ?? cse.model.names.map((_: string, i: number): number => i);
    const thick: number[] = nodes.map((i: number): number => tree.thickness(cse.model, i));
    assert.deepStrictEqual(thick, cse.expected);
  };

  describe('happy path', () => {

    it('a branch thickens with what it holds; a leaf is thin', testThick({
      model: MODEL,
      expected: [3.9959794127895076, 3.352791934129513, 1.5, 1.5],
    }));

  });

  describe('edge', () => {

    it('a lone root is a leaf', testThick({
      model: tree.buildModel({ names: ['r'], parents: [-1] }),
      expected: [1.5],
    }));

    it('a branch of 43 nodes or more is as thick as a branch gets', testThick({
      model: tree.buildModel({
        names: Array.from({ length: 44 }, (_: unknown, i: number): string => `n${i}`),
        parents: [-1, ...Array.from({ length: 43 }, (): number => 0)],
      }),
      expected: [9, ...Array.from({ length: 43 }, (): number => 1.5)],
    }));

    it('in a tree of 400 nodes, a branch of 43 is not yet as thick as a branch gets', testThick({
      // node 1 holds nodes 2 to 43; the rest hang from the root
      model: tree.buildModel({
        names: Array.from({ length: 400 }, (_: unknown, i: number): string => `n${i}`),
        parents: Array.from(
          { length: 400 },
          (_: unknown, i: number): number => (i === 0) ? -1 : (i >= 2 && i <= 43) ? 1 : 0,
        ),
      }),
      nodes: [0, 1],
      expected: [9, 6.863089965623759],
    }));

  });

});

describe('contract: the view', () => {

  const testView = (cse: ViewCase) => (): void => {
    assert.deepStrictEqual(cse.view(), cse.expected);
  };

  describe('happy path', () => {

    it('fitView centres the whole tree, up to the most scale', testView({
      view: () => tree.fitView(V, 200, 400, { most: 1.15, squeeze: false }),
      expected: { k: 1.15, tx: 170.00000000000003, ty: 185 },
    }));

    it('fitView squeezed: the height sets the scale and the tree hugs the left', testView({
      view: () => tree.fitView(V, 2000, 400, { most: 1.15, squeeze: true }),
      expected: { k: 0.286, tx: 0, ty: 14 },
    }));

    it('branchView centres a branch whose rows fit', testView({
      view: () => tree.branchView(600, 300, 200),
      expected: { k: 1, tx: 0, ty: 0 },
    }));

    it(
      'revealView brings a node a third across and to the middle, at scale 0.9 at least',
      testView({
        view: () => tree.revealView(V, 0.5, 100, 200),
        expected: { k: 0.9, tx: 0, ty: 120 },
      }),
    );

    it('zoomView keeps the point it zooms about', testView({
      view: () => tree.zoomView(
        { k: 1, tx: 0, ty: 0 },
        { f: 2, cx: 400, cy: 300 },
        V,
        { tall: 200, wide: 400, zoom: ZOOM, least: 0 },
      ),
      expected: { k: 2, ty: -300, tx: -400 },
    }));

  });

  describe('edge', () => {

    it('fitView keeps the inset clear', testView({
      view: () => tree.fitView(
        { W: 800, H: 600, inset: { top: 50, right: 100, bottom: 0, left: 0 } },
        200,
        400,
        { most: 1.15, squeeze: false },
      ),
      expected: { k: 1.15, tx: 120.00000000000003, ty: 210 },
    }));

    it(
      'branchView frames a branch taller than the window from its top, at scale 0.75 at least',
      testView({
        view: () => tree.branchView(600, 1000, 2000),
        expected: { k: 0.75, tx: 0, ty: 70 },
      }),
    );

    it('revealView keeps a scale above 0.9', testView({
      view: () => tree.revealView(V, 2, 100, 200),
      expected: { k: 2, tx: 0, ty: -100 },
    }));

    it('revealView moves a node far across back to a third of the way across', testView({
      view: () => tree.revealView(V, 1, 1000, 200),
      expected: { k: 1, tx: -720, ty: 100 },
    }));

    it('zoomView stops at the most scale', testView({
      view: () => tree.zoomView(
        { k: 1, tx: 0, ty: 0 },
        { f: 100, cx: 400, cy: 300 },
        V,
        { tall: 200, wide: 400, zoom: ZOOM, least: 0 },
      ),
      expected: { k: 4, ty: -900, tx: -1200 },
    }));

    it('zoomView stops at the least scale', testView({
      view: () => tree.zoomView(
        { k: 1, tx: 0, ty: 0 },
        { f: 0.01, cx: 400, cy: 300 },
        V,
        { tall: 200, wide: 400, zoom: ZOOM, least: 0 },
      ),
      expected: { k: 0.15, ty: 255, tx: 340 },
    }));

    it('zoomView goes under the least scale so a tall tree can be seen whole', testView({
      view: () => tree.zoomView(
        { k: 1, tx: 0, ty: 0 },
        { f: 0.01, cx: 400, cy: 300 },
        V,
        { tall: 10800, wide: 400, zoom: ZOOM, least: 0 },
      ),
      expected: { k: 0.05, ty: 285, tx: 380 },
    }));

  });

});

describe('contract: the view held in the window', () => {

  const testHold = (cse: HoldCase) => (): void => {
    assert.equal(cse.actual(), cse.expected);
  };

  describe('happy path', () => {

    it('isWhole: a tree inside the window is whole', testHold({
      actual: () => tree.isWhole(20, 100, 1, 600),
      expected: true,
    }));

    it('clampTy keeps a short tree below the top', testHold({
      actual: () => tree.clampTy(-500, 100, 1, 600),
      expected: 14,
    }));

    it('clampTx keeps a hugging tree from standing right of the edge', testHold({
      actual: () => tree.clampTx(50, V, { wide: 2000, kx: 1, hug: true }),
      expected: 0,
    }));

    it('clampTx leaves a free tree that fits where it stands', testHold({
      actual: () => tree.clampTx(100, V, { wide: 400, kx: 1, hug: false }),
      expected: 100,
    }));

    it('scaleAcross keeps a scale zoomed in past the fit', testHold({
      actual: () => tree.scaleAcross(0.5, V, 2000, 0.8),
      expected: 0.5,
    }));

    it('limbDrop grows with the scale', testHold({
      actual: () => tree.limbDrop(0.5),
      expected: 25,
    }));

  });

  describe('edge', () => {

    it('isWhole: a tree touching the top is not whole', testHold({
      actual: () => tree.isWhole(0, 100, 1, 600),
      expected: false,
    }));

    it('isWhole: a tree whose foot passes the window is not whole', testHold({
      actual: () => tree.isWhole(20, 1000, 1, 600),
      expected: false,
    }));

    it('clampTy keeps a short tree\'s foot inside the window', testHold({
      actual: () => tree.clampTy(1000, 100, 1, 600),
      expected: 486,
    }));

    it('clampTy keeps a tall tree\'s top from dropping below 70', testHold({
      actual: () => tree.clampTy(500, 2000, 1, 600),
      expected: 70,
    }));

    it('clampTy keeps a tall tree\'s foot from climbing past the window\'s', testHold({
      actual: () => tree.clampTy(-5000, 2000, 1, 600),
      expected: -1450,
    }));

    it('clampTx keeps a free tree from passing its far edge', testHold({
      actual: () => tree.clampTx(-5000, V, { wide: 2000, kx: 1, hug: false }),
      expected: -1214,
    }));

    it('clampTx keeps a free tree that fits 14px clear of the left', testHold({
      actual: () => tree.clampTx(-50, V, { wide: 400, kx: 1, hug: false }),
      expected: 14,
    }));

    it('clampTx keeps a free tree that fits 14px clear of the right', testHold({
      actual: () => tree.clampTx(500, V, { wide: 400, kx: 1, hug: false }),
      expected: 386,
    }));

    it('clampTx keeps a hugging tree from passing its far edge', testHold({
      actual: () => tree.clampTx(-5000, V, { wide: 2000, kx: 1, hug: true }),
      expected: -1220,
    }));

    it('scaleAcross with no width is the least', testHold({
      actual: () => tree.scaleAcross(0.5, V, 0, 0.8),
      expected: 0.8,
    }));

    it('scaleAcross opens a small scale to the least when the tree fits at it', testHold({
      actual: () => tree.scaleAcross(0.2, V, 400, 0.8),
      expected: 0.8,
    }));

    it('scaleAcross opens a small scale only as far as the window fits', testHold({
      actual: () => tree.scaleAcross(0.2, V, 2000, 0.8),
      expected: 0.388,
    }));

    it('limbDrop stops at 46', testHold({ actual: () => tree.limbDrop(2), expected: 46 }));

  });

});
