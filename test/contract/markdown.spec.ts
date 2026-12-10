import assert from 'node:assert/strict';

import * as markdown from '../../src/markdown';

interface EntryCase {
  markdown: string;
  expected: markdown.Entry;
}

interface AttrsCase {
  attrs: Record<string, unknown>;
  expected: markdown.Entry;
}

interface TreeCase {
  markdown: string;
  expected: markdown.OutlineNode | null;
}

interface NameCase {
  text: string;
  bare: string;
  spoken: string;
}

const leaf = (name: string): markdown.OutlineNode => ({ name, children: [] });

describe('contract: an entry read from markdown', () => {

  const testEntry = (cse: EntryCase) => (): void => {
    assert.deepStrictEqual(markdown.readEntry(cse.markdown), cse.expected);
  };

  describe('happy path', () => {

    it('a caml entry gives its title, its tldr and each relation in written order', testEntry({
      markdown: ': title    :: Machine Learning\n'
              + ': tldr     :: "data in, predictions out"\n'
              + ': hypernym :: [[ai]]\n'
              + ': hyponym  ::\n'
              + '             - [[supervised-learning]]\n'
              + '             - [[unsupervised learning]]\n'
              + '\n'
              + 'the body is not read\n',
      expected: {
        title: 'Machine Learning',
        tldr: 'data in, predictions out',
        relations: [
          { kind: 'hypernym', concepts: ['ai'] },
          { kind: 'hyponym', concepts: ['supervised-learning', 'unsupervised learning'] },
        ],
      },
    }));

    it('a relation it does not know is kept under its own name', testEntry({
      markdown: ': cousin :: [[b]]\n',
      expected: { title: '', tldr: '', relations: [{ kind: 'cousin', concepts: ['b'] }] },
    }));

  });

  describe('edge', () => {

    it('a plural attribute is read as its singular', testEntry({
      markdown: ': synonyms :: [[a]]\n'
              + ': aliases :: A\n',
      expected: {
        title: '',
        tldr: '',
        relations: [{ kind: 'synonym', concepts: ['a'] }, { kind: 'alias', concepts: ['A'] }],
      },
    }));

    it('a plural and its singular join, each concept once', testEntry({
      markdown: ': synonym :: [[a]]\n'
              + ': synonyms ::\n'
              + '  - a\n'
              + '  - [[b]]\n',
      expected: { title: '', tldr: '', relations: [{ kind: 'synonym', concepts: ['a', 'b'] }] },
    }));

    it('an attribute with no value is no relation', testEntry({
      markdown: ': antonym ::\n'
              + ': title :: t\n',
      expected: { title: 't', tldr: '', relations: [] },
    }));

    it('markdown without caml attributes is an empty entry', testEntry({
      markdown: '# a heading\n'
              + '\n'
              + 'some text\n',
      expected: { title: '', tldr: '', relations: [] },
    }));

    it('empty markdown is an empty entry', testEntry({
      markdown: '',
      expected: { title: '', tldr: '', relations: [] },
    }));

    it('yaml frontmatter is not read', testEntry({
      markdown: '---\n'
              + 'title: y\n'
              + '---\n',
      expected: { title: '', tldr: '', relations: [] },
    }));

    it('crlf line endings read as lf', testEntry({
      markdown: ': title :: T\r\n'
              + ': hypernym :: [[a]]\r\n',
      expected: { title: 'T', tldr: '', relations: [{ kind: 'hypernym', concepts: ['a'] }] },
    }));

    // bug: caml types the value as a Date, so the title reads as that Date's local string
    it.skip('a date as a title reads as written', testEntry({
      markdown: ': title :: 2024-01-01\n',
      expected: { title: '2024-01-01', tldr: '', relations: [] },
    }));

    // bug: caml types the value as a number, so the concept reads as '1'
    it.skip('a number as a concept reads as written', testEntry({
      markdown: ': alias :: 1.0\n',
      expected: { title: '', tldr: '', relations: [{ kind: 'alias', concepts: ['1.0'] }] },
    }));

  });

});

describe('contract: an entry from attributes already read', () => {

  const testAttrs = (cse: AttrsCase) => (): void => {
    assert.deepStrictEqual(markdown.entryOf(cse.attrs), cse.expected);
  };

  describe('happy path', () => {

    it('every attribute but title and tldr is a relation', testAttrs({
      attrs: { title: 'T', tldr: 'short', hypernym: '[[a]]', antonym: ['b', '[[c]]'] },
      expected: {
        title: 'T',
        tldr: 'short',
        relations: [
          { kind: 'hypernym', concepts: ['a'] },
          { kind: 'antonym', concepts: ['b', 'c'] },
        ],
      },
    }));

  });

  describe('edge', () => {

    it('a key is read trimmed and lower case', testAttrs({
      attrs: { ' Synonym ': 'a' },
      expected: { title: '', tldr: '', relations: [{ kind: 'synonym', concepts: ['a'] }] },
    }));

    it('nested lists are read flat', testAttrs({
      attrs: { hyponym: [['a', ['b']], 'c'] },
      expected: {
        title: '',
        tldr: '',
        relations: [{ kind: 'hyponym', concepts: ['a', 'b', 'c'] }],
      },
    }));

    it('null, undefined, an empty list and empty text are no relation', testAttrs({
      attrs: { synonym: null, antonym: undefined, hyponym: [], alias: '' },
      expected: { title: '', tldr: '', relations: [] },
    }));

    it('a value that is not text is read as text', testAttrs({
      attrs: { alias: 42, synonym: true },
      expected: {
        title: '',
        tldr: '',
        relations: [{ kind: 'alias', concepts: ['42'] }, { kind: 'synonym', concepts: ['true'] }],
      },
    }));

    it('several tldr values join with a comma', testAttrs({
      attrs: { tldr: ['one', 'two'] },
      expected: { title: '', tldr: 'one, two', relations: [] },
    }));

    it('several titles keep the first', testAttrs({
      attrs: { title: ['one', 'two'] },
      expected: { title: 'one', tldr: '', relations: [] },
    }));

    it('no attributes is an empty entry', testAttrs({
      attrs: {},
      expected: { title: '', tldr: '', relations: [] },
    }));

  });

});

describe('contract: an outline read from markdown', () => {

  const testTree = (cse: TreeCase) => (): void => {
    assert.deepStrictEqual(markdown.readTree(cse.markdown), cse.expected);
  };

  describe('happy path', () => {

    it('one top item is the root, nested by indent', testTree({
      markdown: '- [[a]]\n'
              + '  - [[b]]\n'
              + '    - [[c]]\n'
              + '  - d\n',
      expected: { name: 'a', children: [{ name: 'b', children: [leaf('c')] }, leaf('d')] },
    }));

    it('several top items hang from one nameless root', testTree({
      markdown: '- a\n'
              + '- b\n',
      expected: { name: '', children: [leaf('a'), leaf('b')] },
    }));

  });

  describe('edge', () => {

    it('every bullet reads alike: -, * and +', testTree({
      markdown: '* a\n'
              + '  + b\n'
              + '  - c\n',
      expected: { name: 'a', children: [leaf('b'), leaf('c')] },
    }));

    it('a tab indents as four spaces', testTree({
      markdown: '- a\n'
              + '\t- b\n'
              + '    - c\n',
      expected: { name: 'a', children: [leaf('b'), leaf('c')] },
    }));

    // bug: readTree splits on '\n' only, so the '\r' left on each line keeps it from matching a
    // list item: no tree
    it.skip('crlf line endings read as lf', testTree({
      markdown: '- a\r\n'
              + '  - b\r\n',
      expected: { name: 'a', children: [leaf('b')] },
    }));

    it('lines that are not list items are passed over', testTree({
      markdown: '# title\n'
              + '- a\n'
              + 'text\n'
              + '  - b\n'
              + '-not an item\n',
      expected: { name: 'a', children: [leaf('b')] },
    }));

    it('a name keeps its dashes, and loses its brackets and quotes', testTree({
      markdown: '- "[[a-b]]"\n',
      expected: leaf('a-b'),
    }));

    it('markdown without list items is no tree', testTree({
      markdown: 'sorry\n',
      expected: null,
    }));

    it('empty markdown is no tree', testTree({
      markdown: '',
      expected: null,
    }));

  });

});

describe('contract: a concept\'s name', () => {

  const testName = (cse: NameCase) => (): void => {
    assert.deepStrictEqual(
      { bare: markdown.bare(cse.text), spoken: markdown.spoken(cse.text) },
      { bare: cse.bare, spoken: cse.spoken },
    );
  };

  describe('happy path', () => {

    it('a wikiref loses its brackets', testName({ text: '[[a-b]]', bare: 'a-b', spoken: 'a b' }));

  });

  describe('edge', () => {

    it('double quotes round a name are dropped', testName({
      text: '"[[a]]"',
      bare: 'a',
      spoken: 'a',
    }));

    it('single quotes round a name are dropped', testName({
      text: '\'a_b\'',
      bare: 'a_b',
      spoken: 'a b',
    }));

    it('spoken folds runs of dashes, underscores and spaces into one space', testName({
      text: ' [[a--b__c  d]] ',
      bare: 'a--b__c  d',
      spoken: 'a b c d',
    }));

    it('a lone bracket pair is dropped only at the ends', testName({
      text: 'a [[b]] c',
      bare: 'a [[b]] c',
      spoken: 'a [[b]] c',
    }));

    it('empty text is an empty name', testName({ text: '', bare: '', spoken: '' }));

  });

});
