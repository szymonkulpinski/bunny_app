import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { Stats } from './stats';

describe('Stats', () => {
  let el: HTMLDivElement;

  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval', 'performance'] });
    el = document.createElement('div');
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  const text = () => el.textContent ?? '';

  it('seeds the EMA with the first sample and smooths later ones', () => {
    const stats = new Stats(el);
    stats.recordInference(1000);
    vi.advanceTimersByTime(500);
    expect(text()).toContain('avg     1000 ms');

    stats.recordInference(500); // ema = 1000*0.9 + 500*0.1
    vi.advanceTimersByTime(500);
    expect(text()).toContain('last    500 ms');
    expect(text()).toContain('avg     950 ms');
    expect(text()).toContain('inf     #2');
  });

  it('derives inference FPS from the gap between inferences', () => {
    const stats = new Stats(el);
    // Stats uses lastInferenceAt=0 as "no previous inference", so start past t=0
    vi.advanceTimersByTime(100);
    stats.recordInference(100);
    vi.advanceTimersByTime(1000); // 1 s gap -> 1.0 fps
    stats.recordInference(100);
    vi.advanceTimersByTime(500);
    expect(text()).toContain('fps     1.0');
  });

  it('exposes the measured FPS via the fps getter', () => {
    const stats = new Stats(el);
    expect(stats.fps).toBe(0);
    vi.advanceTimersByTime(100);
    stats.recordInference(100);
    vi.advanceTimersByTime(1000); // 1 s gap -> 1.0 fps (seeds the EMA)
    stats.recordInference(100);
    expect(stats.fps).toBeCloseTo(1.0);
  });

  it('shows the error line only while lastError is set', () => {
    const stats = new Stats(el);
    stats.lastError = 'boom';
    vi.advanceTimersByTime(500);
    expect(text()).toContain('ERR     boom');

    stats.lastError = '';
    vi.advanceTimersByTime(500);
    expect(text()).not.toContain('ERR');
  });

  it('reports last detection counts', () => {
    const stats = new Stats(el);
    stats.recordDetections(5, 2);
    vi.advanceTimersByTime(500);
    expect(text()).toContain('dets    5 (person: 2)');
  });
});
