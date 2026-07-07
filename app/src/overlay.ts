import { DEFAULT_TARGET_LABEL } from './targets';
import type { Detection } from './types';

interface Spark {
  x: number;
  y: number;
  vx: number;
  vy: number;
  life: number;
  maxLife: number;
  size: number;
  hue: number;
}

const MAX_SPARKS = 250;

// maps a normalized (0..1) box from the video frame to canvas px,
// matching CSS object-fit: cover (center-crop)
export function mapBoxToCanvas(
  box: Detection['box'],
  videoW: number,
  videoH: number,
  canvasW: number,
  canvasH: number,
): { x: number; y: number; w: number; h: number } {
  const scale = Math.max(canvasW / videoW, canvasH / videoH);
  const dw = videoW * scale;
  const dh = videoH * scale;
  const ox = (canvasW - dw) / 2;
  const oy = (canvasH - dh) / 2;
  const x = ox + box.xmin * dw;
  const y = oy + box.ymin * dh;
  return { x, y, w: (box.xmax - box.xmin) * dw, h: (box.ymax - box.ymin) * dh };
}

export class Overlay {
  private ctx: CanvasRenderingContext2D;
  private detections: Detection[] = [];
  private sparks: Spark[] = [];
  private lastTime = 0;
  private running = false;
  private target = DEFAULT_TARGET_LABEL;

  constructor(
    private canvas: HTMLCanvasElement,
    private video: HTMLVideoElement,
  ) {
    this.ctx = canvas.getContext('2d')!;
  }

  setDetections(detections: Detection[]) {
    this.detections = detections;
  }

  setTarget(label: string) {
    this.target = label;
  }

  start() {
    if (this.running) return;
    this.running = true;
    this.lastTime = performance.now();
    requestAnimationFrame(this.frame);
  }

  private frame = (t: number) => {
    if (!this.running) return;
    const dt = Math.min(0.05, (t - this.lastTime) / 1000);
    this.lastTime = t;
    this.render(t, dt);
    requestAnimationFrame(this.frame);
  };

  private resize() {
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const w = Math.round(this.canvas.clientWidth * dpr);
    const h = Math.round(this.canvas.clientHeight * dpr);
    if (this.canvas.width !== w || this.canvas.height !== h) {
      this.canvas.width = w;
      this.canvas.height = h;
    }
  }

  private render(t: number, dt: number) {
    this.resize();
    const { ctx } = this;
    ctx.clearRect(0, 0, this.canvas.width, this.canvas.height);
    const vw = this.video.videoWidth || 16;
    const vh = this.video.videoHeight || 9;

    for (const d of this.detections) {
      const { x, y, w, h } = mapBoxToCanvas(d.box, vw, vh, this.canvas.width, this.canvas.height);
      if (d.label === this.target) {
        this.drawTarget(x, y, w, h, t);
        this.spawnSparks(x, y, w, h);
      } else {
        this.drawDebugBox(x, y, w, h, d);
      }
    }

    this.updateSparks(dt);
    this.drawSparks();
  }

  private drawDebugBox(x: number, y: number, w: number, h: number, d: Detection) {
    const { ctx } = this;
    ctx.save();
    ctx.strokeStyle = 'rgba(255,255,255,0.6)';
    ctx.lineWidth = 1;
    ctx.strokeRect(x, y, w, h);
    ctx.font = '11px ui-monospace, monospace';
    const text = `${d.label} ${(d.score * 100) | 0}%`;
    const tw = ctx.measureText(text).width;
    ctx.fillStyle = 'rgba(0,0,0,0.6)';
    ctx.fillRect(x, y - 15, tw + 8, 15);
    ctx.fillStyle = '#fff';
    ctx.fillText(text, x + 4, y - 4);
    ctx.restore();
  }

  private drawTarget(x: number, y: number, w: number, h: number, t: number) {
    const { ctx } = this;
    const pulse = 0.6 + 0.4 * Math.sin(t / 200);
    ctx.save();
    ctx.strokeStyle = `rgba(91, 107, 224, ${0.5 + 0.4 * pulse})`;
    ctx.lineWidth = 3;
    ctx.shadowColor = '#5B6BE0';
    ctx.shadowBlur = 18 * pulse;
    const r = Math.min(16, w / 4, h / 4);
    ctx.beginPath();
    ctx.roundRect(x, y, w, h, r);
    ctx.stroke();
    ctx.restore();
  }

  private spawnSparks(x: number, y: number, w: number, h: number) {
    const count = Math.min(4, MAX_SPARKS - this.sparks.length);
    for (let i = 0; i < count; i++) {
      // random point on box perimeter
      const edge = Math.random() * 2 * (w + h);
      let sx: number, sy: number;
      if (edge < w) [sx, sy] = [x + edge, y];
      else if (edge < w + h) [sx, sy] = [x + w, y + (edge - w)];
      else if (edge < 2 * w + h) [sx, sy] = [x + (edge - w - h), y + h];
      else [sx, sy] = [x, y + (edge - 2 * w - h)];

      const maxLife = 0.5 + Math.random() * 0.6;
      this.sparks.push({
        x: sx,
        y: sy,
        vx: (Math.random() - 0.5) * 60,
        vy: -40 - Math.random() * 80,
        life: maxLife,
        maxLife,
        size: 1.5 + Math.random() * 2.5,
        hue: 310 + Math.random() * 30,
      });
    }
  }

  private updateSparks(dt: number) {
    for (const s of this.sparks) {
      s.x += s.vx * dt;
      s.y += s.vy * dt;
      s.vy += 30 * dt;
      s.life -= dt;
    }
    this.sparks = this.sparks.filter((s) => s.life > 0);
  }

  private drawSparks() {
    const { ctx } = this;
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    for (const s of this.sparks) {
      const a = s.life / s.maxLife;
      ctx.fillStyle = `hsla(${s.hue}, 100%, 75%, ${a})`;
      ctx.shadowColor = `hsla(${s.hue}, 100%, 65%, ${a})`;
      ctx.shadowBlur = 8;
      ctx.beginPath();
      ctx.arc(s.x, s.y, s.size * a, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }
}
