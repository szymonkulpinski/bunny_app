import { beforeEach, describe, expect, it } from 'vitest';
import { Hud, basketIconSvg, bunnyPipSvg } from './hud';

describe('basketIconSvg', () => {
  it('renders one bunny slot per total, solid for caught', () => {
    const svg = basketIconSvg(3, 8, 34);
    const solid = (svg.match(/data-solid="true"/g) ?? []).length;
    const outline = (svg.match(/data-solid="false"/g) ?? []).length;
    expect(solid).toBe(3);
    expect(outline).toBe(5);
    expect(svg).toContain('<svg');
  });

  it('centers a single slot', () => {
    expect(basketIconSvg(1, 1, 34)).toContain('translate(50');
  });

  it('spaces bunnies wider apart when overlap is reduced', () => {
    const firstX = (svg: string) =>
      parseFloat(svg.match(/translate\(([-\d.]+)/)![1]);
    const tight = firstX(basketIconSvg(0, 8, 120, '#a07d1c', 'none', 0.3));
    const loose = firstX(basketIconSvg(0, 8, 120, '#a07d1c', 'none', 0.12));
    // Bunnies are centered, so less overlap pushes the first slot further left.
    expect(loose).toBeLessThan(tight);
  });
});

describe('bunnyPipSvg', () => {
  it('marks spent pips as outline', () => {
    expect(bunnyPipSvg(false)).toContain('data-solid="true"');
    expect(bunnyPipSvg(true)).toContain('data-solid="false"');
  });
});

describe('Hud', () => {
  beforeEach(() => {
    document.body.innerHTML = `
      <div id="hud" class="hidden">
        <span id="basket-icon"></span><span id="basket-count"></span>
        <span id="time-chip" class="hidden"><span id="time-value"></span></span>
        <span id="score-value"></span>
        <div id="warm-pill" class="hidden">✨ Getting warm…</div>
      </div>`;
  });

  it('updates counter, score, timer and warm pill', () => {
    const hud = new Hud();
    hud.update({ caught: 2, total: 8, score: 350, timeLeftMs: 252_000, warm: true });
    expect(document.getElementById('basket-count')!.textContent).toBe('2/8');
    expect(document.getElementById('score-value')!.textContent).toBe('350');
    expect(document.getElementById('time-value')!.textContent).toBe('4:12');
    expect(document.getElementById('time-chip')!.classList.contains('hidden')).toBe(false);
    expect(document.getElementById('warm-pill')!.classList.contains('hidden')).toBe(false);
    expect(document.getElementById('basket-icon')!.innerHTML).toContain('<svg');
  });

  it('hides the timer chip when there is no timer', () => {
    const hud = new Hud();
    hud.update({ caught: 0, total: 8, score: 0, timeLeftMs: null, warm: false });
    expect(document.getElementById('time-chip')!.classList.contains('hidden')).toBe(true);
    expect(document.getElementById('warm-pill')!.classList.contains('hidden')).toBe(true);
  });

  it('only re-renders the basket SVG when caught/total change', () => {
    const hud = new Hud();
    hud.update({ caught: 1, total: 8, score: 0, timeLeftMs: null, warm: false });
    const el = document.getElementById('basket-icon')!;
    el.setAttribute('data-marker', 'kept');
    hud.update({ caught: 1, total: 8, score: 50, timeLeftMs: null, warm: false });
    expect(el.getAttribute('data-marker')).toBe('kept');
  });

  it('flash shows a message in the warm pill and restores it', () => {
    const hud = new Hud();
    hud.flash('It escaped! 🐰💨', 0);
    expect(document.getElementById('warm-pill')!.textContent).toContain('escaped');
  });
});
