const LIGHT_GOLD = '#D9D6E1';

function bunnySilhouette(x: number, y: number, scale: number, color: string, solid: boolean): string {
  const fill = solid ? color : 'none';
  const stroke = solid ? `stroke="none"` : `stroke="${color}" stroke-width="1.4"`;
  const opacity = solid ? 1 : 0.35;
  return `<g transform="translate(${x} ${y}) scale(${scale})" data-solid="${solid}">
    <g fill="${fill}" ${stroke} opacity="${opacity}">
      <ellipse cx="-2.6" cy="-8.5" rx="1.9" ry="5.2" transform="rotate(-14 -2.6 -8.5)"/>
      <ellipse cx="2.6" cy="-8.5" rx="1.9" ry="5.2" transform="rotate(14 2.6 -8.5)"/>
      <circle cx="0" cy="-1" r="4.5"/>
    </g>
  </g>`;
}

/** Basket that fills with mini bunny silhouettes (caught = solid, rest = outline). */
export function basketIconSvg(
  caught: number,
  total: number,
  size: number,
  color = LIGHT_GOLD,
  bodyFill = 'rgba(69, 69, 76,0.55)',
  OVERLAP = 0,
): string {
  // Scale bunnies by count and pack them with slight overlap, centered along the
  // rim, so the basket looks full at 3 or 12; caught (solid) drawn over outlines.
  // OVERLAP controls how much adjacent bunnies overlap (0 = touching).
  const BASE_W = 9;
  const MIN_S = 0.85;
  const MAX_S = 1.9;
  const AVAIL_W = 68; // rim interior, x:16..84
  const wv0 = AVAIL_W / ((total - 1) * (1 - OVERLAP) + 1);
  const scale = Math.max(MIN_S, Math.min(MAX_S, wv0 / BASE_W));
  const wv = scale * BASE_W;
  const step = wv * (1 - OVERLAP);
  const span = step * (total - 1) + wv;
  const startX = 50 - span / 2 + wv / 2;
  const xs = Array.from({ length: total }, (_, i) => startX + step * i);
  const yOf = (i: number) => 41 - (i % 2) * 2.5;
  const draw = (i: number, solid: boolean) => bunnySilhouette(xs[i], yOf(i), scale, color, solid);
  const idx = xs.map((_, i) => i);
  const bunnies = [
    ...idx.filter((i) => i >= caught).map((i) => draw(i, false)),
    ...idx.filter((i) => i < caught).map((i) => draw(i, true)),
  ].join('');
  return `<svg width="${size}" height="${size * 0.84}" viewBox="0 0 100 84" style="display:block;overflow:visible">
    <path d="M24 42 C24 14, 76 14, 76 42" fill="none" stroke="${color}" stroke-width="4" stroke-linecap="round" opacity="0.9"/>
    ${bunnies}
    <path d="M14 46 L86 46 L78 78 Q50 83 22 78 Z" fill="${bodyFill}" stroke="${color}" stroke-width="3" stroke-linejoin="round"/>
    <path d="M18 57 L82 57" stroke="${color}" stroke-width="1.6" opacity="0.55"/>
    <path d="M20.5 68 L79.5 68" stroke="${color}" stroke-width="1.6" opacity="0.55"/>
    <path d="M36 47 L34 79.5" stroke="${color}" stroke-width="1.4" opacity="0.4"/>
    <path d="M50 47 L50 81" stroke="${color}" stroke-width="1.4" opacity="0.4"/>
    <path d="M64 47 L66 79.5" stroke="${color}" stroke-width="1.4" opacity="0.4"/>
    <rect x="11" y="40" width="78" height="9" rx="4.5" fill="${color}"/>
  </svg>`;
}

/** Small bunny pip for the 3-throw counter (spent = dim outline). */
export function bunnyPipSvg(spent: boolean): string {
  return `<svg width="22" height="26" viewBox="-8 -16 16 22" style="display:block">${bunnySilhouette(0, 0, 1, LIGHT_GOLD, !spent)}</svg>`;
}

export interface HudState {
  caught: number;
  total: number;
  score: number;
  timeLeftMs: number | null;
  warm: boolean;
}

export function formatTime(ms: number): string {
  const s = Math.ceil(ms / 1000);
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}

export class Hud {
  private root = document.getElementById('hud')!;
  private basketIcon = document.getElementById('basket-icon')!;
  private basketCount = document.getElementById('basket-count')!;
  private timeChip = document.getElementById('time-chip')!;
  private timeValue = document.getElementById('time-value')!;
  private scoreValue = document.getElementById('score-value')!;
  private warmPill = document.getElementById('warm-pill')!;
  private warmDefault = this.warmPill.textContent ?? '';
  private lastBasket = '';
  private flashTimer: ReturnType<typeof setTimeout> | null = null;

  show() {
    this.root.classList.remove('hidden');
  }

  hide() {
    this.root.classList.add('hidden');
  }

  update(s: HudState) {
    const basketKey = `${s.caught}/${s.total}`;
    if (basketKey !== this.lastBasket) {
      this.lastBasket = basketKey;
      this.basketIcon.innerHTML = basketIconSvg(s.caught, s.total, 34);
      this.basketCount.textContent = basketKey;
    }
    this.scoreValue.textContent = String(s.score);
    if (s.timeLeftMs === null) {
      this.timeChip.classList.add('hidden');
    } else {
      this.timeChip.classList.remove('hidden');
      this.timeValue.textContent = formatTime(s.timeLeftMs);
    }
    if (this.flashTimer === null) {
      this.warmPill.classList.toggle('hidden', !s.warm);
      this.warmPill.textContent = this.warmDefault;
    }
  }

  /** Temporarily replace the warm pill with a message (e.g. "It escaped!"). */
  flash(message: string, ms = 2_500) {
    if (this.flashTimer !== null) clearTimeout(this.flashTimer);
    this.warmPill.textContent = message;
    this.warmPill.classList.remove('hidden');
    this.flashTimer = setTimeout(() => {
      this.flashTimer = null;
      this.warmPill.classList.add('hidden');
      this.warmPill.textContent = this.warmDefault;
    }, ms);
  }
}
