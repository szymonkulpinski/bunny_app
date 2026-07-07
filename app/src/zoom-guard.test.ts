import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { installZoomGuard } from './zoom-guard';

// jsdom has no real TouchEvent/scale, so we forge minimal events carrying the
// properties the guard reads: `touches` (length) and the iOS-proprietary `scale`.
function touchEvent(type: string, opts: { touches?: number; scale?: number } = {}) {
  const ev = new Event(type, { cancelable: true, bubbles: true });
  Object.defineProperty(ev, 'touches', { value: new Array(opts.touches ?? 1).fill({}) });
  (ev as unknown as { scale: number }).scale = opts.scale ?? 1;
  return ev;
}

function gestureEvent(type: string) {
  return new Event(type, { cancelable: true, bubbles: true });
}

// A controllable stand-in for window.visualViewport.
function makeVisualViewport(scale: number) {
  const listeners: Record<string, () => void> = {};
  return {
    scale,
    addEventListener: (t: string, cb: () => void) => {
      listeners[t] = cb;
    },
    removeEventListener: (t: string) => {
      delete listeners[t];
    },
    fire: (t: string) => listeners[t]?.(),
  };
}

describe('installZoomGuard — pinch / gesture prevention', () => {
  let teardown: () => void;

  afterEach(() => teardown?.());

  it('blocks a pinch reported via touchmove scale != 1', () => {
    teardown = installZoomGuard(document, window);
    const ev = touchEvent('touchmove', { touches: 2, scale: 2 });
    document.dispatchEvent(ev);
    expect(ev.defaultPrevented).toBe(true);
  });

  it('blocks gesturestart / gesturechange / gestureend', () => {
    teardown = installZoomGuard(document, window);
    for (const type of ['gesturestart', 'gesturechange', 'gestureend']) {
      const ev = gestureEvent(type);
      document.dispatchEvent(ev);
      expect(ev.defaultPrevented, type).toBe(true);
    }
  });

  it('blocks a multi-touch touchstart (pinch start)', () => {
    teardown = installZoomGuard(document, window);
    const ev = touchEvent('touchstart', { touches: 2 });
    document.dispatchEvent(ev);
    expect(ev.defaultPrevented).toBe(true);
  });

  it('does NOT block a single-finger touchstart (normal tap survives)', () => {
    teardown = installZoomGuard(document, window);
    const ev = touchEvent('touchstart', { touches: 1 });
    document.dispatchEvent(ev);
    expect(ev.defaultPrevented).toBe(false);
  });

  it('does NOT block a single-finger touchmove at scale 1 (rapid tap/drag survives)', () => {
    teardown = installZoomGuard(document, window);
    const ev = touchEvent('touchmove', { touches: 1, scale: 1 });
    document.dispatchEvent(ev);
    expect(ev.defaultPrevented).toBe(false);
  });

  it('registers a dblclick listener (WebKit double-tap suppression hack)', () => {
    const spy = vi.spyOn(document, 'addEventListener');
    teardown = installZoomGuard(document, window);
    expect(spy.mock.calls.some(([type]) => type === 'dblclick')).toBe(true);
    spy.mockRestore();
  });
});

describe('installZoomGuard — zoom recovery via visualViewport', () => {
  let teardown: () => void;

  beforeEach(() => {
    document.head.innerHTML =
      '<meta name="viewport" content="width=device-width, initial-scale=1.0, maximum-scale=1.0, user-scalable=no, viewport-fit=cover" />';
  });
  afterEach(() => {
    teardown?.();
    document.head.innerHTML = '';
  });

  it('snaps a stray zoom back to scale 1 by rewriting then restoring the viewport meta — without reloading', () => {
    const meta = document.querySelector('meta[name=viewport]') as HTMLMetaElement;
    const original = meta.content;

    let rafCb: (() => void) | null = null;
    const reload = vi.fn();
    const vv = makeVisualViewport(2);
    const win = {
      visualViewport: vv,
      requestAnimationFrame: (cb: () => void) => {
        rafCb = cb;
        return 1;
      },
      location: { reload },
    } as unknown as Window;

    teardown = installZoomGuard(document, win);

    // Simulate the browser zooming in (scale 2), then firing visualViewport resize.
    vv.fire('resize');

    // Mid-reset: meta forced to a hard scale-lock to nudge Safari back to 1.
    expect(meta.content).toContain('maximum-scale=1');
    expect(meta.content).toContain('minimum-scale=1');

    // Flush the scheduled restore.
    expect(rafCb).toBeTypeOf('function');
    rafCb!();

    expect(meta.content).toBe(original);
    expect(reload).not.toHaveBeenCalled();
  });

  it('ignores resize events when not zoomed (scale 1)', () => {
    const meta = document.querySelector('meta[name=viewport]') as HTMLMetaElement;
    const original = meta.content;
    const vv = makeVisualViewport(1);
    const win = {
      visualViewport: vv,
      requestAnimationFrame: (cb: () => void) => cb(),
    } as unknown as Window;

    teardown = installZoomGuard(document, win);
    vv.fire('resize');

    expect(meta.content).toBe(original);
  });

  it('does not throw when visualViewport is unavailable', () => {
    const win = { requestAnimationFrame: (cb: () => void) => cb() } as unknown as Window;
    expect(() => {
      teardown = installZoomGuard(document, win);
    }).not.toThrow();
  });
});

describe('installZoomGuard — teardown', () => {
  it('removes listeners so events are no longer prevented', () => {
    const teardown = installZoomGuard(document, window);
    teardown();
    const ev = gestureEvent('gesturestart');
    document.dispatchEvent(ev);
    expect(ev.defaultPrevented).toBe(false);
  });
});
