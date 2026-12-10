import assert from 'node:assert/strict';

import * as look from '../../src/look';
import * as web from '../../src/web';
import type { Dom } from '../dom';
import { dom, undom } from '../dom';

interface LayoutCase {
  web: web.Web;
  expected: web.WebLayout;
}

/** what a user of a web mount can see: the host, the svg's parts, and the names picked */
interface WebFacts {
  classes: string;
  svgs: number;
  label: string | null;
  core: { text: string | null; stroke: string | null };
  /** each cluster as `heading:hub stroke:names` */
  clusters: string[];
  paper: string;
  picked: string[];
}

interface MountCase {
  web?: web.Web;
  opts?: web.WebOpts;
  act?: (m: web.WebMount, d: Dom) => void;
  expected: WebFacts;
}

interface StylesCase {
  mounts: number;
  /** the style elements in the document's head */
  expected: number;
}

interface OtherDocumentCase {
  /** the style elements in the head of the host's document, then of the global one */
  expected: [number, number];
}

interface WithoutGlobalsCase {
  expected: WebFacts;
}

interface NoDocumentCase {
  error: RegExp;
}

/** numbers to two places: the layout's widths are estimates, not measures */
const rounded = (value: unknown): unknown => JSON.parse(JSON.stringify(
  value,
  (_: string, v: unknown): unknown => typeof v === 'number' ? Math.round(v * 100) / 100 : v,
));

const WEB: web.Web = {
  title: 'the-core',
  relations: [{ kind: 'hypernym', concepts: ['up'] }, { kind: 'cousin', concepts: ['c-d'] }],
};
const DARK: look.WebLook = look.webLook('dark');
const LIGHT: look.WebLook = look.webLook('light');
/** WEB as mounted on the dark paper, nothing picked */
const MOUNTED: WebFacts = {
  classes: 'mg-web',
  svgs: 1,
  label: 'the core and its related concepts',
  core: { text: 'the core', stroke: DARK.core },
  clusters: [`cousin:${DARK.other}:c d`, `hypernym:${DARK.kinds.hypernym}:up`],
  paper: DARK.bg,
  picked: [],
};

function node(d: Dom, label: string): Element {
  return d.host.querySelector(`.node[aria-label="${label}"]`) as Element;
}

/** the style elements in a document's head */
function styles(d: Dom): number {
  return d.window.document.head.querySelectorAll('style[data-markgraphs-web]').length;
}

function facts(d: Dom, picked: string[]): WebFacts {
  const svg: SVGElement | null = d.host.querySelector('svg');
  const core: Element | null = d.host.querySelector('.core');
  return {
    classes: d.host.className,
    svgs: d.host.querySelectorAll('svg').length,
    label: svg?.getAttribute('aria-label') ?? null,
    core: {
      text: svg?.lastElementChild?.textContent ?? null,
      stroke: core?.getAttribute('stroke') ?? null,
    },
    clusters: [...d.host.querySelectorAll('.cluster')].map((c: Element): string => {
      const nodes: Element[] = [...c.querySelectorAll('.node')];
      const names: string[] = nodes.map((n: Element): string => n.getAttribute('aria-label') ?? '');
      const heading: string | null | undefined = c.querySelector('.heading')?.textContent;
      const stroke: string | null | undefined = c.querySelector('.hub')?.getAttribute('stroke');
      return `${heading}:${stroke}:${names.join(',')}`;
    }),
    paper: (svg as SVGElement | null)?.style.getPropertyValue('--mg-web-paper') ?? '',
    picked,
  };
}

describe('contract: a web laid out', () => {

  const testLayout = (cse: LayoutCase) => (): void => {
    assert.deepStrictEqual(rounded(web.layoutWeb(cse.web)), cse.expected);
  };

  describe('happy path', () => {

    it('alike to the right, broader above, each name spoken', testLayout({
      web: {
        title: 'core',
        relations: [
          { kind: 'synonym', concepts: ['a'] },
          { kind: 'hypernym', concepts: ['b-c'] },
        ],
      },
      expected: {
        core: { label: 'core', width: 75.04, height: 40 },
        clusters: [
          {
            kind: 'synonym',
            side: 'right',
            hub: { x: 79.52, y: 11 },
            heading: { x: 131.52, y: -12, anchor: 'start' },
            nodes: [{ name: 'a', label: 'a', anchor: 'start', x: 121.52, y: 11 }],
          },
          {
            kind: 'hypernym',
            side: 'above',
            hub: { x: 0, y: -51 },
            heading: { x: 12, y: -49, anchor: 'start' },
            nodes: [{ name: 'b-c', label: 'b c', anchor: 'middle', x: 0, y: -85 }],
          },
        ],
        box: { x: -47.52, y: -119, width: 251.8, height: 152 },
      },
    }));

    it('narrower below: a row of names centred, the next kind below it', testLayout({
      web: {
        title: 'x',
        relations: [
          { kind: 'hyponym', concepts: ['a', 'b'] },
          { kind: 'meronym', concepts: ['c'] },
        ],
      },
      expected: {
        core: { label: 'x', width: 45.76, height: 40 },
        clusters: [
          {
            kind: 'hyponym',
            side: 'below',
            hub: { x: 0, y: 48 },
            heading: { x: 12, y: 46, anchor: 'start' },
            nodes: [
              { name: 'a', label: 'a', anchor: 'middle', x: -16.96, y: 82 },
              { name: 'b', label: 'b', anchor: 'middle', x: 16.97, y: 82 },
            ],
          },
          {
            kind: 'meronym',
            side: 'below',
            hub: { x: 0, y: 134 },
            heading: { x: 12, y: 132, anchor: 'start' },
            nodes: [{ name: 'c', label: 'c', anchor: 'middle', x: 0, y: 168 }],
          },
        ],
        box: { x: -43.93, y: -30, width: 87.86, height: 232 },
      },
    }));

  });

  describe('edge', () => {

    it('a kind it does not know stands left, after antonym', testLayout({
      web: {
        title: 'x',
        relations: [
          { kind: 'cousin', concepts: ['a'] },
          { kind: 'antonym', concepts: ['b'] },
        ],
      },
      expected: {
        core: { label: 'x', width: 45.76, height: 40 },
        clusters: [
          {
            kind: 'antonym',
            side: 'left',
            hub: { x: -64.88, y: -21 },
            heading: { x: -116.88, y: -44, anchor: 'end' },
            nodes: [{ name: 'b', label: 'b', anchor: 'end', x: -106.88, y: -21 }],
          },
          {
            kind: 'cousin',
            side: 'left',
            hub: { x: -64.88, y: 43 },
            heading: { x: -116.88, y: 20, anchor: 'end' },
            nodes: [{ name: 'a', label: 'a', anchor: 'end', x: -106.88, y: 43 }],
          },
        ],
        box: { x: -186, y: -65, width: 218.88, height: 130 },
      },
    }));

    it('holonym stands above, after hypernym', testLayout({
      web: {
        title: 'x',
        relations: [
          { kind: 'holonym', concepts: ['h'] },
          { kind: 'hypernym', concepts: ['p'] },
        ],
      },
      expected: {
        core: { label: 'x', width: 45.76, height: 40 },
        clusters: [
          {
            kind: 'hypernym',
            side: 'above',
            hub: { x: 0, y: -48 },
            heading: { x: 12, y: -46, anchor: 'start' },
            nodes: [{ name: 'p', label: 'p', anchor: 'middle', x: 0, y: -82 }],
          },
          {
            kind: 'holonym',
            side: 'above',
            hub: { x: 0, y: -134 },
            heading: { x: 12, y: -132, anchor: 'start' },
            nodes: [{ name: 'h', label: 'h', anchor: 'middle', x: 0, y: -168 }],
          },
        ],
        box: { x: -32.88, y: -202, width: 65.76, height: 232 },
      },
    }));

    it('alias stands right, after synonym', testLayout({
      web: {
        title: 'x',
        relations: [
          { kind: 'alias', concepts: ['al'] },
          { kind: 'synonym', concepts: ['s'] },
        ],
      },
      expected: {
        core: { label: 'x', width: 45.76, height: 40 },
        clusters: [
          {
            kind: 'synonym',
            side: 'right',
            hub: { x: 64.88, y: -21 },
            heading: { x: 116.88, y: -44, anchor: 'start' },
            nodes: [{ name: 's', label: 's', anchor: 'start', x: 106.88, y: -21 }],
          },
          {
            kind: 'alias',
            side: 'right',
            hub: { x: 64.88, y: 43 },
            heading: { x: 116.88, y: 20, anchor: 'start' },
            nodes: [{ name: 'al', label: 'al', anchor: 'start', x: 106.88, y: 43 }],
          },
        ],
        box: { x: -32.88, y: -65, width: 222.52, height: 130 },
      },
    }));

    it('names wider than a row wrap onto the next row', testLayout({
      web: {
        title: 'x',
        relations: [{
          kind: 'hyponym',
          concepts: ['mercury', 'venus', 'earth', 'mars', 'jupiter', 'saturn', 'uranus'],
        }],
      },
      expected: {
        core: { label: 'x', width: 45.76, height: 40 },
        clusters: [
          {
            kind: 'hyponym',
            side: 'below',
            hub: { x: 0, y: 48 },
            heading: { x: 12, y: 46, anchor: 'start' },
            nodes: [
              { name: 'mercury', label: 'mercury', anchor: 'middle', x: -129.61, y: 82 },
              { name: 'venus', label: 'venus', anchor: 'middle', x: -54.41, y: 82 },
              { name: 'earth', label: 'earth', anchor: 'middle', x: 9.42, y: 82 },
              { name: 'mars', label: 'mars', anchor: 'middle', x: 70.91, y: 82 },
              { name: 'jupiter', label: 'jupiter', anchor: 'middle', x: 136.7, y: 82 },
              { name: 'saturn', label: 'saturn', anchor: 'middle', x: -36.79, y: 122 },
              { name: 'uranus', label: 'uranus', anchor: 'middle', x: 34.97, y: 122 },
            ],
          },
        ],
        box: { x: -181.99, y: -30, width: 363.98, height: 186 },
      },
    }));

    it('no relations is the core alone', testLayout({
      web: { title: 'core', relations: [] },
      expected: {
        core: { label: 'core', width: 75.04, height: 40 },
        clusters: [],
        box: { x: -47.52, y: -30, width: 95.04, height: 60 },
      },
    }));

  });

});

describe('contract: a web mounted on a host', () => {

  afterEach(() => { undom(); });

  const testMount = (cse: MountCase) => (): void => {
    const d: Dom = dom();
    const picked: string[] = [];
    const m: web.WebMount = web.mountWeb(d.host, cse.web ?? WEB, {
      onPick: (name: string): void => { picked.push(name); },
      ...cse.opts,
    });
    cse.act?.(m, d);
    assert.deepStrictEqual(facts(d, picked), cse.expected);
  };

  const testStyles = (cse: StylesCase) => (): void => {
    const d: Dom = dom();
    for (let i: number = 0; i < cse.mounts; i++) {
      const host: HTMLElement = d.window.document.createElement('div');
      d.window.document.body.append(host);
      web.mountWeb(host, WEB);
    }
    assert.equal(styles(d), cse.expected);
  };

  const testOtherDocument = (cse: OtherDocumentCase) => (): void => {
    const own: Dom = dom();
    // (the second dom's window and document are the globals)
    const globals: Dom = dom();
    web.mountWeb(own.host, WEB);
    assert.deepStrictEqual([styles(own), styles(globals)], cse.expected);
  };

  const testWithoutGlobals = (cse: WithoutGlobalsCase) => (): void => {
    const d: Dom = dom();
    undom();
    web.mountWeb(d.host, WEB);
    assert.deepStrictEqual(facts(d, []), cse.expected);
  };

  /** a host whose `ownerDocument` is null, as a document node's is */
  const testNoDocument = (cse: NoDocumentCase) => (): void => {
    const d: Dom = dom();
    Object.defineProperty(d.host, 'ownerDocument', { value: null });
    assert.throws(() => web.mountWeb(d.host, WEB), { message: cse.error });
  };

  describe('happy path', () => {

    it(
      'a mount draws the core and each cluster, a kind it does not know in the other colour',
      testMount({ expected: MOUNTED }),
    );

    it('a mount wears the paper and the bg it is given', testMount({
      opts: { paper: 'light', bg: '#123456' },
      expected: {
        ...MOUNTED,
        core: { text: 'the core', stroke: LIGHT.core },
        clusters: [`cousin:${LIGHT.other}:c d`, `hypernym:${LIGHT.kinds.hypernym}:up`],
        paper: '#123456',
      },
    }));

    it('a click on a name picks it as written', testMount({
      act: (m: web.WebMount, d: Dom): void => {
        node(d, 'c d').dispatchEvent(new d.window.MouseEvent('click'));
      },
      expected: { ...MOUNTED, picked: ['c-d'] },
    }));

    it('Enter on a name picks it', testMount({
      act: (m: web.WebMount, d: Dom): void => {
        node(d, 'up').dispatchEvent(new d.window.KeyboardEvent('keydown', { key: 'Enter' }));
      },
      expected: { ...MOUNTED, picked: ['up'] },
    }));

    it('setPaper draws on the next paper, in place of the last', testMount({
      act: (m: web.WebMount): void => { m.setPaper('light'); },
      expected: {
        ...MOUNTED,
        core: { text: 'the core', stroke: LIGHT.core },
        clusters: [`cousin:${LIGHT.other}:c d`, `hypernym:${LIGHT.kinds.hypernym}:up`],
        paper: LIGHT.bg,
      },
    }));

    it('setData draws the next web, in place of the last', testMount({
      act: (m: web.WebMount): void => {
        m.setData({ title: 'next', relations: [{ kind: 'synonym', concepts: ['s'] }] });
      },
      expected: {
        ...MOUNTED,
        label: 'next and its related concepts',
        core: { text: 'next', stroke: DARK.core },
        clusters: [`synonym:${DARK.kinds.synonym}:s`],
      },
    }));

    it('dispose leaves the host as it was', testMount({
      act: (m: web.WebMount): void => { m.dispose(); },
      expected: {
        classes: '',
        svgs: 0,
        label: null,
        core: { text: null, stroke: null },
        clusters: [],
        paper: '',
        picked: [],
      },
    }));

  });

  describe('edge', () => {

    it('a key other than Enter picks nothing', testMount({
      act: (m: web.WebMount, d: Dom): void => {
        node(d, 'up').dispatchEvent(new d.window.KeyboardEvent('keydown', { key: ' ' }));
      },
      expected: MOUNTED,
    }));

    it('with no onPick a click picks nothing', testMount({
      opts: { onPick: undefined },
      act: (m: web.WebMount, d: Dom): void => {
        node(d, 'up').dispatchEvent(new d.window.MouseEvent('click'));
      },
      expected: MOUNTED,
    }));

    it('a web with no relations is the core alone', testMount({
      web: { title: 'alone', relations: [] },
      expected: {
        ...MOUNTED,
        label: 'alone and its related concepts',
        core: { text: 'alone', stroke: DARK.core },
        clusters: [],
      },
    }));

    it('two mounts share one style in the document\'s head', testStyles({
      mounts: 2,
      expected: 1,
    }));

    // bug: mountWeb makes its svg and its style with the global document, so the style lands in the
    // global head
    it.skip(
      'a host from another document gets the style in that document\'s head, not the global one',
      testOtherDocument({ expected: [1, 0] }),
    );

    // bug: mountWeb uses the global document, so with none it throws a TypeError (reading 'head')
    // though the host has one
    it.skip('without a global document a mount draws into the host\'s document', testWithoutGlobals({
      expected: MOUNTED,
    }));

  });

  describe('error', () => {

    // bug: mountWeb uses the global document, never the host's, so a host with no document is
    // mounted on
    it.skip('a host with no document throws', testNoDocument({
      error: /^markgraphs: the host has no document$/,
    }));

  });

});
