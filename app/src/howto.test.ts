import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { initHowToPlay } from './howto';

const page = (i: number) => `<div class="htp-page" style="left:${i * 100}%"></div>`;
const dot = (on: boolean) => `<div class="htp-dot${on ? ' on' : ''}"></div>`;

const HOWTO_HTML = `
  <button id="howto-open"></button>
  <div id="howto-overlay" class="hidden">
    <div class="htp-top">
      <span id="howto-step"></span>
      <button id="howto-skip"></button>
    </div>
    <div id="howto-viewport">
      <div id="howto-track">${[0, 1, 2, 3, 4].map(page).join('')}</div>
    </div>
    <div id="howto-confetti"></div>
    <span id="howto-score"></span>
    <div id="howto-dots">${[true, false, false, false, false].map(dot).join('')}</div>
    <button id="howto-next">→</button>
  </div>`;

const click = (id: string) => document.getElementById(id)!.dispatchEvent(new MouseEvent('click'));
const overlay = () => document.getElementById('howto-overlay')!;
const next = () => document.getElementById('howto-next')!;

describe('initHowToPlay', () => {
  beforeEach(() => {
    // jsdom has no rAF by default; stub so the score count-up loop never leaks during tests.
    vi.stubGlobal('requestAnimationFrame', () => 1);
    vi.stubGlobal('cancelAnimationFrame', () => {});
    document.body.innerHTML = HOWTO_HTML;
    initHowToPlay();
  });
  afterEach(() => vi.unstubAllGlobals());

  it('opens on the How to play button, starting on page 1', () => {
    click('howto-open');
    expect(overlay().classList.contains('hidden')).toBe(false);
    expect(overlay().dataset.page).toBe('0');
    expect(document.getElementById('howto-step')!.textContent).toBe('Step 1 / 5');
    expect(document.querySelectorAll('.htp-dot.on')).toHaveLength(1);
  });

  it('advances with the next arrow', () => {
    click('howto-open');
    click('howto-next');
    expect(overlay().dataset.page).toBe('1');
    expect(document.getElementById('howto-step')!.textContent).toBe('Step 2 / 5');
    expect(document.querySelectorAll('.htp-dot')[1]!.classList.contains('on')).toBe(true);
  });

  it('turns Next into "Start hunting" on the last page and closes on click', () => {
    click('howto-open');
    for (let i = 0; i < 4; i++) click('howto-next');
    expect(overlay().dataset.page).toBe('4');
    expect(next().classList.contains('htp-start')).toBe(true);
    expect(next().textContent).toBe('Start hunting →');
    click('howto-next'); // last-page click starts the hunt → closes overlay
    expect(overlay().classList.contains('hidden')).toBe(true);
  });

  it('jumps to a page when its dot is tapped', () => {
    click('howto-open');
    document.querySelectorAll<HTMLElement>('.htp-dot')[2]!.dispatchEvent(new MouseEvent('click'));
    expect(overlay().dataset.page).toBe('2');
  });

  it('closes on Skip', () => {
    click('howto-open');
    click('howto-skip');
    expect(overlay().classList.contains('hidden')).toBe(true);
  });
});
