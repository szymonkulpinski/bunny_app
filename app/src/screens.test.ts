import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { CatchScore } from './game';
import type { Trophy } from './gallery';
import { initSetupScreen, showResults } from './screens';

const SETUP_HTML = `
  <div id="setup-screen">
    <p id="setup-tagline"></p>
    <button id="bunny-minus"></button><span id="bunny-count">8</span><button id="bunny-plus"></button>
    <button class="timer-btn" data-min="0">Off</button>
    <button class="timer-btn" data-min="5">5 min</button>
    <button class="timer-btn active" data-min="10">10 min</button>
    <button class="timer-btn" data-min="15">15 min</button>
    <select id="target-select"></select>
    <button id="start-hunt-btn">Start Hunt</button>
    <div id="load-wrap" class="hidden">
      <span id="load-status"></span><span id="load-pct"></span>
      <div id="load-track"><div id="load-fill"></div></div>
    </div>
  </div>`;

const RESULTS_HTML = `
  <div id="results-screen" class="hidden">
    <div id="results-basket"></div>
    <p id="results-count"></p>
    <p id="results-score"><span class="gf-foil-text"></span></p>
    <div id="results-breakdown"></div>
    <div id="gallery-grid"></div>
    <button id="new-hunt-btn"></button>
    <div id="lightbox" class="hidden"><img id="lightbox-img" /><span id="lightbox-caption"></span></div>
  </div>`;

describe('initSetupScreen', () => {
  beforeEach(() => {
    document.body.innerHTML = SETUP_HTML;
  });

  it('steps the bunny count within 1..12', () => {
    initSetupScreen(() => {});
    const minus = document.getElementById('bunny-minus')!;
    const plus = document.getElementById('bunny-plus')!;
    const count = document.getElementById('bunny-count')!;
    plus.dispatchEvent(new MouseEvent('click'));
    expect(count.textContent).toBe('9');
    for (let i = 0; i < 20; i++) minus.dispatchEvent(new MouseEvent('click'));
    expect(count.textContent).toBe('1');
    for (let i = 0; i < 20; i++) plus.dispatchEvent(new MouseEvent('click'));
    expect(count.textContent).toBe('12');
  });

  it('reports the chosen config on start (default timer 10 min, target person)', () => {
    const onStart = vi.fn();
    initSetupScreen(onStart);
    document.getElementById('start-hunt-btn')!.dispatchEvent(new MouseEvent('click'));
    expect(onStart).toHaveBeenCalledWith({ totalBunnies: 8, timerMs: 600_000, targetLabel: 'person' });
  });

  it('defaults the target picker to person and flows a chosen target through', () => {
    const onStart = vi.fn();
    initSetupScreen(onStart);
    const select = document.getElementById('target-select') as HTMLSelectElement;
    expect(select.value).toBe('person');
    expect(select.querySelector('option[disabled]')!.textContent).toContain('Bunny');
    select.value = 'cup';
    document.getElementById('start-hunt-btn')!.dispatchEvent(new MouseEvent('click'));
    expect(onStart).toHaveBeenCalledWith({ totalBunnies: 8, timerMs: 600_000, targetLabel: 'cup' });
  });

  it('maps the Off timer button to timerMs null and toggles active state', () => {
    const onStart = vi.fn();
    initSetupScreen(onStart);
    const off = document.querySelector<HTMLButtonElement>('.timer-btn[data-min="0"]')!;
    off.dispatchEvent(new MouseEvent('click'));
    expect(off.classList.contains('active')).toBe(true);
    expect(document.querySelectorAll('.timer-btn.active')).toHaveLength(1);
    document.getElementById('start-hunt-btn')!.dispatchEvent(new MouseEvent('click'));
    expect(onStart).toHaveBeenCalledWith({ totalBunnies: 8, timerMs: null, targetLabel: 'person' });
  });

  it('setLoading swaps the start button for the progress bar', () => {
    const ctl = initSetupScreen(() => {});
    ctl.setLoading('Downloading model…', 64);
    expect(document.getElementById('start-hunt-btn')!.classList.contains('hidden')).toBe(true);
    expect(document.getElementById('load-wrap')!.classList.contains('hidden')).toBe(false);
    expect(document.getElementById('load-pct')!.textContent).toBe('64%');
    expect((document.getElementById('load-fill') as HTMLElement).style.width).toBe('64%');
  });

  it('showError restores the start button with a message', () => {
    const ctl = initSetupScreen(() => {});
    ctl.setLoading('Loading…', 10);
    ctl.showError('Camera denied');
    expect(document.getElementById('load-status')!.textContent).toBe('Camera denied');
    expect(document.getElementById('start-hunt-btn')!.classList.contains('hidden')).toBe(false);
    expect((document.getElementById('start-hunt-btn') as HTMLButtonElement).disabled).toBe(false);
  });
});

describe('showResults', () => {
  beforeEach(() => {
    document.body.innerHTML = RESULTS_HTML;
    URL.createObjectURL = vi.fn(() => 'blob:mock');
  });

  const totals: CatchScore = { base: 800, accuracy: 200, firstThrow: 150, speed: 0, total: 1150 };
  const trophies: Trophy[] = [
    { id: 1, ts: 1, points: 200, blob: new Blob(['a']) },
    { id: 2, ts: 2, points: 100, blob: new Blob(['b']) },
  ];

  it('renders score, count, breakdown, and gallery thumbs', () => {
    showResults({ caught: 8, total: 8, totals, trophies, targetNamePlural: 'humans', onNewHunt: () => {} });
    expect(document.getElementById('results-screen')!.classList.contains('hidden')).toBe(false);
    expect(document.getElementById('results-count')!.textContent).toBe('8/8 humans');
    expect(document.getElementById('results-breakdown')!.textContent).toContain('Humans caught');
    expect(document.querySelector('#results-score .gf-foil-text')!.textContent).toBe('1150');
    expect(document.getElementById('results-breakdown')!.textContent).toContain('8 × 100');
    expect(document.querySelectorAll('#gallery-grid .thumb')).toHaveLength(2);
    expect(document.getElementById('results-basket')!.innerHTML).toContain('<svg');
  });

  it('opens and closes the lightbox', () => {
    showResults({ caught: 8, total: 8, totals, trophies, targetNamePlural: 'humans', onNewHunt: () => {} });
    const thumb = document.querySelector<HTMLButtonElement>('#gallery-grid .thumb')!;
    thumb.dispatchEvent(new MouseEvent('click'));
    const lightbox = document.getElementById('lightbox')!;
    expect(lightbox.classList.contains('hidden')).toBe(false);
    expect(document.getElementById('lightbox-caption')!.textContent).toContain('#1');
    lightbox.dispatchEvent(new MouseEvent('click'));
    expect(lightbox.classList.contains('hidden')).toBe(true);
  });

  it('wires the New Hunt button', () => {
    const onNewHunt = vi.fn();
    showResults({ caught: 2, total: 8, totals, trophies, targetNamePlural: 'humans', onNewHunt });
    document.getElementById('new-hunt-btn')!.dispatchEvent(new MouseEvent('click'));
    expect(onNewHunt).toHaveBeenCalled();
  });
});
