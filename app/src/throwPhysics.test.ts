import { describe, expect, it } from 'vitest';
import {
  GRAVITY,
  ZONE,
  evaluateThrow,
  landingTime,
  makeCatchZone,
  trajectoryPoint,
  zoneRadius,
} from './throwPhysics';

describe('trajectory & landing', () => {
  const start = { x: 200, y: 700 };

  it('follows a parabola under gravity', () => {
    const v = { x: 100, y: -900 };
    const p = trajectoryPoint(start, v, 0.5);
    expect(p.x).toBeCloseTo(250);
    expect(p.y).toBeCloseTo(700 - 450 + 0.5 * GRAVITY * 0.25);
  });

  it('finds the descending-branch time to reach a target height above the start', () => {
    const v = { x: 0, y: -1200 };
    const t = landingTime(start, v, 500)!;
    expect(t).not.toBeNull();
    // verify by plugging back in
    expect(trajectoryPoint(start, v, t).y).toBeCloseTo(500, 0);
    // descending branch: must be past the apex (apex at t = 1200/GRAVITY)
    expect(t).toBeGreaterThan(1200 / GRAVITY);
  });

  it('returns null when the throw is too weak to reach the target height', () => {
    expect(landingTime(start, { x: 0, y: -100 }, 100)).toBeNull();
  });
});

describe('zoneRadius — inverse scaling, clamped', () => {
  it('uses a small fraction of a large box', () => {
    // d=560 → t=1 → frac=0.12 → r=(0.12*560)/2=33.6
    expect(zoneRadius({ x: 0, y: 0, w: 560, h: 800 })).toBeCloseTo(33.6, 1);
  });
  it('uses a large fraction of a small box', () => {
    // d=120 → t=0 → frac=0.5 → r=(0.5*120)/2=30
    expect(zoneRadius({ x: 0, y: 0, w: 120, h: 300 })).toBeCloseTo(30, 1);
  });
  it('clamps tiny boxes up to R_MIN and huge boxes down to R_MAX', () => {
    expect(zoneRadius({ x: 0, y: 0, w: 40, h: 60 })).toBe(ZONE.R_MIN);
    expect(zoneRadius({ x: 0, y: 0, w: 1200, h: 1600 })).toBe(ZONE.R_MAX);
  });
});

describe('makeCatchZone', () => {
  const box = { x: 100, y: 200, w: 300, h: 400 };
  it('centers the zone when rand() = 0.5', () => {
    const z = makeCatchZone(box, () => 0.5);
    expect(z.cx).toBe(250);
    expect(z.cy).toBe(400);
  });
  it('keeps the whole circle inside the box at the extremes', () => {
    const lo = makeCatchZone(box, () => 0);
    expect(lo.cx).toBeCloseTo(box.x + lo.r);
    expect(lo.cy).toBeCloseTo(box.y + lo.r);
    const hi = makeCatchZone(box, () => 1);
    expect(hi.cx).toBeCloseTo(box.x + box.w - hi.r);
    expect(hi.cy).toBeCloseTo(box.y + box.h - hi.r);
  });
});

describe('evaluateThrow', () => {
  const zone = { cx: 150, cy: 260, r: 50 };
  it('is a bullseye (ratio 0) at the zone center', () => {
    const res = evaluateThrow({ x: 150, y: 260 }, zone);
    expect(res.hit).toBe(true);
    expect(res.accuracyRatio).toBeCloseTo(0);
  });
  it('hits just inside the ring with ratio near 1', () => {
    const res = evaluateThrow({ x: 150, y: 260 + zone.r * 0.95 }, zone);
    expect(res.hit).toBe(true);
    expect(res.accuracyRatio).toBeCloseTo(0.95, 1);
  });
  it('is a miss outside the ring', () => {
    expect(evaluateThrow({ x: 150, y: 260 + zone.r + 10 }, zone).hit).toBe(false);
  });
});
