import assert from 'node:assert/strict';

import type { Entry, Relation } from '../../../src/markdown';
import { entryOf, readEntry } from '../../../src/markdown';

const relation = (entry: Entry, kind: string): string[] | undefined =>
  entry.relations.find((r: Relation): boolean => r.kind === kind)?.concepts;

const CAML: string = ': title    :: Machine Learning\n'
                   + ': alias    :: ML\n'
                   + ': hypernym :: [[ai]]\n'
                   + ': hyponym  ::\n'
                   + '             - [[supervised-learning]]\n'
                   + '             - [[unsupervised learning]]\n'
                   + ": antonym  :: ''\n"
                   + ': tldr     :: "A branch of AI: data in, predictions out."\n';

describe('readEntry', () => {

  it('reads caml', () => {
    const entry: Entry = readEntry(CAML);
    assert.equal(entry.title, 'Machine Learning');
    assert.equal(entry.tldr, 'A branch of AI: data in, predictions out.');
    assert.deepEqual(entry.relations, [
      { kind: 'alias', concepts: ['ML'] },
      { kind: 'hypernym', concepts: ['ai'] },
      { kind: 'hyponym', concepts: ['supervised-learning', 'unsupervised learning'] },
    ]);
  });

  it(
    'reads relations without brackets',
    () => assert.deepEqual(relation(readEntry(': synonym :: ai\n'), 'synonym'), ['ai']),
  );

  it('takes a plural attribute as its singular', () => {
    assert.deepEqual(relation(readEntry(': synonyms :: [[ai]]\n'), 'synonym'), ['ai']);
    assert.deepEqual(relation(readEntry(': aliases :: ML\n'), 'alias'), ['ML']);
  });

  const testEmpty = (params: { text: string }) => (): void => {
    assert.deepEqual(readEntry(params.text), { title: '', tldr: '', relations: [] });
  };

  it('an entry with nothing in it: \'\'', testEmpty({ text: '' }));

  it('an entry with nothing in it: \'sorry, no\'', testEmpty({ text: 'sorry, no' }));

});

describe('entryOf', () => {

  it('joins a plural with its singular, each concept once', () => {
    assert.deepEqual(
      relation(entryOf({ synonym: '[[a]]', synonyms: ['a', '[[b]]'] }), 'synonym'),
      ['a', 'b'],
    );
  });

  it('a value that is missing or empty is no relation', () => {
    assert.deepEqual(
      entryOf({ synonym: null, antonym: undefined, hyponym: [], alias: '' }).relations,
      [],
    );
  });

  it(
    'a value that is not text is read as text',
    () => assert.deepEqual(relation(entryOf({ alias: 42 }), 'alias'), ['42']),
  );

});
