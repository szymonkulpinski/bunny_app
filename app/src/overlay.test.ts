import { describe, it, expect } from 'vitest';
import { mapBoxToCanvas } from './overlay';

const fullBox = { xmin: 0, ymin: 0, xmax: 1, ymax: 1 };

describe('mapBoxToCanvas (object-fit: cover)', () => {
  it('is identity when aspect ratios match', () => {
    const r = mapBoxToCanvas({ xmin: 0.25, ymin: 0.25, xmax: 0.75, ymax: 0.75 }, 160, 90, 1600, 900);
    expect(r).toEqual({ x: 400, y: 225, w: 800, h: 450 });
  });

  it('crops horizontally when video is wider than canvas (portrait canvas)', () => {
    // video 16:9 into canvas 9:16 -> scale by height, x-overflow centered
    const r = mapBoxToCanvas(fullBox, 1600, 900, 900, 1600);
    // scale = max(900/1600, 1600/900) = 16/9; dw = 1600*16/9, dh = 1600
    const dw = (1600 * 16) / 9;
    expect(r.y).toBe(0);
    expect(r.h).toBe(1600);
    expect(r.w).toBeCloseTo(dw);
    expect(r.x).toBeCloseTo((900 - dw) / 2);
    expect(r.x).toBeLessThan(0); // overflow cropped on both sides
  });

  it('crops vertically when video is taller than canvas', () => {
    const r = mapBoxToCanvas(fullBox, 900, 1600, 1600, 900);
    const dh = (1600 * 16) / 9;
    expect(r.x).toBe(0);
    expect(r.w).toBe(1600);
    expect(r.h).toBeCloseTo(dh);
    expect(r.y).toBeCloseTo((900 - dh) / 2);
  });

  it('maps the frame center to the canvas center regardless of cropping', () => {
    const center = { xmin: 0.5, ymin: 0.5, xmax: 0.5, ymax: 0.5 };
    const r = mapBoxToCanvas(center, 1280, 720, 390, 844);
    expect(r.x).toBeCloseTo(390 / 2);
    expect(r.y).toBeCloseTo(844 / 2);
    expect(r.w).toBe(0);
    expect(r.h).toBe(0);
  });
});
