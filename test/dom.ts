import assert from 'node:assert/strict';
import { JSDOM } from 'jsdom';

/** a 2d context that records nothing and measures 8px a character: jsdom draws no canvas */
function fakeContext(): CanvasRenderingContext2D {
  const noop = (): void => {};
  return new Proxy({} as CanvasRenderingContext2D, {
    get: (_: CanvasRenderingContext2D, key: string): unknown =>
        key === 'measureText'
      ? (text: string): { width: number } => ({ width: text.length * 8 })
      : key === 'createLinearGradient'
      ? (): { addColorStop: () => void } => ({ addColorStop: noop })
      : noop,
    set: (): boolean => true,
  });
}

export interface Dom {
  window: Window & typeof globalThis;
  host: HTMLElement;
  frames: FrameRequestCallback[];
  contexts: number;
}

/** `context`: how many canvases get a 2d context before the rest get none */
export function dom(
  width: number = 800,
  height: number = 600,
  context: boolean | number = true,
): Dom {
  const { window } = new JSDOM(
    '<!doctype html><html><body><div id="host"></div></body></html>',
    { pretendToBeVisual: true },
  );
  const frames: FrameRequestCallback[] = [];
  const d: Dom = {
    window: window as unknown as Window & typeof globalThis,
    host: window.document.getElementById('host') as HTMLElement,
    frames, contexts: 0,
  };
  const getContext = (): CanvasRenderingContext2D | null => {
    d.contexts++;
    return (context === true || (typeof context === 'number' && d.contexts <= context))
         ? fakeContext()
         : null;
  };
  window.HTMLCanvasElement.prototype.getContext =
    getContext as typeof window.HTMLCanvasElement.prototype.getContext;
  window.requestAnimationFrame = (cb: FrameRequestCallback): number => {
    frames.push(cb);
    return frames.length;
  };
  window.cancelAnimationFrame = (): void => {};
  d.host.getBoundingClientRect = (): DOMRect => ({
    x: 0,
    y: 0,
    left: 0,
    top: 0,
    width,
    height,
    right: width,
    bottom: height,
    toJSON: (): string => '',
  });
  // (every Path2D method is a no-op)
  class FakePath {
    constructor() { return new Proxy(this, { get: (): (() => void) => (): void => {} }); }
  }
  Object.assign(globalThis, {
    window,
    document: window.document,
    HTMLElement: window.HTMLElement,
    Path2D: FakePath,
    requestAnimationFrame: window.requestAnimationFrame,
    cancelAnimationFrame: window.cancelAnimationFrame,
    ResizeObserver: undefined,
  });
  return d;
}

/** one frame drawn */
export function frame(d: Dom): void {
  const cb: FrameRequestCallback | undefined = d.frames.pop();
  assert.ok(cb, 'a frame was requested');
  cb(performance.now() + 5000);
}

/** the globals a dom set, dropped */
export function undom(): void {
  Object.assign(globalThis, { window: undefined, document: undefined });
}
