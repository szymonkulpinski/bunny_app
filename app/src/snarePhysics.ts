import type { Box, Vec } from './throwPhysics';

/**
 * Snare Tighten tuning. Radii are expressed as fractions of `base`
 * (half the box diagonal) so the loop scales with the detected bunny.
 * Values mirror the validated brainstorm mockup feel.
 */
export const SNARE = {
  DURATION_MS: 8000, // matches game.ts SPEED_WINDOW_MS so the shared top meter drains in step
  START_FRAC: 1.05, // initial loop radius encircles the box
  TARGET_FRAC: 0.45, // cinched-tight goal radius
  TAP_SHRINK_FRAC: 0.07, // radius removed per tap
  STRUGGLE_GROW_PER_SEC: 0.12, // radius the bunny loosens per second of struggle
};

export interface SnareGeometry {
  center: Vec;
  startR: number;
  targetR: number;
  base: number;
}

/** Loop geometry sized to the detection box. */
export function snareGeometry(box: Box): SnareGeometry {
  const base = Math.hypot(box.w, box.h) / 2;
  return {
    center: { x: box.x + box.w / 2, y: box.y + box.h / 2 },
    startR: base * SNARE.START_FRAC,
    targetR: base * SNARE.TARGET_FRAC,
    base,
  };
}

/** A tap cinches the loop tighter, clamped at the target radius. */
export function applyTap(r: number, geo: SnareGeometry): number {
  return Math.max(geo.targetR, r - geo.base * SNARE.TAP_SHRINK_FRAC);
}

/** Between taps the bunny struggles and the loop loosens. */
export function applyStruggle(r: number, dtSec: number, geo: SnareGeometry): number {
  return r + geo.base * SNARE.STRUGGLE_GROW_PER_SEC * dtSec;
}

/**
 * Accuracy in [0,1]: a fast cinch uses little of the allotted time → low ratio
 * → bullseye, reusing the throw's ≤0.35 / ≤0.75 scoring thresholds.
 */
export function snareAccuracy(elapsedMs: number): number {
  return Math.max(0, Math.min(1, elapsedMs / SNARE.DURATION_MS));
}

/** Whole seconds left before the snare deadline (ceil, clamped ≥0). */
export function snareSecondsLeft(elapsedMs: number): number {
  return Math.max(0, Math.ceil((SNARE.DURATION_MS - elapsedMs) / 1000));
}

/**
 * Deadline label for the snare meter: a hard countdown to escape, unlike the
 * throw's optional bonus. Reads "Escaping in Ns" then "Gone!" when time's up.
 */
export function snareCountdownLabel(elapsedMs: number): string {
  if (SNARE.DURATION_MS - elapsedMs <= 0) return 'Gone!';
  return `Escaping in ${snareSecondsLeft(elapsedMs)}s`;
}
