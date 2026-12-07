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

/** numbers to two places: the layout's widths are estimates, not measures */
const rounded = (value: unknown): unknown => JSON.parse(JSON.stringify(value, (_: string, v: unknown): unknown =>
  typeof v === 'number' ? Math.round(v * 100) / 100 : v));

const WEB: web.Web = { title: 'the-core', relations: [{ kind: 'hypernym', concepts: ['up'] }, { kind: 'cousin', concepts: ['c-d'] }] };
const DARK: look.WebLook = look.webLook('dark');
const LIGHT: look.WebLook = look.webLook('light');

function facts(d: Dom, picked: string[]): WebFacts {
  const svg: SVGElement | null = d.host.querySelector('svg');
  const core: Element | null = d.host.querySelector('.core');
  return {
    classes: d.host.className,
    svgs: d.host.querySelectorAll('svg').length,
    label: svg?.getAttribute('aria-label') ?? null,
    core: { text: svg?.lastElementChild?.textContent ?? null, stroke: core?.getAttribute('stroke') ?? null },
    clusters: [...d.host.querySelectorAll('.cluster')].map((c: Element): string => {
      const names: string[] = [...c.querySelectorAll('.node')].map((n: Element): string => n.getAttribute('aria-label') ?? '');
      return `${c.querySelector('.heading')?.textContent}:${c.querySelector('.hub')?.getAttribute('stroke')}:${names.join(',')}`;
    }),
    paper: (svg as SVGElement | null)?.style.getPropertyValue('--mg-web-paper') ?? '',
    picked,
  };
}

describe('contract: a web laid out', () => {

  const testLayout = (cse: LayoutCase) => (): void => {
    assert.deepStrictEqual(rounded(web.layoutWeb(cse.web)), cse.expected);
  };

  // success

  it('alike to the right, broader above, each name spoken', testLayout({
    web: { title: 'core', relations: [{ kind: 'synonym', concepts: ['a'] }, { kind: 'hypernym', concepts: ['b-c'] }] },
    expected: {
      core: { label: 'core', width: 75.04, height: 40 },
      clusters: [
        {
          kind: 'synonym', side: 'right', hub: { x: 79.52, y: 11 }, heading: { x: 131.52, y: -12, anchor: 'start' },
          nodes: [{ name: 'a', label: 'a', anchor: 'start', x: 121.52, y: 11 }],
        },
        {
          kind: 'hypernym', side: 'above', hub: { x: 0, y: -51 }, heading: { x: 12, y: -49, anchor: 'start' },
          nodes: [{ name: 'b-c', label: 'b c', anchor: 'middle', x: 0, y: -85 }],
        },
      ],
      box: { x: -47.52, y: -119, width: 251.8, height: 152 },
    },
  }));

  it('narrower below: a row of names centred, the next kind below it', testLayout({
    web: { title: 'x', relations: [{ kind: 'hyponym', concepts: ['a', 'b'] }, { kind: 'meronym', concepts: ['c'] }] },
    expected: {
      core: { label: 'x', width: 45.76, height: 40 },
      clusters: [
        {
          kind: 'hyponym', side: 'below', hub: { x: 0, y: 48 }, heading: { x: 12, y: 46, anchor: 'start' },
          nodes: [{ name: 'a', label: 'a', anchor: 'middle', x: -16.96, y: 82 }, { name: 'b', label: 'b', anchor: 'middle', x: 16.97, y: 82 }],
        },
        {
          kind: 'meronym', side: 'below', hub: { x: 0, y: 134 }, heading: { x: 12, y: 132, anchor: 'start' },
          nodes: [{ name: 'c', label: 'c', anchor: 'middle', x: 0, y: 168 }],
        },
      ],
      box: { x: -43.93, y: -30, width: 87.86, height: 232 },
    },
  }));

  // edge

  it('a kind it does not know stands left, after antonym', testLayout({
    web: { title: 'x', relations: [{ kind: 'cousin', concepts: ['a'] }, { kind: 'antonym', concepts: ['b'] }] },
    expected: {
      core: { label: 'x', width: 45.76, height: 40 },
      clusters: [
        {
          kind: 'antonym', side: 'left', hub: { x: -64.88, y: -21 }, heading: { x: -116.88, y: -44, anchor: 'end' },
          nodes: [{ name: 'b', label: 'b', anchor: 'end', x: -106.88, y: -21 }],
        },
        {
          kind: 'cousin', side: 'left', hub: { x: -64.88, y: 43 }, heading: { x: -116.88, y: 20, anchor: 'end' },
          nodes: [{ name: 'a', label: 'a', anchor: 'end', x: -106.88, y: 43 }],
        },
      ],
      box: { x: -186, y: -65, width: 218.88, height: 130 },
    },
  }));

  it('no relations is the core alone', testLayout({
    web: { title: 'core', relations: [] },
    expected: { core: { label: 'core', width: 75.04, height: 40 }, clusters: [], box: { x: -47.52, y: -30, width: 95.04, height: 60 } },
  }));

});

describe('contract: a web mounted on a host', () => {

  afterEach(() => { undom(); });

  const testMount = (cse: MountCase) => (): void => {
    const d: Dom = dom();
    const picked: string[] = [];
    const m: web.WebMount = web.mountWeb(d.host, cse.web ?? WEB, { onPick: (name: string): void => { picked.push(name); }, ...cse.opts });
    cse.act?.(m, d);
    assert.deepStrictEqual(facts(d, picked), cse.expected);
  };

  const testThrows = (cse: { error: RegExp }) => (): void => {
    const d: Dom = dom();
    undom();
    assert.throws(() => web.mountWeb(d.host, WEB), cse.error);
  };

  const node = (d: Dom, label: string): Element => d.host.querySelector(`.node[aria-label="${label}"]`) as Element;

  // success

  it('a mount draws the core and each cluster, a kind it does not know in the other colour', testMount({
    expected: {
      classes: 'mg-web', svgs: 1, label: 'the core and its related concepts', core: { text: 'the core', stroke: DARK.core },
      clusters: [`cousin:${DARK.other}:c d`, `hypernym:${DARK.kinds.hypernym}:up`], paper: DARK.bg, picked: [],
    },
  }));

  it('a mount wears the paper and the bg it is given', testMount({
    opts: { paper: 'light', bg: '#123456' },
    expected: {
      classes: 'mg-web', svgs: 1, label: 'the core and its related concepts', core: { text: 'the core', stroke: LIGHT.core },
      clusters: [`cousin:${LIGHT.other}:c d`, `hypernym:${LIGHT.kinds.hypernym}:up`], paper: '#123456', picked: [],
    },
  }));

  it('a click on a name picks it as written', testMount({
    act: (m: web.WebMount, d: Dom): void => { node(d, 'c d').dispatchEvent(new d.window.MouseEvent('click')); },
    expected: {
      classes: 'mg-web', svgs: 1, label: 'the core and its related concepts', core: { text: 'the core', stroke: DARK.core },
      clusters: [`cousin:${DARK.other}:c d`, `hypernym:${DARK.kinds.hypernym}:up`], paper: DARK.bg, picked: ['c-d'],
    },
  }));

  it('Enter on a name picks it', testMount({
    act: (m: web.WebMount, d: Dom): void => { node(d, 'up').dispatchEvent(new d.window.KeyboardEvent('keydown', { key: 'Enter' })); },
    expected: {
      classes: 'mg-web', svgs: 1, label: 'the core and its related concepts', core: { text: 'the core', stroke: DARK.core },
      clusters: [`cousin:${DARK.other}:c d`, `hypernym:${DARK.kinds.hypernym}:up`], paper: DARK.bg, picked: ['up'],
    },
  }));

  it('setPaper draws on the next paper, in place of the last', testMount({
    act: (m: web.WebMount): void => { m.setPaper('light'); },
    expected: {
      classes: 'mg-web', svgs: 1, label: 'the core and its related concepts', core: { text: 'the core', stroke: LIGHT.core },
      clusters: [`cousin:${LIGHT.other}:c d`, `hypernym:${LIGHT.kinds.hypernym}:up`], paper: LIGHT.bg, picked: [],
    },
  }));

  it('setData draws the next web, in place of the last', testMount({
    act: (m: web.WebMount): void => { m.setData({ title: 'next', relations: [{ kind: 'synonym', concepts: ['s'] }] }); },
    expected: {
      classes: 'mg-web', svgs: 1, label: 'next and its related concepts', core: { text: 'next', stroke: DARK.core },
      clusters: [`synonym:${DARK.kinds.synonym}:s`], paper: DARK.bg, picked: [],
    },
  }));

  it('dispose leaves the host as it was', testMount({
    act: (m: web.WebMount): void => { m.dispose(); },
    expected: { classes: '', svgs: 0, label: null, core: { text: null, stroke: null }, clusters: [], paper: '', picked: [] },
  }));

  // edge

  it('a key other than Enter picks nothing', testMount({
    act: (m: web.WebMount, d: Dom): void => { node(d, 'up').dispatchEvent(new d.window.KeyboardEvent('keydown', { key: ' ' })); },
    expected: {
      classes: 'mg-web', svgs: 1, label: 'the core and its related concepts', core: { text: 'the core', stroke: DARK.core },
      clusters: [`cousin:${DARK.other}:c d`, `hypernym:${DARK.kinds.hypernym}:up`], paper: DARK.bg, picked: [],
    },
  }));

  it('a web with no relations is the core alone', testMount({
    web: { title: 'alone', relations: [] },
    expected: {
      classes: 'mg-web', svgs: 1, label: 'alone and its related concepts', core: { text: 'alone', stroke: DARK.core },
      clusters: [], paper: DARK.bg, picked: [],
    },
  }));

  // error

  it('without a document it throws', testThrows({ error: /^TypeError: Cannot read properties of undefined \(reading 'head'\)$/ }));

});
