import assert from 'node:assert/strict';

import type { TreeModel } from '../../../src/tree/model';
import { buildModel } from '../../../src/tree/model';
import { FOLD_MS, Scene } from '../../../src/tree/scene';

/** what an unfold armed: the newcomers, where each starts its growth, and what is drawn */
interface UnfoldFacts {
  came: number[];
  /** each newcomer as `index:fromX,fromY,fromGrow` */
  from: string[];
  drawn: number[];
  tweenStart: number;
}

interface UnfoldCase {
  branch: number;
  /** where each newcomer starts, read off the scene before the unfold */
  from: (s: Scene) => string[];
  expected: { came: number[]; drawn: number[]; tweenStart: number };
}

/** r > (a > b, c), (d > e) */
const model: TreeModel = buildModel({
  names: ['r', 'a', 'b', 'c', 'd', 'e'],
  parents: [-1, 0, 1, 1, 0, 4],
});
const measure = (text: string): number => text.length * 8;

function folded(branch: number): Scene {
  const s: Scene = new Scene(model, measure, {
    reducedMotion: false,
    rootShown: true,
    rows: { least: 31, most: 31 },
    across: 0,
    fit: { most: 1.15, squeeze: false },
  });
  s.resize(800, 600, 1, { top: 0, right: 0, bottom: 0, left: 0 });
  s.relayout(-1, true);
  s.open[branch] = 0;
  s.relayout(branch, true);
  return s;
}

describe('Scene unfold', () => {

  const testUnfold = (cse: UnfoldCase) => (): void => {
    const s: Scene = folded(cse.branch);
    s.open[cse.branch] = 1;
    s.relayout(cse.branch);
    const from: string[] = s.came.map(
      (i: number): string => `${i}:${s.fromX[i]},${s.fromY[i]},${s.fromGrow[i]}`,
    );
    const facts: UnfoldFacts = { came: s.came, from, drawn: s.drawn, tweenStart: s.tweenStart };
    assert.deepStrictEqual(facts, { ...cse.expected, from: cse.from(s) });
  };

  const testLands = (cse: { branch: number }) => (): void => {
    const s: Scene = folded(cse.branch);
    s.open[cse.branch] = 1;
    s.relayout(cse.branch);
    s.tick(1000);
    s.tick(1000 + FOLD_MS);
    const at: string[] = s.drawn.map(
      (i: number): string => `${s.drawnX[i]},${s.drawnY[i]},${s.drawnGrow[i]}`,
    );
    const target: string[] = s.visible.map((i: number): string => `${s.x[i]},${s.y[i]},1`);
    assert.deepStrictEqual(
      { came: s.came, drawn: s.drawn, tweenStart: s.tweenStart, at },
      { came: [], drawn: s.visible, tweenStart: -1, at: target },
    );
  };

  // success

  it('newcomers grow out of the branch\'s label end, at its row', testUnfold({
    branch: 1,
    from: (s: Scene): string[] => [2, 3].map(
      (i: number): string => `${i}:${s.drawnX[1] + s.labelWidth(1)},${s.drawnY[1]},0`,
    ),
    expected: { came: [2, 3], drawn: [0, 1, 2, 3, 4, 5], tweenStart: 0 },
  }));

  it('the unfold lands every newcomer on its target and ends', testLands({ branch: 1 }));

  // edge

  it('newcomers under the root grow from the left edge, at their own rows', testUnfold({
    branch: 0,
    from: (s: Scene): string[] => [1, 2, 3, 4, 5].map((i: number): string => `${i}:0,${s.y[i]},0`),
    expected: { came: [1, 2, 3, 4, 5], drawn: [0, 1, 2, 3, 4, 5], tweenStart: 0 },
  }));

});
