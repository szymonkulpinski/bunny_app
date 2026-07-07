import type { CatchMinigame, CatchOutcome, CatchTarget } from './catchMinigame';
import {
  SNARE,
  applyStruggle,
  applyTap,
  snareAccuracy,
  snareGeometry,
  type SnareGeometry,
} from './snarePhysics';

const GOLD = '#9A93B0';
const GREEN = '#7E9E72';

/**
 * Tap-mash catch mini-game: a loop cinches tighter on each tap while the bunny
 * struggles to loosen it. Cinch to the target radius before the timer expires.
 * Single attempt — a timeout means the bunny escapes.
 */
export class SnareMinigame implements CatchMinigame {
  private ctx: CanvasRenderingContext2D;
  private geo: SnareGeometry | null = null;
  private r = 0;
  private startTime = 0;
  private lastFrame = 0;
  private running = false;
  private done = false;
  private raf = 0;

  constructor(
    private canvas: HTMLCanvasElement,
    private onResult: (o: CatchOutcome) => void,
  ) {
    this.ctx = canvas.getContext('2d')!;
  }

  private get dpr() {
    return Math.min(window.devicePixelRatio || 1, 2);
  }

  start(target: CatchTarget) {
    const w = Math.round(this.canvas.clientWidth * this.dpr);
    const h = Math.round(this.canvas.clientHeight * this.dpr);
    if (this.canvas.width !== w || this.canvas.height !== h) {
      this.canvas.width = w;
      this.canvas.height = h;
    }
    this.geo = snareGeometry(target.box);
    this.r = this.geo.startR;
    this.startTime = performance.now();
    this.lastFrame = this.startTime;
    this.done = false;
    // Native touchstart is the reliable rapid-tap signal on iOS — pointerdown is
    // synthesized from it through a layer that throttles/drops fast successive taps
    // (badly so on newer iOS, e.g. iPhone 16 Pro: ~1.7 taps/s vs ~5 on an iPhone 15).
    // preventDefault kills the synthetic click/gesture recognition so every tap counts.
    this.canvas.addEventListener('touchstart', this.onTouchStart, { passive: false });
    this.canvas.addEventListener('pointerdown', this.onPointerDown); // desktop (mouse) fallback
    if (!this.running) {
      this.running = true;
      this.raf = requestAnimationFrame(this.loop);
    }
  }

  stop() {
    this.running = false;
    cancelAnimationFrame(this.raf);
    this.canvas.removeEventListener('touchstart', this.onTouchStart);
    this.canvas.removeEventListener('pointerdown', this.onPointerDown);
    this.geo = null;
    this.ctx.clearRect(0, 0, this.canvas.width, this.canvas.height);
  }

  // Native touch path (iOS) — preventDefault so iOS doesn't fold rapid taps into
  // click/double-tap gestures (which is what was dropping them on the 16 Pro).
  private onTouchStart = (e: TouchEvent) => {
    e.preventDefault();
    this.registerTap();
  };

  // Desktop only — touch devices are handled by touchstart above; preventDefault
  // there suppresses the synthetic mouse/pointer events, so this won't double-count.
  private onPointerDown = (e: PointerEvent) => {
    if (e.pointerType === 'mouse') this.registerTap();
  };

  private registerTap() {
    if (!this.running || this.done || !this.geo) return;
    this.r = applyTap(this.r, this.geo);
    // win the instant the loop is cinched, before struggle can loosen it past the target again
    if (this.r <= this.geo.targetR) {
      this.finish(true, snareAccuracy(performance.now() - this.startTime));
    }
  }

  private loop = (time: number) => {
    if (!this.running || !this.geo) return;
    const dt = Math.min(0.05, (time - this.lastFrame) / 1000);
    this.lastFrame = time;
    const elapsed = time - this.startTime;
    if (!this.done) this.r = applyStruggle(this.r, dt, this.geo);

    this.draw();

    if (!this.done) {
      if (this.r <= this.geo.targetR) this.finish(true, snareAccuracy(elapsed));
      else if (elapsed >= SNARE.DURATION_MS) this.finish(false, 1);
    }
    if (this.running) this.raf = requestAnimationFrame(this.loop);
  };

  private finish(hit: boolean, accuracyRatio: number) {
    this.done = true;
    this.onResult({ hit, accuracyRatio, landing: this.geo!.center, kind: 'snare' });
  }

  private draw() {
    const { ctx, geo } = this;
    if (!geo) return;
    const dpr = this.dpr;
    ctx.clearRect(0, 0, this.canvas.width, this.canvas.height);

    // faint target ring (the cinch goal)
    ctx.save();
    ctx.beginPath();
    ctx.arc(geo.center.x, geo.center.y, geo.targetR, 0, Math.PI * 2);
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.35)';
    ctx.lineWidth = 2 * dpr;
    ctx.setLineDash([4 * dpr, 5 * dpr]);
    ctx.stroke();
    ctx.setLineDash([]);

    // the tightening loop — green exactly when cinched to the target (== caught)
    const tight = this.r <= geo.targetR;
    ctx.beginPath();
    ctx.arc(geo.center.x, geo.center.y, this.r, 0, Math.PI * 2);
    ctx.strokeStyle = tight ? GREEN : GOLD;
    ctx.lineWidth = 6 * dpr;
    ctx.shadowColor = 'rgba(154, 147, 176, 0.6)';
    ctx.shadowBlur = 10 * dpr;
    ctx.stroke();
    ctx.shadowBlur = 0;
    ctx.restore();
    // the remaining-time deadline is shown by the shared top #speed-meter bar
  }
}
