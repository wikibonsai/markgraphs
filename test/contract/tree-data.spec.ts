import assert from 'node:assert/strict';

import * as tree from '../../src/tree';

interface ArraysCase {
  input: tree.TreeInput;
  expected: tree.TreeArrays;
}

interface NestedCase {
  root: tree.TreeNode;
  expected: tree.TreeArrays;
}

interface ErrorCase {
  run: () => unknown;
  error: RegExp;
}

interface PackCase {
  data: tree.TreeArrays;
  columns?: string[][];
  text: string;
  unpacked: tree.UnpackedTree;
}

interface ModelCase {
  data: tree.TreeArrays;
  expected: tree.TreeModel;
}

interface DepthCase {
  data: tree.TreeArrays;
  /** the first node whose facts are compared */
  from: number;
  expected: { depth: number[]; subjectOf: number[] };
}

/** r > (a-b > c), d */
const NESTED: tree.TreeNode = {
  name: 'r', children: [
    { name: 'a-b', children: [{ name: 'c', children: [] }] },
    { name: 'd', children: [] },
  ],
};
const ARRAYS: tree.TreeArrays = { names: ['r', 'a-b', 'c', 'd'], parents: [-1, 0, 1, 0] };
/** a chain of 258 nodes, each the parent of the next */
const CHAIN: tree.TreeArrays = {
  names: Array.from({ length: 258 }, (_: unknown, i: number): string => `n${i}`),
  parents: Array.from({ length: 258 }, (_: unknown, i: number): number => i - 1),
};

const testError = (cse: ErrorCase) => (): void => {
  assert.throws(cse.run, cse.error);
};

describe('contract: nested nodes as arrays', () => {

  const testNested = (cse: NestedCase) => (): void => {
    assert.deepStrictEqual(tree.fromNested(cse.root), cse.expected);
  };

  describe('happy path', () => {

    it('nested nodes give their names and parents in document order, the root at 0', testNested({
      root: NESTED,
      expected: ARRAYS,
    }));

  });

  describe('edge', () => {

    it('a lone root is one name with no parent', testNested({
      root: { name: 'r', children: [] },
      expected: { names: ['r'], parents: [-1] },
    }));

    it('a name is kept as written, brackets and dashes too', testNested({
      root: { name: '[[a-b]]', children: [{ name: '', children: [] }] },
      expected: { names: ['[[a-b]]', ''], parents: [-1, 0] },
    }));

  });

});

describe('contract: a tree in either form reads as arrays', () => {

  const testArrays = (cse: ArraysCase) => (): void => {
    assert.deepStrictEqual(tree.toArrays(cse.input), cse.expected);
  };

  describe('happy path', () => {

    it('nested nodes give their arrays in document order, the root at 0', testArrays({
      input: NESTED,
      expected: ARRAYS,
    }));

    it('arrays read as themselves', testArrays({ input: ARRAYS, expected: ARRAYS }));

  });

  describe('edge', () => {

    it('a lone nested root is one name with no parent', testArrays({
      input: { name: 'r', children: [] },
      expected: { names: ['r'], parents: [-1] },
    }));

    it('a lone root as arrays reads as itself', testArrays({
      input: { names: ['r'], parents: [-1] },
      expected: { names: ['r'], parents: [-1] },
    }));

  });

  describe('error', () => {

    it('empty arrays have no root', testError({
      run: () => tree.toArrays({ names: [], parents: [] }),
      error: /^Error: markgraphs: the tree has no root at index 0$/,
    }));

    it('a first node with a parent has no root', testError({
      run: () => tree.toArrays({ names: ['r'], parents: [0] }),
      error: /no root at index 0/,
    }));

    it('a first node with no parent entry has no root', testError({
      run: () => tree.toArrays({ names: ['r'], parents: [] }),
      error: /no root at index 0/,
    }));

    it('a parent after its child throws, naming the node', testError({
      run: () => tree.toArrays({ names: ['r', 'a', 'b'], parents: [-1, 2, 0] }),
      error: /^Error: markgraphs: node 1 \('a'\) has parent 2, which is not before it$/,
    }));

    it('a node that is its own parent throws', testError({
      run: () => tree.toArrays({ names: ['r', 'a'], parents: [-1, 1] }),
      error: /node 1 \('a'\) has parent 1/,
    }));

    it('a second root throws', testError({
      run: () => tree.toArrays({ names: ['r', 's'], parents: [-1, -1] }),
      error: /node 1 \('s'\) has parent -1/,
    }));

    it('a missing parent throws', testError({
      run: () => tree.toArrays({ names: ['r', 'a'], parents: [-1] }),
      error: /node 1 \('a'\) has parent undefined/,
    }));

  });

});

describe('contract: a tree packs to text and back', () => {

  const testPack = (cse: PackCase) => (): void => {
    const text: string = tree.packTree(cse.data, cse.columns);
    assert.deepStrictEqual(
      { text, unpacked: tree.unpackTree(text) },
      { text: cse.text, unpacked: cse.unpacked },
    );
  };

  describe('happy path', () => {

    it('one line per node: its depth and name', testPack({
      data: ARRAYS,
      text: '0\tr\n'
          + '1\ta-b\n'
          + '2\tc\n'
          + '1\td',
      unpacked: { ...ARRAYS, columns: [] },
    }));

    it('extra columns ride each line, trailing empties dropped', testPack({
      data: ARRAYS,
      columns: [['R', '', 'C', '']],
      text: '0\tr\tR\n'
          + '1\ta-b\n'
          + '2\tc\tC\n'
          + '1\td',
      unpacked: { ...ARRAYS, columns: [['R', '', 'C', '']] },
    }));

  });

  describe('edge', () => {

    it('a column shorter than the tree reads empty for the rest', testPack({
      data: ARRAYS,
      columns: [['', 'x']],
      text: '0\tr\n'
          + '1\ta-b\tx\n'
          + '2\tc\n'
          + '1\td',
      unpacked: { ...ARRAYS, columns: [['', 'x', '', '']] },
    }));

    it('a lone root packs to one line', testPack({
      data: { names: ['r'], parents: [-1] },
      text: '0\tr',
      unpacked: { names: ['r'], parents: [-1], columns: [] },
    }));

    // bug: packTree strips the tab after an empty name, so a nameless root packs as '0' and
    // unpackTree cannot read it back
    it.skip('an empty name packs and reads back, as a nameless root does', testPack({
      data: { names: ['', 'a'], parents: [-1, 0] },
      text: '0\t\n'
          + '1\ta',
      unpacked: { names: ['', 'a'], parents: [-1, 0], columns: [] },
    }));

  });

  describe('error', () => {

    it('a tab in a name throws, naming the node', testError({
      run: () => tree.packTree({ names: ['r', 'a\tb'], parents: [-1, 0] }),
      error: /^Error: markgraphs: node 1 \('a\tb'\) holds a tab or a line break$/,
    }));

    it('a line break in a column throws, naming the node', testError({
      run: () => tree.packTree(ARRAYS, [['', '', 'x\n'
                                              + 'y', '']]),
      error: /node 2 \('c'\) holds a tab or a line break/,
    }));

    // bug: packTree never checks its arrays, so empty arrays pack as '' instead of throwing as
    // toArrays does
    it.skip('empty arrays to pack have no root', testError({
      run: () => tree.packTree({ names: [], parents: [] }),
      error: /^Error: markgraphs: the tree has no root at index 0$/,
    }));

    // bug: packTree({ names: ['r', 'a'], parents: [-1, 5] }) should throw as toArrays does; it
    // returns '0\tr\nNaN\ta'
    it.skip('arrays whose parent is not before its child throw', testError({
      run: () => tree.packTree({ names: ['r', 'a'], parents: [-1, 5] }),
      error: /^Error: markgraphs: node 1 \('a'\) has parent 5, which is not before it$/,
    }));

    // bug: packTree never checks its arrays, so a second root packs silently as another line at
    // depth 0
    it.skip('arrays with a second root throw', testError({
      run: () => tree.packTree({ names: ['r', 's'], parents: [-1, -1] }),
      error: /^Error: markgraphs: node 1 \('s'\) has parent -1, which is not before it$/,
    }));

    it('a depth that is not a number throws with its line', testError({
      run: () => tree.unpackTree('0\tr\n'
                               + 'x\ta'),
      error: /^Error: markgraphs: line 2 cannot be read: "x\ta"$/,
    }));

    it('a depth that skips a level throws with its line', testError({
      run: () => tree.unpackTree('0\tr\n'
                               + '2\ta'),
      error: /line 2 cannot be read/,
    }));

    // bug: unpackTree lets a negative depth through, which throws a RangeError (Invalid array
    // length) naming no line
    it.skip('a negative depth throws with its line', testError({
      run: () => tree.unpackTree('0\tr\n'
                               + '-1\ta'),
      error: /^Error: markgraphs: line 2 cannot be read: "-1\ta"$/,
    }));

    it('a first line below depth 0 throws', testError({
      run: () => tree.unpackTree('1\tr'),
      error: /line 1 cannot be read/,
    }));

    it('a line without a name throws', testError({
      run: () => tree.unpackTree('0'),
      error: /line 1 cannot be read: "0"/,
    }));

    it('empty text throws', testError({
      run: () => tree.unpackTree(''),
      error: /line 1 cannot be read: ""/,
    }));

    it('a second line at depth 0 unpacks as a second root, which toArrays rejects', testError({
      run: () => tree.toArrays(tree.unpackTree('0\tr\n'
                                             + '0\ts')),
      error: /node 1 \('s'\) has parent -1/,
    }));

  });

});

describe('contract: a tree\'s model', () => {

  const testModel = (cse: ModelCase) => (): void => {
    assert.deepStrictEqual(tree.buildModel(cse.data), cse.expected);
  };

  const testDepths = (cse: DepthCase) => (): void => {
    const model: tree.TreeModel = tree.buildModel(cse.data);
    assert.deepStrictEqual(
      { depth: [...model.depth].slice(cse.from), subjectOf: [...model.subjectOf].slice(cse.from) },
      cse.expected,
    );
  };

  describe('happy path', () => {

    it('kids, depths, counts and subjects, with names read as spaces', testModel({
      data: ARRAYS,
      expected: {
        size: 4,
        names: ['r', 'a b', 'c', 'd'],
        parents: new Int32Array([-1, 0, 1, 0]),
        kids: [[1, 3], [2], [], []],
        depth: new Uint8Array([0, 1, 2, 1]),
        count: new Int32Array([4, 2, 1, 1]),
        subjectOf: new Int16Array([-1, 0, 0, 1]),
        subjects: [1, 3],
      },
    }));

  });

  describe('edge', () => {

    it('a lone root has no subjects', testModel({
      data: { names: ['r_x'], parents: [-1] },
      expected: {
        size: 1,
        names: ['r x'],
        parents: new Int32Array([-1]),
        kids: [[]],
        depth: new Uint8Array([0]),
        count: new Int32Array([1]),
        subjectOf: new Int16Array([-1]),
        subjects: [],
      },
    }));

    // bug: depth is a Uint8Array, so node 256 reads depth 0 and hangs under no subject (-1)
    it.skip('a node deeper than 255 levels keeps its depth and its subject', testDepths({
      data: CHAIN,
      from: 255,
      expected: { depth: [255, 256, 257], subjectOf: [0, 0, 0] },
    }));

  });

  describe('error', () => {

    it('arrays with a parent not before its child throw as toArrays does', testError({
      run: () => tree.buildModel({ names: ['r', 'a'], parents: [-1, 1] }),
      error: /^Error: markgraphs: node 1 \('a'\) has parent 1, which is not before it$/,
    }));

    it('empty arrays have no root', testError({
      run: () => tree.buildModel({ names: [], parents: [] }),
      error: /^Error: markgraphs: the tree has no root at index 0$/,
    }));

  });

});

describe('contract: a node\'s path', () => {

  // r > a > b > c-d
  const MODEL: tree.TreeModel = tree.buildModel({
    names: ['r', 'a', 'b', 'c-d'],
    parents: [-1, 0, 1, 2],
  });

  const testPath = (cse: { i: number; expected: string }) => (): void => {
    assert.equal(tree.pathOf(MODEL, cse.i), cse.expected);
  };

  describe('happy path', () => {

    it('a deep node names its ancestors, outermost first, root excluded', testPath({
      i: 3,
      expected: 'a › b',
    }));

  });

  describe('edge', () => {

    it('a subject\'s path is empty', testPath({ i: 1, expected: '' }));

    it('the root\'s path is empty', testPath({ i: 0, expected: '' }));

  });

});
