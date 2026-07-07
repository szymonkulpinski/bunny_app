export interface Vec {
  x: number;
  y: number;
}

export interface Box {
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface Zone {
  cx: number;
  cy: number;
  r: number;
}

/** px/s², +y is downward (canvas space) */
export const GRAVITY = 1800;

/** Catch-zone sizing (all device px). Larger box → smaller fraction; radius clamped. */
export const ZONE = {
  SMALL_D: 120, // box shorter-side treated as "small"
  LARGE_D: 560, // …as "large"
  FRAC_SMALL: 0.5, // fraction of the shorter side used as zone DIAMETER when small
  FRAC_LARGE: 0.12, // …when large
  R_MIN: 20,
  R_MAX: 70,
};

export function trajectoryPoint(start: Vec, v: Vec, t: number): Vec {
  return {
    x: start.x + v.x * t,
    y: start.y + v.y * t + 0.5 * GRAVITY * t * t,
  };
}

/**
 * Time at which the basket, falling back down, crosses the target's vertical
 * level. Null when the throw never gets that high.
 */
export function landingTime(start: Vec, v: Vec, targetY: number): number | null {
  // solve 0.5*g*t^2 + vy*t + (y0 - targetY) = 0, take the later (descending) root
  const a = 0.5 * GRAVITY;
  const b = v.y;
  const c = start.y - targetY;
  const disc = b * b - 4 * a * c;
  if (disc < 0) return null;
  const t = (-b + Math.sqrt(disc)) / (2 * a);
  return t > 0 ? t : null;
}

/** Inverse scaling: big box → small %, small box → big %, absolute radius clamped. */
export function zoneRadius(box: Box): number {
  const d = Math.min(box.w, box.h);
  const t = Math.max(0, Math.min(1, (d - ZONE.SMALL_D) / (ZONE.LARGE_D - ZONE.SMALL_D)));
  const frac = ZONE.FRAC_SMALL + t * (ZONE.FRAC_LARGE - ZONE.FRAC_SMALL);
  return Math.max(ZONE.R_MIN, Math.min(ZONE.R_MAX, (frac * d) / 2));
}

/** Build a zone placed at a random point inside the box (circle stays fully inside). */
export function makeCatchZone(box: Box, rand: () => number = Math.random): Zone {
  const r = zoneRadius(box);
  const padX = Math.max(0, box.w / 2 - r);
  const padY = Math.max(0, box.h / 2 - r);
  return {
    cx: box.x + box.w / 2 + (rand() * 2 - 1) * padX,
    cy: box.y + box.h / 2 + (rand() * 2 - 1) * padY,
    r,
  };
}

export function evaluateThrow(landing: Vec, zone: Zone): { hit: boolean; accuracyRatio: number } {
  const dist = Math.hypot(landing.x - zone.cx, landing.y - zone.cy);
  return { hit: dist <= zone.r, accuracyRatio: zone.r > 0 ? dist / zone.r : 1 };
}
