import assert from 'node:assert/strict';

import * as look from '../../src/look';
import * as tree from '../../src/tree';

interface TreeLookCase {
  data: tree.TreeArrays;
  paper: look.Paper;
  expected: look.TreeLook;
}

interface WebLookCase {
  paper: look.Paper;
  expected: look.WebLook;
}

/** r > (a > b), (c > d), e */
const BANDED: tree.TreeArrays = {
  names: ['r', 'a', 'b', 'c', 'd', 'e'],
  parents: [-1, 0, 1, 0, 3, 0],
};
/** each paper's own colours; a case fills in its subjects and leaves */
const DARK: look.TreeLook = {
  paper: 'dark',
  dark: true,
  bg: '#061412',
  soil: '#1c3030',
  warm: '#ffc861',
  pick: '#f2b84b',
  root: '#7fd65a',
  bark: '#9c7450',
  subjects: [],
  leaves: [],
};
const LIGHT: look.TreeLook = {
  paper: 'light',
  dark: false,
  bg: '#f3fcf8',
  soil: '#e4d6bc',
  warm: '#d9861c',
  pick: '#f2b84b',
  root: '#4f9a2e',
  bark: '#4e3d30',
  subjects: [],
  leaves: [],
};

describe('contract: a tree\'s look', () => {

  const testTreeLook = (cse: TreeLookCase) => (): void => {
    assert.deepStrictEqual(look.treeLook(tree.buildModel(cse.data), cse.paper), cse.expected);
  };

  describe('happy path', () => {

    it(
      'dark: a band per subject with children, a leaf green per top branch, a childless subject in its leaf\'s green',
      testTreeLook({
        data: BANDED,
        paper: 'dark',
        expected: {
          ...DARK,
          subjects: ['#d8bd61', '#8bc8c7', '#61b456'],
          leaves: ['', '', '#79ad57', '', '#8cbc5d', '#61b456'],
        },
      }),
    );

    it('light: the same tree on the light paper', testTreeLook({
      data: BANDED,
      paper: 'light',
      expected: {
        ...LIGHT,
        subjects: ['#a0821f', '#419f9d', '#569c4c'],
        leaves: ['', '', '#6e9c4f', '', '#73984d', '#569c4c'],
      },
    }));

  });

  describe('edge', () => {

    it('one band: the lone branch wears the one tone', testTreeLook({
      data: { names: ['r', 'a', 'b'], parents: [-1, 0, 1] },
      paper: 'light',
      expected: { ...LIGHT, subjects: ['#4e8534'], leaves: ['', '', '#6e9c4f'] },
    }));

    it('no band: every subject is a leaf and wears its leaf green', testTreeLook({
      data: { names: ['r', 'a', 'b'], parents: [-1, 0, 0] },
      paper: 'dark',
      expected: { ...DARK, subjects: ['#79ad57', '#97d267'], leaves: ['', '#79ad57', '#97d267'] },
    }));

    it('more top branches than leaf greens: the ninth wears the first green again', testTreeLook({
      data: {
        names: ['r', 's0', 's1', 's2', 's3', 's4', 's5', 's6', 's7', 's8'],
        parents: [-1, 0, 0, 0, 0, 0, 0, 0, 0, 0],
      },
      paper: 'dark',
      expected: {
        ...DARK,
        subjects: [
          '#79ad57', '#94a650', '#8cbc5d', '#a8d162', '#97d267', '#61b456', '#7ec761', '#7dc85e',
          '#79ad57',
        ],
        leaves: [
          '',
          '#79ad57', '#94a650', '#8cbc5d', '#a8d162', '#97d267', '#61b456', '#7ec761', '#7dc85e',
          '#79ad57',
        ],
      },
    }));

    it('a lone root has no subjects and no leaf colour', testTreeLook({
      data: { names: ['r'], parents: [-1] },
      paper: 'dark',
      expected: { ...DARK, subjects: [], leaves: [''] },
    }));

  });

});

describe('contract: a web\'s look', () => {

  const testWebLook = (cse: WebLookCase) => (): void => {
    assert.deepStrictEqual(look.webLook(cse.paper), cse.expected);
  };

  describe('happy path', () => {

    it('dark: a colour per kind of relation, and one for the rest', testWebLook({
      paper: 'dark',
      expected: {
        bg: '#061412',
        ink: '#eae6da',
        hover: '#14b8a6',
        core: '#7fd65a',
        bark: '#9c7450',
        kinds: {
          hypernym: '#d8bd61',
          hyponym: '#66d761',
          synonym: '#8bc8e8',
          alias: '#65d7b9',
          antonym: '#f0916f',
        },
        other: '#bbd761',
      },
    }));

    it('light: a colour per kind of relation, and one for the rest', testWebLook({
      paper: 'light',
      expected: {
        bg: '#f3fcf8',
        ink: '#2f2a24',
        hover: '#0f766e',
        core: '#4f9a2e',
        bark: '#6b5540',
        kinds: {
          hypernym: '#8a5f1e',
          hyponym: '#2a9f1f',
          synonym: '#3a7fa8',
          alias: '#2a8f7e',
          antonym: '#c0563a',
        },
        other: '#6c7f3a',
      },
    }));

  });

});
