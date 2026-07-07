const $ = (id: string) => document.getElementById(id)!;

/**
 * Wires the "How to play" button + the 5-page swipeable walkthrough overlay.
 * Independent of the game phase and the start-hunt flow — safe to init once at startup.
 * Kept out of initSetupScreen so the screens tests (which use a minimal fixture) stay green.
 */
export function initHowToPlay(): void {
  const overlay = $('howto-overlay');
  const viewport = $('howto-viewport');
  const track = $('howto-track');
  const stepLabel = $('howto-step');
  const nextBtn = $('howto-next') as HTMLButtonElement;
  const openBtn = $('howto-open');
  const skipBtn = $('howto-skip');
  const scoreEl = $('howto-score');
  const dots = Array.from(overlay.querySelectorAll<HTMLElement>('.htp-dot'));
  const pageCount = overlay.querySelectorAll('.htp-page').length;
  const last = pageCount - 1;

  let page = 0;

  const render = () => {
    track.style.transition = '';
    track.style.transform = `translateX(${-page * 100}%)`;
    overlay.dataset.page = String(page);
    dots.forEach((d, i) => d.classList.toggle('on', i === page));
    stepLabel.textContent = `Step ${page + 1} / ${pageCount}`;
    const isLast = page === last;
    nextBtn.classList.toggle('htp-start', isLast);
    nextBtn.classList.toggle('gf-btn-primary', isLast);
    nextBtn.textContent = isLast ? 'Start hunting →' : '→';
  };

  const goTo = (i: number) => {
    page = Math.max(0, Math.min(last, i));
    render();
  };

  // ---- Score-page count-up (only runs while the overlay is open) ----
  let raf = 0;
  const tickScore = () => {
    const period = 3000;
    const t = (performance.now() % period) / period;
    const p = Math.min(1, t / 0.4); // count up over the first 40% of each cycle
    const n = Math.round(300 * (p < 1 ? 1 - Math.pow(1 - p, 3) : 1));
    scoreEl.textContent = `+${n}`;
    raf = requestAnimationFrame(tickScore);
  };

  // ---- Pick-a-target page: an invisible finger taps the example cards on a loop ----
  // Demo only — it never reflects a real selection (that lives on the setup screen), so
  // it can't desync. Bunny is locked and excluded, so the finger never lands on it.
  const pickGrid = document.getElementById('howto-pick-grid');
  const pickFinger = document.getElementById('howto-pick-finger');
  const pickRipple = document.getElementById('howto-pick-ripple');
  const pickCards = pickGrid ? Array.from(pickGrid.querySelectorAll<HTMLElement>('.pcard:not(.locked)')) : [];
  const reduceMotion =
    typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;
  let pickTimer = 0;
  let pickCur = -1;

  const pickNext = (): HTMLElement => {
    let n: number;
    do {
      n = Math.floor(Math.random() * pickCards.length);
    } while (n === pickCur && pickCards.length > 1);
    pickCur = n;
    return pickCards[n];
  };

  const tapCycle = () => {
    const c = pickNext();
    const cx = c.offsetLeft + c.offsetWidth / 2;
    const cy = c.offsetTop + c.offsetHeight / 2;
    pickFinger!.style.transform = `translate(${cx - 8}px, ${cy + 4}px)`; // glide in, lifted
    pickTimer = window.setTimeout(() => {
      pickFinger!.style.transform = `translate(${cx - 8}px, ${cy - 8}px)`; // dip = tap
      pickRipple!.style.left = `${cx}px`;
      pickRipple!.style.top = `${cy}px`;
      pickRipple!.classList.remove('go');
      void pickRipple!.offsetWidth;
      pickRipple!.classList.add('go');
      pickCards.forEach((x) => x.classList.remove('sel', 'pop'));
      c.classList.add('sel');
      void c.offsetWidth;
      c.classList.add('pop');
      window.setTimeout(() => {
        pickFinger!.style.transform = `translate(${cx - 8}px, ${cy + 4}px)`; // lift back
      }, 150);
      pickTimer = window.setTimeout(tapCycle, 1000 + Math.random() * 500); // organic dwell
    }, 430);
  };

  const startPicker = () => {
    if (!pickGrid || !pickFinger || !pickRipple || pickCards.length === 0) return;
    if (reduceMotion) {
      // honor the OS setting: skip the animation, just show Cup selected
      const cup = pickCards.find((c) => c.querySelector('.pn')?.textContent === 'Cup') ?? pickCards[0];
      cup.classList.add('sel');
      return;
    }
    // rAF so the cards' offset geometry is valid after the overlay un-hides
    requestAnimationFrame(tapCycle);
  };

  const stopPicker = () => {
    if (pickTimer) {
      clearTimeout(pickTimer);
      pickTimer = 0;
    }
  };

  const open = () => {
    page = 0;
    render();
    overlay.classList.remove('hidden');
    if (!raf && typeof requestAnimationFrame === 'function') raf = requestAnimationFrame(tickScore);
    startPicker();
  };
  const close = () => {
    overlay.classList.add('hidden');
    if (raf) {
      cancelAnimationFrame(raf);
      raf = 0;
    }
    stopPicker();
  };

  openBtn.addEventListener('click', open);
  skipBtn.addEventListener('click', close);
  nextBtn.addEventListener('click', () => (page === last ? close() : goTo(page + 1)));
  dots.forEach((d, i) => d.addEventListener('click', () => goTo(i)));

  // ---- Swipe between pages (pointer pattern mirrors throw.ts) ----
  let active = false;
  let startX = 0;
  let width = 1;
  viewport.addEventListener('pointerdown', (e) => {
    active = true;
    startX = e.clientX;
    width = viewport.clientWidth || 1;
    viewport.setPointerCapture(e.pointerId);
    track.style.transition = 'none';
  });
  viewport.addEventListener('pointermove', (e) => {
    if (!active) return;
    let dx = e.clientX - startX;
    if ((page === 0 && dx > 0) || (page === last && dx < 0)) dx *= 0.35; // rubber-band at the ends
    track.style.transform = `translateX(calc(${-page * 100}% + ${dx}px))`;
  });
  const end = (e: PointerEvent) => {
    if (!active) return;
    active = false;
    const dx = e.clientX - startX;
    if (dx < -width * 0.18 && page < last) page += 1;
    else if (dx > width * 0.18 && page > 0) page -= 1;
    render();
  };
  viewport.addEventListener('pointerup', end);
  viewport.addEventListener('pointercancel', () => {
    active = false;
    render();
  });

  // ---- Confetti pieces on the Score page (generated once, looped via CSS) ----
  const confetti = $('howto-confetti');
  const colors = ['#9A93B0', '#5B6BE0', '#7E9E72', '#D9D6E1', '#6E6890'];
  for (let i = 0; i < 18; i++) {
    const piece = document.createElement('span');
    piece.className = 'htp-confetti-piece';
    piece.style.left = `${(i * 13 + 7) % 100}%`;
    piece.style.background = colors[i % colors.length];
    piece.style.animationDelay = `${(i % 6) * 0.18}s`;
    piece.style.transform = `scale(${0.7 + (i % 3) * 0.25})`;
    confetti.appendChild(piece);
  }

  render();
}
