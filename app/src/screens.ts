import type { CatchScore } from './game';
import type { Trophy } from './gallery';
import { basketIconSvg } from './hud';
import { BUNNY, CURATED, DEFAULT_TARGET_LABEL, MORE, type TargetClass } from './targets';

export interface SetupChoice {
  totalBunnies: number;
  timerMs: number | null;
  targetLabel: string;
}

export interface SetupControls {
  setLoading(label: string, pct: number | null): void;
  showError(message: string): void;
  hide(): void;
}

const $ = (id: string) => document.getElementById(id)!;

// Trophy thumbnail object URLs from the last showResults render, kept so the
// next render can revoke them (see showResults).
const trophyUrls: string[] = [];

export function initSetupScreen(onStart: (cfg: SetupChoice) => void): SetupControls {
  const countEl = $('bunny-count');
  let count = 8;
  const render = () => (countEl.textContent = String(count));
  $('bunny-minus').addEventListener('click', () => {
    count = Math.max(1, count - 1);
    render();
  });
  $('bunny-plus').addEventListener('click', () => {
    count = Math.min(12, count + 1);
    render();
  });

  let timerMin = 10;
  const timerBtns = Array.from(document.querySelectorAll<HTMLButtonElement>('.timer-btn'));
  for (const btn of timerBtns) {
    btn.addEventListener('click', () => {
      timerMin = Number(btn.dataset.min);
      for (const b of timerBtns) b.classList.toggle('active', b === btn);
    });
  }

  const targetSelect = $('target-select') as HTMLSelectElement;
  populateTargetPicker(targetSelect);

  const startBtn = $('start-hunt-btn') as HTMLButtonElement;
  const loadWrap = $('load-wrap');
  const loadStatus = $('load-status');
  const loadPct = $('load-pct');
  const loadFill = $('load-fill') as HTMLElement;

  startBtn.addEventListener('click', () => {
    startBtn.disabled = true;
    onStart({
      totalBunnies: count,
      timerMs: timerMin === 0 ? null : timerMin * 60_000,
      targetLabel: targetSelect.value,
    });
  });

  return {
    setLoading(label, pct) {
      startBtn.classList.add('hidden');
      loadWrap.classList.remove('hidden');
      loadStatus.textContent = label;
      loadPct.textContent = pct === null ? '' : `${pct.toFixed(0)}%`;
      loadFill.style.width = pct === null ? '100%' : `${pct}%`;
    },
    showError(message) {
      loadStatus.textContent = message;
      loadPct.textContent = '';
      loadFill.style.width = '0%';
      loadWrap.classList.remove('hidden');
      startBtn.classList.remove('hidden');
      startBtn.disabled = false;
    },
    hide() {
      $('setup-screen').classList.add('hidden');
    },
  };
}

/** Fill the target <select> with the locked Bunny, curated picks, then the rest of COCO. */
function populateTargetPicker(select: HTMLSelectElement) {
  const optionFor = (t: TargetClass) => {
    const opt = document.createElement('option');
    opt.value = t.label;
    opt.textContent = `${t.emoji} ${t.name}${t.locked ? ' — soon' : ''}`;
    opt.disabled = !!t.locked;
    opt.selected = t.label === DEFAULT_TARGET_LABEL;
    return opt;
  };
  const group = (label: string, targets: TargetClass[]) => {
    const og = document.createElement('optgroup');
    og.label = label;
    for (const t of targets) og.appendChild(optionFor(t));
    return og;
  };
  select.append(
    group('Coming soon', [BUNNY]),
    group('Party picks', CURATED),
    group('More COCO classes', MORE),
  );
}

export interface ResultsOptions {
  caught: number;
  total: number;
  totals: CatchScore;
  trophies: Trophy[];
  targetNamePlural: string;
  onNewHunt: () => void;
}

export function showResults({
  caught,
  total,
  totals,
  trophies,
  targetNamePlural,
  onNewHunt,
}: ResultsOptions) {
  const pluralCap = targetNamePlural.charAt(0).toUpperCase() + targetNamePlural.slice(1);
  $('results-basket').innerHTML = basketIconSvg(caught, total, 120, '#6E6890', 'rgba(154, 147, 176,0.18)', 0.12);
  $('results-count').textContent = `${caught}/${total} ${targetNamePlural}`;
  // Recreate the span so the (finite) foil sweep replays each time results is shown.
  $('results-score').innerHTML = `<span class="gf-foil-text">${totals.total}</span>`;

  const rows: Array<[string, number]> = [
    [`${pluralCap} caught — ${caught} × 100`, totals.base],
    ['Bullseyes & close hits', totals.accuracy],
    ['First-throw catches', totals.firstThrow],
    ['Speed bonuses', totals.speed],
  ];
  $('results-breakdown').innerHTML = rows
    .map(([label, pts]) => `<div class="break-row"><span>${label}</span><span class="break-pts">+${pts}</span></div>`)
    .join('');

  // Revoke object URLs from a previous render so blob memory doesn't accumulate
  // if the results screen is shown more than once in a session.
  for (const url of trophyUrls) URL.revokeObjectURL(url);
  trophyUrls.length = 0;

  const grid = $('gallery-grid');
  grid.innerHTML = '';
  const lightbox = $('lightbox');
  const lightboxImg = $('lightbox-img') as HTMLImageElement;
  const lightboxCaption = $('lightbox-caption');
  trophies.forEach((trophy, i) => {
    const url = URL.createObjectURL(trophy.blob);
    trophyUrls.push(url);
    const btn = document.createElement('button');
    btn.className = 'thumb';
    btn.innerHTML = `<img src="${url}" alt="Trophy ${i + 1}" /><span class="thumb-tag">#${i + 1}</span>`;
    btn.addEventListener('click', () => {
      lightboxImg.src = url;
      lightboxCaption.textContent = `Trophy #${i + 1} · +${trophy.points} pts · tap to close`;
      lightbox.classList.remove('hidden');
    });
    grid.appendChild(btn);
  });
  lightbox.addEventListener('click', () => lightbox.classList.add('hidden'));

  $('new-hunt-btn').addEventListener('click', onNewHunt);
  $('results-screen').classList.remove('hidden');
}
