// Prevents phone-browser zoom from breaking the hunt and recovers from any stray
// zoom without restarting the game. Modern iOS Safari ignores `user-scalable=no`
// / `maximum-scale`, so the viewport meta alone does nothing here — we block the
// gestures in JS (with passive:false so preventDefault actually applies) and, as
// a fallback, snap an accidental zoom back to scale 1 by briefly rewriting the
// viewport meta (never reloading, so in-memory Game state survives).

type Teardown = () => void;

interface ScaledTouchEvent extends Event {
  touches?: { length: number };
  scale?: number; // iOS-proprietary pinch scale (1 == no zoom)
}

export function installZoomGuard(doc: Document = document, win: Window = window): Teardown {
  const teardowns: Teardown[] = [];

  const add = (
    target: EventTarget,
    type: string,
    handler: EventListener,
    options?: AddEventListenerOptions,
  ) => {
    target.addEventListener(type, handler, options);
    teardowns.push(() => target.removeEventListener(type, handler, options));
  };

  // --- Pinch / gesture prevention -------------------------------------------
  const preventGesture: EventListener = (e) => e.preventDefault();
  for (const type of ['gesturestart', 'gesturechange', 'gestureend']) {
    add(doc, type, preventGesture, { passive: false });
  }

  // Multi-touch is never a legitimate game input (gameplay uses single-finger
  // pointer events), so blocking it stops pinch-zoom without harming taps.
  const onTouchStart: EventListener = (e) => {
    const te = e as ScaledTouchEvent;
    if (te.touches && te.touches.length > 1) e.preventDefault();
  };
  add(doc, 'touchstart', onTouchStart, { passive: false });

  const onTouchMove: EventListener = (e) => {
    const te = e as ScaledTouchEvent;
    const multiTouch = !!te.touches && te.touches.length > 1;
    const scaled = te.scale != null && te.scale !== 1;
    if (multiTouch || scaled) e.preventDefault();
  };
  add(doc, 'touchmove', onTouchMove, { passive: false });

  // The mere presence of a dblclick listener opts out of WebKit's double-tap
  // zoom/scroll behavior — no body needed. (Buttons also get CSS
  // `touch-action: manipulation`, which kills double-tap zoom without the
  // tap-rate penalty of a 300ms touchend guard.)
  add(doc, 'dblclick', () => {});

  // --- Recovery: snap a stray zoom back to scale 1 --------------------------
  const vv = win.visualViewport;
  if (vv) {
    let resetting = false;
    const onResize: EventListener = () => {
      if (resetting || vv.scale <= 1) return;
      const meta = doc.querySelector('meta[name=viewport]') as HTMLMetaElement | null;
      if (!meta) return;
      resetting = true;
      const original = meta.content;
      // Hard scale-lock nudges Safari to re-snap to 1...
      meta.content =
        'width=device-width, initial-scale=1, minimum-scale=1, maximum-scale=1, user-scalable=no, viewport-fit=cover';
      // ...then restore the real viewport so legitimate layout isn't left pinned.
      win.requestAnimationFrame(() => {
        meta.content = original;
        resetting = false;
      });
    };
    add(vv, 'resize', onResize);
  }

  return () => {
    for (const t of teardowns) t();
    teardowns.length = 0;
  };
}
