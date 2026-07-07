export type Phase = 'setup' | 'hunting' | 'throwing' | 'caught' | 'escaped' | 'results';

export interface HuntConfig {
  totalBunnies: number;
  timerMs: number | null;
}

export interface CatchScore {
  base: number;
  accuracy: number;
  firstThrow: number;
  speed: number;
  total: number;
}

export const MAX_THROWS = 3;
// The post-encounter cooldown runs in two visible 5s stages on the outcome screen:
// LOCK (button disabled, enforced wait) then READY (button live, tap-to-skip or auto-advance).
export const LOCK_MS = 5_000;
export const READY_MS = 5_000;
export const CATCH_COOLDOWN_MS = LOCK_MS + READY_MS;
export const ESCAPE_COOLDOWN_MS = LOCK_MS + READY_MS;
export const SPEED_WINDOW_MS = 8_000;

export type OutcomeStage = 'locked' | 'ready' | 'done';

/** Time-from-detection bonus: faster correct throws score more. */
export function speedTier(elapsedMs: number): { pts: number; label: string } {
  if (elapsedMs <= 2_500) return { pts: 100, label: 'Lightning' };
  if (elapsedMs <= 5_000) return { pts: 60, label: 'Quick' };
  if (elapsedMs <= SPEED_WINDOW_MS) return { pts: 30, label: 'On time' };
  return { pts: 0, label: '' };
}

export type SpeedBand = 'lightning' | 'quick' | 'ontime' | 'spent';

/**
 * Live label + colour band for the throw speed-bonus meter, e.g.
 * "+100 Lightning" → "+60 Quick" → "+30 On time" → "no bonus" once spent.
 * The bonus is optional, so the spent state reads as neutral, never failure.
 */
export function speedBonusMeter(elapsedMs: number): { text: string; band: SpeedBand } {
  const { pts, label } = speedTier(elapsedMs);
  if (pts === 0) return { text: 'no bonus', band: 'spent' };
  const band: SpeedBand = label === 'Lightning' ? 'lightning' : label === 'Quick' ? 'quick' : 'ontime';
  return { text: `+${pts} ${label}`, band };
}

export class Game {
  phase: Phase = 'setup';
  caught = 0;
  throwsUsed = 0;
  totals: CatchScore = { base: 0, accuracy: 0, firstThrow: 0, speed: 0, total: 0 };
  private config: HuntConfig = { totalBunnies: 1, timerMs: null };
  private huntStart = 0;
  private pausedUntil = 0;
  private throwStartAt = 0;
  private lastSpeedLabel = '';

  get totalBunnies() {
    return this.config.totalBunnies;
  }

  get speedLabel() {
    return this.lastSpeedLabel;
  }

  /** Elapsed time since the current bunny was detected (for the countdown meter). */
  timeInThrowMs(now: number) {
    return Math.max(0, now - this.throwStartAt);
  }

  startHunt(config: HuntConfig, now: number) {
    this.config = config;
    this.phase = 'hunting';
    this.caught = 0;
    this.throwsUsed = 0;
    this.totals = { base: 0, accuracy: 0, firstThrow: 0, speed: 0, total: 0 };
    this.huntStart = now;
    this.pausedUntil = 0;
  }

  timeLeftMs(now: number): number | null {
    if (this.config.timerMs === null) return null;
    return Math.max(0, this.huntStart + this.config.timerMs - now);
  }

  canTrigger(now: number): boolean {
    return this.phase === 'hunting' && now >= this.pausedUntil;
  }

  cooldownLeftMs(now: number): number {
    return Math.max(0, this.pausedUntil - now);
  }

  /**
   * Two-stage breakdown of the outcome-screen cooldown for the UI: a locked 5s
   * (button disabled) then a ready 5s (button live, auto-advances at the end).
   * `secondsLeft` counts down within the current stage (5→0, twice). `stageMsLeft`
   * is the exact ms left in the current stage — it sizes the ring's CSS drain
   * animation so it stays clock-synced. `done` once the whole window elapses.
   */
  outcomeProgress(now: number): { stage: OutcomeStage; secondsLeft: number; stageMsLeft: number } {
    const readyAt = this.pausedUntil - READY_MS;
    if (now < readyAt) {
      const left = readyAt - now;
      return { stage: 'locked', secondsLeft: Math.ceil(left / 1000), stageMsLeft: left };
    }
    if (now < this.pausedUntil) {
      const left = this.pausedUntil - now;
      return { stage: 'ready', secondsLeft: Math.ceil(left / 1000), stageMsLeft: left };
    }
    return { stage: 'done', secondsLeft: 0, stageMsLeft: 0 };
  }

  bunnyConfirmed(now: number) {
    if (!this.canTrigger(now)) throw new Error(`cannot trigger in phase ${this.phase}`);
    this.phase = 'throwing';
    this.throwsUsed = 0;
    this.throwStartAt = now;
  }

  dismissFalsePositive(now: number) {
    this.phase = 'hunting';
    this.pausedUntil = now; // no penalty for dismissing a false detection
  }

  recordMiss(now: number): 'retry' | 'escaped' {
    this.throwsUsed++;
    if (this.throwsUsed >= MAX_THROWS) {
      this.phase = 'escaped';
      this.pausedUntil = now + ESCAPE_COOLDOWN_MS;
      return 'escaped';
    }
    return 'retry';
  }

  /** Bunny gets away from a single-attempt / timed mini-game (e.g. snare timeout). */
  escape(now: number) {
    this.phase = 'escaped';
    this.pausedUntil = now + ESCAPE_COOLDOWN_MS;
  }

  recordHit(
    accuracyRatio: number,
    now: number,
    bonuses: { accuracy?: boolean; firstThrow?: boolean; speed?: boolean } = {},
  ): CatchScore {
    this.throwsUsed++;
    const accuracy =
      bonuses.accuracy === false ? 0 : accuracyRatio <= 0.35 ? 50 : accuracyRatio <= 0.75 ? 25 : 0;
    const firstThrow = bonuses.firstThrow === false ? 0 : this.throwsUsed === 1 ? 50 : 0;
    const tier = bonuses.speed === false ? { pts: 0, label: '' } : speedTier(now - this.throwStartAt);
    this.lastSpeedLabel = tier.label;
    const score: CatchScore = {
      base: 100,
      accuracy,
      firstThrow,
      speed: tier.pts,
      total: 100 + accuracy + firstThrow + tier.pts,
    };
    this.totals.base += score.base;
    this.totals.accuracy += score.accuracy;
    this.totals.firstThrow += score.firstThrow;
    this.totals.speed += score.speed;
    this.totals.total += score.total;
    this.caught++;
    this.phase = 'caught';
    this.pausedUntil = now + CATCH_COOLDOWN_MS;
    return score;
  }

  /**
   * Leave the outcome screen (catch or escape). The outcome screen *is* the
   * cooldown, so leaving forfeits whatever's left of it — the camera returns
   * ready, with no separate in-camera lockout.
   */
  continueAfterCatch() {
    if (this.phase !== 'caught' && this.phase !== 'escaped') return;
    const finished = this.phase === 'caught' && this.caught >= this.config.totalBunnies;
    this.pausedUntil = -Infinity; // camera is catchable the instant we return
    this.phase = finished ? 'results' : 'hunting';
  }

  /** Returns true exactly when the timer expires (only fires while hunting). */
  checkTimer(now: number): boolean {
    if (this.phase !== 'hunting') return false;
    if (this.timeLeftMs(now) === 0) {
      this.phase = 'results';
      return true;
    }
    return false;
  }
}
