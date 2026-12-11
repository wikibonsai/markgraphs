import assert from 'node:assert/strict';

import { bandTone } from '../../../src/look/look';

interface ToneCase {
  i: number;
  n: number;
  expected: { dh: number; dl: number };
}

interface ThrowsCase {
  i: number;
  n: number;
  error: RegExp;
}

describe('bandTone', () => {

  const testTone = (cse: ToneCase) => (): void => {
    assert.deepStrictEqual(bandTone(cse.i, cse.n), cse.expected);
  };

  const testThrows = (cse: ThrowsCase) => (): void => {
    assert.throws(() => bandTone(cse.i, cse.n), cse.error);
  };

  // success

  it(
    'the first of two bands drifts back and lightens',
    testTone({ i: 0, n: 2, expected: { dh: -0.06, dl: 0.07 } }),
  );

  it(
    'the last of two bands drifts on and darkens',
    testTone({ i: 1, n: 2, expected: { dh: 0.06, dl: -0.07 } }),
  );

  // edge

  it('a lone band does not drift', testTone({ i: 0, n: 1, expected: { dh: 0, dl: 0 } }));

  it(
    'the last of an odd count keeps its lightness',
    testTone({ i: 2, n: 3, expected: { dh: 0.06, dl: 0 } }),
  );

  // error

  it('a band past the last throws', testThrows({ i: 2, n: 2, error: /^Error: markgraphs look: no band 2 of 2$/ }));

  it('a negative band throws', testThrows({ i: -1, n: 2, error: /^Error: markgraphs look: no band -1 of 2$/ }));

  it('a band that is not whole throws', testThrows({ i: 0.5, n: 2, error: /^Error: markgraphs look: no band 0.5 of 2$/ }));

  it('a count that is not whole throws', testThrows({ i: 0, n: 1.5, error: /^Error: markgraphs look: no band 0 of 1.5$/ }));

  it('no bands at all throws', testThrows({ i: 0, n: 0, error: /^Error: markgraphs look: no band 0 of 0$/ }));

});
