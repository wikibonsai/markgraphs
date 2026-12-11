import assert from 'node:assert/strict';

import type { Paper } from '../../../src/look';
import { contrast } from '../../../src/look/color';
import { webLook } from '../../../src/look';

const hex = (css: string): number => parseInt(css.slice(1), 16);

describe('webLook', () => {

  const testReads = (params: { paper: Paper }) => (): void => {
    const { bg, core, bark, kinds, other } = webLook(params.paper);
    for (const c of [core, bark, other, ...Object.values(kinds)]) {
      assert.ok(contrast(hex(c), hex(bg)) >= 3, c);
    }
  };

  it('dark: every kind\'s colour reads on the paper', testReads({ paper: 'dark' }));

  it('light: every kind\'s colour reads on the paper', testReads({ paper: 'light' }));

});
