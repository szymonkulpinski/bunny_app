import { describe, expect, it } from 'vitest';
import {
  SNARE,
  applyStruggle,
  applyTap,
  snareAccuracy,
  snareCountdownLabel,
  snareGeometry,
  snareSecondsLeft,
} from './snarePhysics';

describe('snareGeometry', () => {
  const box = { x: 100, y: 200, w: 120, h: 160 }; // diagonal 200 → base 100
  const geo = snareGeometry(box);

  it('centers the loop on the box', () => {
    expect(geo.center).toEqual({ x: 160, y: 280 });
  });

  it('sizes radii from half the box diagonal', () => {
    expect(geo.base).toBeCloseTo(100);
    expect(geo.startR).toBeCloseTo(100 * SNARE.START_FRAC);
    expect(geo.targetR).toBeCloseTo(100 * SNARE.TARGET_FRAC);
    expect(geo.startR).toBeGreaterThan(geo.targetR);
  });
});

describe('applyTap', () => {
  const geo = snareGeometry({ x: 0, y: 0, w: 120, h: 160 }); // base 100

  it('shrinks the loop by one tap step', () => {
    expect(applyTap(geo.startR, geo)).toBeCloseTo(geo.startR - geo.base * SNARE.TAP_SHRINK_FRAC);
  });

  it('never shrinks past the target radius', () => {
    expect(applyTap(geo.targetR + 1, geo)).toBe(geo.targetR);
    expect(applyTap(geo.targetR, geo)).toBe(geo.targetR);
  });
});

describe('applyStruggle', () => {
  const geo = snareGeometry({ x: 0, y: 0, w: 120, h: 160 }); // base 100

  it('loosens the loop over time', () => {
    expect(applyStruggle(geo.targetR, 1, geo)).toBeCloseTo(
      geo.targetR + geo.base * SNARE.STRUGGLE_GROW_PER_SEC,
    );
  });

  it('does nothing across zero elapsed time', () => {
    expect(applyStruggle(geo.startR, 0, geo)).toBeCloseTo(geo.startR);
  });
});

describe('snareAccuracy', () => {
  it('is 0 (bullseye) for an instant cinch and clamps to [0,1]', () => {
    expect(snareAccuracy(0)).toBe(0);
    expect(snareAccuracy(SNARE.DURATION_MS / 2)).toBeCloseTo(0.5);
    expect(snareAccuracy(SNARE.DURATION_MS)).toBe(1);
    expect(snareAccuracy(SNARE.DURATION_MS * 2)).toBe(1);
  });
});

describe('snareCountdownLabel', () => {
  it('counts whole seconds left until the bunny escapes', () => {
    expect(snareCountdownLabel(0)).toBe('Escaping in 8s');
    expect(snareCountdownLabel(1)).toBe('Escaping in 8s');
    expect(snareCountdownLabel(3_000)).toBe('Escaping in 5s');
    expect(snareCountdownLabel(3_001)).toBe('Escaping in 5s');
    expect(snareCountdownLabel(7_000)).toBe('Escaping in 1s');
  });

  it('reads "Gone!" once the deadline passes', () => {
    expect(snareCountdownLabel(SNARE.DURATION_MS)).toBe('Gone!');
    expect(snareCountdownLabel(SNARE.DURATION_MS + 500)).toBe('Gone!');
  });
});

describe('snareSecondsLeft', () => {
  it('ceils whole seconds remaining', () => {
    expect(snareSecondsLeft(0)).toBe(8);
    expect(snareSecondsLeft(1)).toBe(8);
    expect(snareSecondsLeft(3_000)).toBe(5);
    expect(snareSecondsLeft(3_001)).toBe(5);
    expect(snareSecondsLeft(7_000)).toBe(1);
  });

  it('clamps to 0 at/after the deadline', () => {
    expect(snareSecondsLeft(SNARE.DURATION_MS)).toBe(0);
    expect(snareSecondsLeft(SNARE.DURATION_MS + 500)).toBe(0);
  });
});

/**
 * Drive the loop radius the way snare.ts's rAF loop does — struggle each frame
 * on true delta-time — but at a given refresh rate. Taps are event-driven in the
 * real game, so they fire at fixed wall-clock `tapTimesMs`, independent of frames.
 * This pins down that the snare tightens at the same real-time rate regardless of
 * a phone's screen refresh rate (the 60Hz iPhone 15 vs 120Hz iPhone 16 Pro report).
 */
function simulate(fps: number, tapTimesMs: number[]): number {
  const geo = snareGeometry({ x: 0, y: 0, w: 100, h: 100 });
  let r = geo.startR;
  const frameMs = 1000 / fps;
  const dt = Math.min(0.05, frameMs / 1000); // mirrors the snare.ts loop clamp
  const taps = [...tapTimesMs];
  for (let t = 0; t <= SNARE.DURATION_MS; t += frameMs) {
    while (taps.length && taps[0] <= t) {
      r = applyTap(r, geo);
      taps.shift();
    }
    r = applyStruggle(r, dt, geo);
  }
  return r;
}

describe('snare tightening is refresh-rate independent', () => {
  // A tap every 300ms — sparse enough that the loop never cinches to the target,
  // so applyTap's Math.max clamp never engages and the system stays linear.
  const tapSchedule = Array.from({ length: 24 }, (_, i) => i * 300);

  // Two refresh rates can disagree only by the partial frame straddling the 8s
  // deadline — at most ONE 60Hz frame of loosening. There is no systematic per-frame
  // drift (which is what a "tightens at refresh rate" bug would produce: a ~2x gap).
  // This tolerance is ~0.14 canvas px on a 70px base; the bug would be tens of px.
  const baseFor100 = snareGeometry({ x: 0, y: 0, w: 100, h: 100 }).base;
  const oneFrameOfStruggle = (baseFor100 * SNARE.STRUGGLE_GROW_PER_SEC) / 60;

  it('reaches the same radius at 60Hz and 120Hz with the same taps', () => {
    expect(Math.abs(simulate(120, tapSchedule) - simulate(60, tapSchedule))).toBeLessThan(
      oneFrameOfStruggle,
    );
  });

  it('also matches at 90Hz and 144Hz', () => {
    const r60 = simulate(60, tapSchedule);
    expect(Math.abs(simulate(90, tapSchedule) - r60)).toBeLessThan(oneFrameOfStruggle);
    expect(Math.abs(simulate(144, tapSchedule) - r60)).toBeLessThan(oneFrameOfStruggle);
  });

  it('loosens (never tightens) with no taps, identically across refresh rates', () => {
    const geo = snareGeometry({ x: 0, y: 0, w: 100, h: 100 });
    const r60 = simulate(60, []);
    const r120 = simulate(120, []);
    expect(r60).toBeGreaterThan(geo.startR); // struggle only loosens the loop
    expect(Math.abs(r120 - r60)).toBeLessThan(oneFrameOfStruggle);
  });
});
