import type { CatchMinigame, CatchOutcome, CatchTarget } from './catchMinigame';
import {
  evaluateThrow,
  landingTime,
  trajectoryPoint,
  type Vec,
  type Zone,
} from './throwPhysics';

type State = 'idle' | 'aiming' | 'flying' | 'landed';

const BASKET_FONT_PX = 64;
/** CSS px above the canvas bottom where the basket rests. */
const BASKET_REST_BOTTOM_PX = 140;
const PULL_GAIN = 6.0; // device-px/s of launch velocity per device-px of pull
const MAX_PULL_CSS = 200; // max stretch (CSS px) → caps power
const MIN_PULL_CSS = 24; // dead zone (CSS px) below which release cancels

const GOLD = '#9A93B0';
const GREEN = '#7E9E72';

export class ThrowMinigame implements CatchMinigame {
  private ctx: CanvasRenderingContext2D;
  private zone: Zone | null = null;
  private state: State = 'idle';
  private pullPos: Vec | null = null;
  private launchV: Vec | null = null;
  private launchStart = 0;
  private tLand: number | null = null;
  private resolved = false;
  private lastLanding: Vec | null = null;
  private running = false;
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

  private restPos(): Vec {
    return { x: this.canvas.width / 2, y: this.canvas.height - BASKET_REST_BOTTOM_PX * this.dpr };
  }

  /** Arm a throw at the given catch target (canvas px). Re-callable to re-arm the same zone. */
  start(target: CatchTarget) {
    const w = Math.round(this.canvas.clientWidth * this.dpr);
    const h = Math.round(this.canvas.clientHeight * this.dpr);
    if (this.canvas.width !== w || this.canvas.height !== h) {
      this.canvas.width = w;
      this.canvas.height = h;
    }
    this.zone = target.zone;
    this.state = 'idle';
    this.pullPos = null;
    this.lastLanding = null;
    // listeners live only while this game is the active one (the snare shares the canvas)
    this.canvas.addEventListener('pointerdown', this.onDown);
    this.canvas.addEventListener('pointermove', this.onMove);
    this.canvas.addEventListener('pointerup', this.onUp);
    this.canvas.addEventListener('pointercancel', this.onCancel);
    if (!this.running) {
      this.running = true;
      this.raf = requestAnimationFrame(this.loop);
    }
  }

  /** Abort the current aim/flight and return to idle without scoring. Keeps the same zone. */
  reArm() {
    if (this.state === 'idle' || !this.zone) return;
    this.state = 'idle';
    this.pullPos = null;
    this.launchV = null;
    this.tLand = null;
    this.resolved = false;
    this.lastLanding = null;
  }

  stop() {
    this.running = false;
    cancelAnimationFrame(this.raf);
    this.canvas.removeEventListener('pointerdown', this.onDown);
    this.canvas.removeEventListener('pointermove', this.onMove);
    this.canvas.removeEventListener('pointerup', this.onUp);
    this.canvas.removeEventListener('pointercancel', this.onCancel);
    this.state = 'idle';
    this.zone = null;
    this.pullPos = null;
    this.ctx.clearRect(0, 0, this.canvas.width, this.canvas.height);
  }

  private toCanvas(e: PointerEvent): Vec {
    const r = this.canvas.getBoundingClientRect();
    return {
      x: ((e.clientX - r.left) / r.width) * this.canvas.width,
      y: ((e.clientY - r.top) / r.height) * this.canvas.height,
    };
  }

  private onDown = (e: PointerEvent) => {
    if (this.state !== 'idle') return;
    this.canvas.setPointerCapture(e.pointerId);
    this.state = 'aiming';
    this.pullPos = this.toCanvas(e);
  };

  private onMove = (e: PointerEvent) => {
    if (this.state !== 'aiming') return;
    this.pullPos = this.toCanvas(e);
  };

  private onCancel = () => {
    if (this.state === 'aiming') {
      this.state = 'idle';
      this.pullPos = null;
    }
  };

  private onUp = (e: PointerEvent) => {
    if (this.state !== 'aiming') return;
    this.pullPos = this.toCanvas(e);
    const { v, lenCss } = this.clampedPull(this.pullPos);
    if (lenCss < MIN_PULL_CSS) {
      this.state = 'idle';
      this.pullPos = null;
      return;
    }
    this.launchV = v;
    this.launchStart = performance.now();
    this.tLand = landingTime(this.restPos(), v, this.zone!.cy);
    this.resolved = false;
    this.state = 'flying';
  };

  /** Clamp the pull to MAX_PULL and derive the (opposite-direction) launch velocity. */
  private clampedPull(pullPos: Vec): { pos: Vec; v: Vec; lenCss: number } {
    const rest = this.restPos();
    let dx = pullPos.x - rest.x;
    let dy = pullPos.y - rest.y;
    const len = Math.hypot(dx, dy);
    const maxLen = MAX_PULL_CSS * this.dpr;
    if (len > maxLen && len > 0) {
      const s = maxLen / len;
      dx *= s;
      dy *= s;
    }
    return {
      pos: { x: rest.x + dx, y: rest.y + dy },
      v: { x: -dx * PULL_GAIN, y: -dy * PULL_GAIN },
      lenCss: Math.min(len, maxLen) / this.dpr,
    };
  }

  private loop = (time: number) => {
    if (!this.running) return;
    const { ctx } = this;
    ctx.clearRect(0, 0, this.canvas.width, this.canvas.height);
    if (this.zone) {
      this.drawTargetRing(this.zone, time);
      const rest = this.restPos();
      if (this.state === 'idle') {
        this.drawBasket(rest);
      } else if (this.state === 'aiming' && this.pullPos) {
        const { pos, v } = this.clampedPull(this.pullPos);
        this.drawBand(rest, pos);
        this.drawArc(rest, v);
        this.drawReticle(rest, v);
        this.drawBasket(pos);
      } else if (this.state === 'flying' && this.launchV) {
        const t = (time - this.launchStart) / 1000;
        if (!this.resolved && this.tLand !== null && t >= this.tLand) {
          const landing = trajectoryPoint(rest, this.launchV, this.tLand);
          if (evaluateThrow(landing, this.zone).hit) {
            this.drawBasket(landing);
            this.finish(landing); // caught: stop at the zone
          } else {
            this.resolved = true; // missed: let the basket keep falling
          }
        }
        if (this.state === 'flying') {
          const pos = trajectoryPoint(rest, this.launchV, t);
          if (pos.y > this.canvas.height + 200 * this.dpr) {
            this.finish(pos); // off-screen → miss resolved
          } else {
            this.drawBasket(pos);
          }
        }
      } else if (this.state === 'landed' && this.lastLanding) {
        this.drawBasket(this.lastLanding);
      }
    }
    if (this.running) this.raf = requestAnimationFrame(this.loop);
  };

  private finish(landing: Vec) {
    this.state = 'landed';
    this.lastLanding = landing;
    const { hit, accuracyRatio } = evaluateThrow(landing, this.zone!);
    this.onResult({ hit, accuracyRatio, landing, kind: 'throw' });
  }

  private drawBasket(pos: Vec) {
    const { ctx } = this;
    ctx.font = `${BASKET_FONT_PX * this.dpr}px serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('🧺', pos.x, pos.y);
  }

  private drawTargetRing(zone: Zone, time: number) {
    const { ctx } = this;
    const dpr = this.dpr;
    const pulse = (Math.sin(time / 350) + 1) / 2; // 0..1
    ctx.save();

    // expanding ripple
    ctx.beginPath();
    ctx.arc(zone.cx, zone.cy, zone.r * (1 + 0.28 * pulse), 0, Math.PI * 2);
    ctx.strokeStyle = `rgba(154, 147, 176, ${0.45 * (1 - pulse)})`;
    ctx.lineWidth = 2 * dpr;
    ctx.stroke();

    // solid catch boundary (the true hit radius)
    ctx.beginPath();
    ctx.arc(zone.cx, zone.cy, zone.r, 0, Math.PI * 2);
    ctx.strokeStyle = GOLD;
    ctx.lineWidth = 3 * dpr;
    ctx.shadowColor = 'rgba(154, 147, 176, 0.6)';
    ctx.shadowBlur = (8 + 6 * pulse) * dpr;
    ctx.stroke();
    ctx.shadowBlur = 0;

    // bullseye inner ring + center dot
    ctx.beginPath();
    ctx.arc(zone.cx, zone.cy, zone.r * 0.35, 0, Math.PI * 2);
    ctx.strokeStyle = 'rgba(217, 214, 225, 0.55)';
    ctx.lineWidth = 1.5 * dpr;
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(zone.cx, zone.cy, 2.5 * dpr, 0, Math.PI * 2);
    ctx.fillStyle = GOLD;
    ctx.fill();
    ctx.restore();
  }

  private drawBand(rest: Vec, pos: Vec) {
    const { ctx } = this;
    ctx.save();
    ctx.beginPath();
    ctx.moveTo(rest.x, rest.y);
    ctx.lineTo(pos.x, pos.y);
    ctx.strokeStyle = 'rgba(217, 214, 225, 0.6)';
    ctx.lineWidth = 2 * this.dpr;
    ctx.stroke();
    ctx.restore();
  }

  private drawArc(rest: Vec, v: Vec) {
    const { ctx } = this;
    const dpr = this.dpr;
    ctx.save();
    ctx.fillStyle = 'rgba(217, 214, 225, 0.8)';
    for (let i = 1; i <= 60; i++) {
      const t = i * 0.035;
      const p = trajectoryPoint(rest, v, t);
      if (p.y > this.canvas.height || p.x < 0 || p.x > this.canvas.width) break;
      if (i % 2 === 0) {
        ctx.beginPath();
        ctx.arc(p.x, p.y, 2 * dpr, 0, Math.PI * 2);
        ctx.fill();
      }
    }
    ctx.restore();
  }

  private drawReticle(rest: Vec, v: Vec) {
    if (!this.zone) return;
    const tl = landingTime(rest, v, this.zone.cy);
    if (tl === null) return;
    const landing = trajectoryPoint(rest, v, tl);
    const { hit } = evaluateThrow(landing, this.zone);
    const color = hit ? GREEN : GOLD;
    const dpr = this.dpr;
    const { ctx } = this;
    ctx.save();
    ctx.strokeStyle = color;
    ctx.lineWidth = 2.5 * dpr;
    ctx.beginPath();
    ctx.arc(landing.x, landing.y, 11 * dpr, 0, Math.PI * 2);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(landing.x - 15 * dpr, landing.y);
    ctx.lineTo(landing.x + 15 * dpr, landing.y);
    ctx.moveTo(landing.x, landing.y - 15 * dpr);
    ctx.lineTo(landing.x, landing.y + 15 * dpr);
    ctx.stroke();
    ctx.restore();
  }
}
