import assert from 'node:assert/strict';

import * as look from '../../src/look';
import * as markdown from '../../src/markdown';
import * as tree from '../../src/tree';
import * as web from '../../src/web';

interface SurfaceCase {
  surface: object;
  names: string[];
}

/** each subpath's surface as listed in the readme */
const testSurface = (params: SurfaceCase) => (): void => {
  assert.deepEqual(Object.keys(params.surface).sort(), [...params.names].sort());
  for (const [key, value] of Object.entries(params.surface)) {
    assert.equal(typeof value, 'function', key);
  }
};

describe('contract: what each subpath exports', () => {

  describe('happy path', () => {

    it('/tree exports every documented name, and nothing else', testSurface({
      surface: tree,
      names: [
        'fromNested', 'toArrays', 'packTree', 'unpackTree', 'buildModel', 'pathOf', 'layoutTree',
        'thickness', 'branchView', 'fitView', 'scaleAcross', 'zoomView', 'revealView', 'clampTx',
        'clampTy', 'isWhole', 'limbDrop', 'mountTree',
      ],
    }));

    it('/web exports every documented name, and nothing else', testSurface({
      surface: web,
      names: ['layoutWeb', 'mountWeb'],
    }));

    it('/markdown exports every documented name, and nothing else', testSurface({
      surface: markdown,
      names: ['bare', 'spoken', 'entryOf', 'readEntry', 'readTree'],
    }));

    it('/look exports every documented name, and nothing else', testSurface({
      surface: look,
      names: ['treeLook', 'webLook'],
    }));

  });

});
