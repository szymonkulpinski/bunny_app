import { startCamera } from './camera';
import { initDetector, setProgressHandler } from './detect';
import { clearTrophies, listTrophies, saveTrophy } from './gallery';
import { Game, LOCK_MS, MAX_THROWS, READY_MS, SPEED_WINDOW_MS, speedBonusMeter, type CatchScore } from './game';
import { Hud, bunnyPipSvg } from './hud';
import { DetectionLoop } from './loop';
import { mapBoxToCanvas, Overlay } from './overlay';
import { initSetupScreen, showResults } from './screens';
import { initHowToPlay } from './howto';
import { Stats } from './stats';
import { DEFAULT_TARGET_LABEL, findTarget } from './targets';
import { DEFAULT_MODEL_ID, findModel } from './models';
import { ThrowMinigame } from './throw';
import { SnareMinigame } from './snare';
import { installZoomGuard } from './zoom-guard';
import { SNARE, snareSecondsLeft } from './snarePhysics';
import {
  createCatchRotation,
  type CatchKind,
  type CatchMinigame,
  type CatchOutcome,
} from './catchMinigame';
import { makeCatchZone, type Box, type Vec, type Zone } from './throwPhysics';
import type { Detection } from './types';

// The hunted class. Defaults to 'person' (Bunny is locked until the custom model
// lands); the setup picker overwrites this in the onStart callback below.
let activeTarget = findTarget(DEFAULT_TARGET_LABEL);
const TRIGGER_SCORE = 0.6;
const WARM_SCORE = 0.35;

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;

const video = $<HTMLVideoElement>('video');
const overlayCanvas = $<HTMLCanvasElement>('overlay');
const freeze = $<HTMLCanvasElement>('freeze');
const throwCanvas = $<HTMLCanvasElement>('throw-canvas');
const throwUi = $<HTMLDivElement>('throw-ui');
const pipsEl = $<HTMLSpanElement>('pips');
const throwPips = $<HTMLSpanElement>('throw-pips');
const dismissBtn = $<HTMLButtonElement>('dismiss-btn');
const restartBtn = $<HTMLButtonElement>('restart-btn');
const catchUi = $<HTMLDivElement>('catch-ui');
const catchPoints = $<HTMLParagraphElement>('catch-points');
const catchBreakdown = $<HTMLDivElement>('catch-breakdown');
const catchNext = $<HTMLButtonElement>('catch-next');
const cooldownEl = $<HTMLDivElement>('cooldown');
const cooldownSecs = $<HTMLSpanElement>('cooldown-secs');
const confettiEl = $<HTMLDivElement>('confetti');
const swipeHint = $<HTMLDivElement>('swipe-hint');
const speedMeter = $<HTMLDivElement>('speed-meter');
const speedTrack = $<HTMLDivElement>('speed-track');
const speedFill = $<HTMLDivElement>('speed-fill');
const speedName = $<HTMLSpanElement>('speed-name');
const speedVal = $<HTMLSpanElement>('speed-val');
const targetBox = $<HTMLDivElement>('target-box');
const targetTab = $<HTMLSpanElement>('target-tab');
const scanFps = $<HTMLSpanElement>('scan-fps');
const statsEl = $<HTMLDivElement>('stats');
const thresholdLabel = $<HTMLLabelElement>('threshold-label');
const thresholdInput = $<HTMLInputElement>('threshold');
const thresholdValue = $<HTMLSpanElement>('threshold-value');

// Block phone-browser zoom (which breaks canvas pointer mapping) and recover
// from any stray zoom without restarting the game. See zoom-guard.ts.
installZoomGuard();

const params = new URLSearchParams(location.search);
const dev = params.get('dev') === '1';
const dtype = params.get('dtype') ?? undefined;

const stats = new Stats(statsEl);
const overlay = new Overlay(overlayCanvas, video);
const hud = new Hud();
const game = new Game();

const now = () => performance.now();
const getThreshold = () => parseFloat(thresholdInput.value);
thresholdInput.addEventListener('input', () => {
  thresholdValue.textContent = getThreshold().toFixed(2);
});

let warm = false;
let currentBox: Box | null = null;
let currentZone: Zone | null = null;
// deterministic catch-game rotation (throw, snare, throw, …); ?game= forces one
const gameOverride = params.get('game');
const catchRotation = createCatchRotation();
let activeKind: CatchKind = 'throw';
let consecutiveErrors = 0;
let cooldownInterval: ReturnType<typeof setInterval> | null = null;
let cooldownStage: 'locked' | 'ready' | null = null; // tracks the outcome stage to restart the ring drain on flip

function updateHud() {
  hud.update({
    caught: game.caught,
    total: game.totalBunnies,
    score: game.totals.total,
    timeLeftMs: game.timeLeftMs(now()),
    warm,
  });
}

const loop = new DetectionLoop(
  video,
  findModel(DEFAULT_MODEL_ID).inputSize,
  getThreshold,
  (detections, ms, frame) => {
    consecutiveErrors = 0;
    stats.lastError = '';
    stats.recordInference(ms);
    stats.recordDetections(
      detections.length,
      detections.filter((d) => d.label === activeTarget.label).length,
    );
    overlay.setDetections(dev ? detections : []);
    // freezeFrame() draws `frame` synchronously during a triggering
    // handleDetections() call, so the freeze canvas owns the pixels by the time
    // we close here (close is a no-op if the frame was already consumed).
    handleDetections(detections, frame);
    frame.close();
  },
  (e) => {
    console.error('detection error', e);
    stats.lastError = e.message;
    if (++consecutiveErrors >= 3) {
      loop.stop();
      stats.mode = 'STOPPED (errors)';
    }
  },
);

function handleDetections(detections: Detection[], frame: ImageBitmap) {
  if (!game.canTrigger(now())) {
    warm = false;
    updateHud();
    return;
  }
  const best = detections
    .filter((d) => d.label === activeTarget.label)
    .sort((a, b) => b.score - a.score)[0];
  if (best && best.score >= TRIGGER_SCORE) {
    enterThrowPhase(best, frame);
  } else {
    warm = !!best && best.score >= WARM_SCORE;
    updateHud();
  }
}

/**
 * Draw the detection's own frame onto the freeze canvas with object-fit: cover
 * mapping. Using the frame the model actually saw (not a fresh live-video grab,
 * which would be ~100-300ms newer) is what keeps the target box aligned. Falls
 * back to the live video if no frame was captured.
 */
function freezeFrame(source: ImageBitmap | null) {
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  freeze.width = Math.round(freeze.clientWidth * dpr);
  freeze.height = Math.round(freeze.clientHeight * dpr);
  const ctx = freeze.getContext('2d')!;
  const vw = video.videoWidth || 16;
  const vh = video.videoHeight || 9;
  const scale = Math.max(freeze.width / vw, freeze.height / vh);
  const dw = vw * scale;
  const dh = vh * scale;
  ctx.drawImage(source ?? video, (freeze.width - dw) / 2, (freeze.height - dh) / 2, dw, dh);
}

function renderPips() {
  pipsEl.innerHTML = Array.from({ length: MAX_THROWS }, (_, i) => bunnyPipSvg(i < game.throwsUsed)).join('');
}

/** Refresh the live part of the top meter: throw = tier you'd bank now; snare = seconds to escape. */
function updateMeter() {
  const elapsed = game.timeInThrowMs(now());
  if (activeKind === 'snare') {
    const n = snareSecondsLeft(elapsed);
    speedVal.textContent = n > 0 ? `${n}s` : 'Gone!';
  } else {
    const { text, band } = speedBonusMeter(elapsed);
    speedVal.textContent = text;
    speedVal.className = `band-${band}`;
  }
}

const throwGame = new ThrowMinigame(throwCanvas, (o) => void onCatchOutcome(o));
const snareGame = new SnareMinigame(throwCanvas, (o) => void onCatchOutcome(o));
const minigameFor = (k: CatchKind): CatchMinigame => (k === 'snare' ? snareGame : throwGame);

function enterThrowPhase(d: Detection, frame: ImageBitmap) {
  loop.stop();
  warm = false;
  updateHud();
  overlay.setDetections([]);
  hud.hide();
  // unhide BEFORE measuring/drawing: a display:none canvas has clientWidth 0,
  // which would produce an invisible frozen frame and a zero-sized target box
  freeze.classList.remove('hidden');
  throwCanvas.classList.remove('hidden');
  throwUi.classList.remove('hidden');
  freezeFrame(frame);
  game.bunnyConfirmed(now());
  currentBox = mapBoxToCanvas(
    d.box,
    video.videoWidth || 16,
    video.videoHeight || 9,
    freeze.width,
    freeze.height,
  );
  currentZone = makeCatchZone(currentBox);
  drawTargetOverlay(d.score);
  const rotated = catchRotation.next(); // advance so a dismissal can revert it
  const kind: CatchKind =
    gameOverride === 'throw' || gameOverride === 'snare' ? gameOverride : rotated;
  activeKind = kind;
  if (kind === 'snare') {
    throwPips.classList.add('hidden'); // snare is a single timed attempt, no throw pips
    restartBtn.classList.add('hidden'); // snare can't be re-aimed
    swipeHint.textContent = 'Tap fast to tighten the snare!';
    // snare meter is a hard deadline: static label on the left, big seconds-left value
    speedMeter.classList.add('mode-snare');
    speedVal.className = '';
    speedName.textContent = '⏳ Escaping in';
  } else {
    throwPips.classList.remove('hidden');
    restartBtn.classList.remove('hidden');
    swipeHint.textContent = 'Pull back & release to throw';
    renderPips();
    // throw meter is an optional bonus: static label on the left, live tier value
    speedMeter.classList.remove('mode-snare');
    speedName.textContent = '⚡ Speed bonus';
  }
  // start the top meter drain (runs once per detection, persists across retries).
  // snare uses its own deadline; both happen to be 8s today.
  const meterMs = kind === 'snare' ? SNARE.DURATION_MS : SPEED_WINDOW_MS;
  speedFill.style.animation = 'none';
  speedTrack.style.animation = 'none';
  void speedFill.offsetWidth; // force reflow so re-adding restarts the drain
  speedFill.style.animation = `gf-speed-drain ${meterMs}ms linear forwards`;
  if (kind === 'snare') speedTrack.style.animation = `gf-snare-pulse ${meterMs}ms linear forwards`;
  updateMeter(); // seed the label before the first tick
  // If the bunny sits where the meter/chips live, recede the HUD so the (higher-z)
  // detection box stays the focal point. Decided once: the frame is frozen.
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  throwUi.classList.toggle('recede', currentBox.y / dpr < speedMeter.getBoundingClientRect().bottom);
  minigameFor(kind).start({ box: currentBox, zone: currentZone });
}

/** Position the gold detection box + label tab over the frozen frame. It's a DOM
 *  overlay above the meter (z-index 9) so it stays crisp when the HUD recedes. */
function drawTargetOverlay(score: number) {
  if (!currentBox) return;
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  const { x, y, w, h } = currentBox;
  targetBox.style.left = `${x / dpr}px`;
  targetBox.style.top = `${y / dpr}px`;
  targetBox.style.width = `${w / dpr}px`;
  targetBox.style.height = `${h / dpr}px`;
  targetTab.textContent = `${activeTarget.name.toUpperCase()} ${Math.round(score * 100)}%`;
  targetBox.classList.remove('hidden');
}

function exitThrowPhase() {
  minigameFor(activeKind).stop();
  throwUi.classList.add('hidden');
  throwUi.classList.remove('recede');
  targetBox.classList.add('hidden');
  restartBtn.classList.add('hidden');
  throwCanvas.classList.add('hidden');
  speedFill.style.animation = 'none';
  speedTrack.style.animation = 'none';
  currentBox = null;
  currentZone = null;
}

function resumeHunting() {
  freeze.classList.add('hidden');
  hud.show();
  updateHud();
  loop.start();
}

/**
 * Consume one of the throw attempts — used by both a real miss and a Restart.
 * Records the throw, updates the pips, and on the final attempt shows the escape
 * outcome. Returns true when the bunny escaped (caller should stop).
 */
function consumeThrow(hintPrefix = ''): boolean {
  const outcome = game.recordMiss(now());
  renderPips();
  if (outcome === 'escaped') {
    exitThrowPhase();
    showOutcome('escaped');
    return true;
  }
  const left = MAX_THROWS - game.throwsUsed;
  swipeHint.textContent = `${hintPrefix}${left} ${left === 1 ? 'throw' : 'throws'} left…`;
  return false;
}

async function onCatchOutcome(o: CatchOutcome) {
  if (o.hit) {
    // snare has no aim precision or throw count, so it skips Bullseye + First-throw points
    const score = game.recordHit(
      o.accuracyRatio,
      now(),
      o.kind === 'snare' ? { accuracy: false, firstThrow: false } : {},
    );
    try {
      const blob = await makeTrophy(o.landing, o.kind);
      await saveTrophy({ ts: Date.now(), points: score.total, blob });
    } catch (e) {
      console.error('trophy save failed', e);
    }
    exitThrowPhase();
    showOutcome('caught', score);
  } else if (o.kind === 'snare') {
    // snare is a single timed attempt — a timeout means it's gone
    game.escape(now());
    exitThrowPhase();
    showOutcome('escaped');
  } else if (!consumeThrow('Missed! ')) {
    // the basket has already fallen off-screen, so re-arm immediately; just
    // time the hint text so "Missed!" stays readable for a beat
    if (currentBox && currentZone && game.phase === 'throwing')
      throwGame.start({ box: currentBox, zone: currentZone });
    setTimeout(() => {
      if (game.phase === 'throwing') swipeHint.textContent = 'Pull back & release to throw';
    }, 900);
  }
}

function makeTrophy(landing: Vec, kind: CatchKind): Promise<Blob> {
  const c = document.createElement('canvas');
  c.width = freeze.width;
  c.height = freeze.height;
  const ctx = c.getContext('2d')!;
  ctx.drawImage(freeze, 0, 0);
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  if (kind === 'snare') {
    // a cinched gold loop around the bunny
    ctx.strokeStyle = '#9A93B0';
    ctx.lineWidth = 6 * dpr;
    ctx.shadowColor = 'rgba(154, 147, 176, 0.6)';
    ctx.shadowBlur = 12 * dpr;
    ctx.beginPath();
    ctx.arc(landing.x, landing.y, 38 * dpr, 0, Math.PI * 2);
    ctx.stroke();
    ctx.shadowBlur = 0;
  } else {
    ctx.font = `${64 * dpr}px serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('🧺', landing.x, landing.y);
  }
  return new Promise((resolve, reject) =>
    c.toBlob((b) => (b ? resolve(b) : reject(new Error('toBlob failed'))), 'image/jpeg', 0.85),
  );
}

const CONFETTI_COLORS = ['#9A93B0', '#6E6890', '#5B6BE0', '#7E9E72', '#F2F1EE', '#2C2C34'];

function spawnConfetti() {
  confettiEl.innerHTML = '';
  for (let i = 0; i < 30; i++) {
    const piece = document.createElement('span');
    piece.className = 'confetti-piece';
    piece.style.left = `${6 + ((i * 37) % 89)}%`;
    piece.style.width = `${7 + (i % 3) * 3}px`;
    piece.style.height = `${12 + (i % 4) * 3}px`;
    piece.style.background = CONFETTI_COLORS[i % CONFETTI_COLORS.length];
    piece.style.animationDelay = `${(i % 10) * 0.09}s`;
    piece.style.animationDuration = `${2.4 + ((i * 13) % 10) * 0.14}s`;
    confettiEl.appendChild(piece);
  }
}

/**
 * The single post-encounter screen, shared by wins and losses. It *is* the
 * cooldown, run as two visible 5s stages (see `renderOutcomeStage`): a locked
 * stage with the CTA disabled, then a ready stage where tapping skips the rest;
 * either way it auto-advances at the end and the camera returns ready.
 */
function showOutcome(kind: 'caught' | 'escaped', score?: CatchScore) {
  if (kind === 'caught' && score) {
    catchUi.classList.remove('is-escape');
    catchPoints.innerHTML = `<span class="gf-foil-text">+${score.total}</span>`;
    const rows: Array<[string, number]> = [[`${activeTarget.name} caught`, score.base]];
    if (score.accuracy > 0) rows.push([score.accuracy === 50 ? 'Bullseye' : 'Close hit', score.accuracy]);
    if (score.firstThrow > 0) rows.push(['First throw', score.firstThrow]);
    if (score.speed > 0) rows.push([`⚡ ${game.speedLabel}`, score.speed]);
    catchBreakdown.innerHTML = rows
      .map(([label, pts]) => `<div class="break-row"><span>${label}</span><span class="break-pts">+${pts}</span></div>`)
      .join('');
    spawnConfetti();
  } else {
    // escape "progress mirror": same card shape as a win — headline, divider, the
    // hunt's real progress, then a nudge — so a loss never reads as an empty card.
    catchUi.classList.add('is-escape');
    catchPoints.innerHTML = `${activeTarget.emoji}\u{1F4A8}`;
    const hiding = game.totalBunnies - game.caught;
    catchBreakdown.innerHTML =
      `<div class="escape-line">It got away!</div>` +
      `<hr class="escape-divider" />` +
      `<div class="break-row"><span>Still hiding</span><span class="break-pts esc-hiding">${hiding} ${activeTarget.emoji}</span></div>` +
      `<div class="break-row"><span>Caught so far</span><span class="break-pts">${game.caught} / ${game.totalBunnies}</span></div>` +
      `<div class="escape-sub">No worries — plenty more out there.</div>`;
    confettiEl.innerHTML = '';
  }
  catchUi.classList.remove('hidden');
  cooldownStage = null; // force the first render to start the ring drain
  renderOutcomeStage(); // seed the button/timer before the first tick
  cooldownInterval = setInterval(renderOutcomeStage, 100);
}

/**
 * (Re)start the circular timer's drain as a CSS animation. The browser
 * interpolates `--p` (1→0) at 60fps — far smoother than stepping it from JS.
 * The negative delay starts the animation partway through so the ring stays in
 * sync with the clock even if this fires slightly after a stage boundary.
 */
function startCooldownDrain(fullMs: number, stageMsLeft: number) {
  cooldownEl.style.animation = 'none';
  void cooldownEl.offsetWidth; // reflow so re-adding the animation restarts it
  cooldownEl.style.animation = `gf-cooldown-drain ${fullMs}ms linear ${-(fullMs - stageMsLeft)}ms forwards`;
}

/**
 * Drive the two-stage CTA + timer from the game clock. Runs on a coarse poll for
 * the seconds text + button state; the ring itself animates in CSS (started here
 * only when a stage begins), so this poll never touches `--p`.
 */
function renderOutcomeStage() {
  const { stage, secondsLeft, stageMsLeft } = game.outcomeProgress(now());
  if (stage === 'done') {
    advanceFromOutcome(); // auto-return to the camera once the ready window ends
    return;
  }
  if (stage !== cooldownStage) {
    cooldownStage = stage;
    startCooldownDrain(stage === 'locked' ? LOCK_MS : READY_MS, stageMsLeft);
  }
  const locked = stage === 'locked';
  catchNext.disabled = locked;
  catchNext.classList.toggle('is-locked', locked);
  catchNext.textContent = locked ? 'Get ready…' : 'Keep hunting!';
  cooldownEl.classList.toggle('locked', locked);
  cooldownSecs.textContent = String(secondsLeft);
}

/** Leave the outcome screen → next hunt or results. Used by the CTA and the auto-advance. */
function advanceFromOutcome() {
  if (cooldownInterval !== null) clearInterval(cooldownInterval);
  cooldownInterval = null;
  cooldownStage = null;
  cooldownEl.style.animation = 'none'; // don't let the drain linger into the next encounter
  catchNext.disabled = false; // never leave the shared button stuck disabled
  catchUi.classList.add('hidden');
  game.continueAfterCatch();
  if (game.phase === 'results') void gotoResults();
  else resumeHunting();
}

catchNext.addEventListener('click', advanceFromOutcome);

dismissBtn.addEventListener('click', () => {
  catchRotation.revert(); // false positive — keep the same game type next time
  game.dismissFalsePositive(now());
  exitThrowPhase();
  resumeHunting();
});

restartBtn.addEventListener('click', () => {
  if (game.phase !== 'throwing' || activeKind !== 'throw') return;
  if (consumeThrow()) return; // restart costs a throw; the last one forfeits the bunny
  throwGame.reArm(); // basket still on screen — just reset the aim for the next throw
  swipeHint.textContent = 'Pull back & release to throw';
});

async function gotoResults() {
  loop.stop();
  exitThrowPhase();
  hud.hide();
  freeze.classList.add('hidden');
  catchUi.classList.add('hidden');
  const trophies = await listTrophies();
  showResults({
    caught: game.caught,
    total: game.totalBunnies,
    totals: game.totals,
    trophies,
    targetNamePlural: activeTarget.namePlural,
    onNewHunt: () => location.reload(),
  });
}

// HUD timer tick + expiry watcher + live inference-rate badge
setInterval(() => {
  if (game.phase === 'hunting') {
    updateHud();
    scanFps.textContent = stats.fps > 0 ? `${stats.fps.toFixed(1)} fps` : '– fps';
    if (game.checkTimer(now())) void gotoResults();
  } else if (game.phase === 'throwing') {
    updateMeter();
  }
}, 250);

const setup = initSetupScreen(async (cfg) => {
  try {
    setup.setLoading('Requesting camera…', null);
    await startCamera(video);
    setProgressHandler((pct) => setup.setLoading('Downloading model…', pct));
    setup.setLoading('Loading model…', 0);
    const model = findModel(DEFAULT_MODEL_ID);
    await initDetector(model.id, dtype);
    stats.device = `wasm/${dtype ?? model.dtype}`;
    await clearTrophies(); // fresh hunt, fresh gallery
    activeTarget = findTarget(cfg.targetLabel);
    dismissBtn.textContent = `Not a ${activeTarget.name.toLowerCase()}?`;
    overlay.setTarget(activeTarget.label);
    game.startHunt(cfg, now());
    setup.hide();
    if (dev) {
      statsEl.classList.remove('hidden');
      thresholdLabel.classList.remove('hidden');
    }
    hud.show();
    updateHud();
    overlay.start();
    loop.start();
  } catch (e) {
    console.error(e);
    setup.showError(`Failed: ${e instanceof Error ? e.message : e}`);
  }
});

initHowToPlay();
