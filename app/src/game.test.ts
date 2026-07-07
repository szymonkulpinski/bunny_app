import { describe, expect, it } from 'vitest';
import {
  CATCH_COOLDOWN_MS,
  ESCAPE_COOLDOWN_MS,
  Game,
  speedBonusMeter,
  speedTier,
} from './game';

const start = (g: Game, total = 8, timerMs: number | null = null) =>
  g.startHunt({ totalBunnies: total, timerMs }, 1_000);

describe('Game', () => {
  it('starts in setup and enters hunting on startHunt', () => {
    const g = new Game();
    expect(g.phase).toBe('setup');
    start(g);
    expect(g.phase).toBe('hunting');
    expect(g.caught).toBe(0);
    expect(g.totals.total).toBe(0);
    expect(g.canTrigger(1_000)).toBe(true);
  });

  it('moves to throwing when a bunny is confirmed', () => {
    const g = new Game();
    start(g);
    g.bunnyConfirmed(2_000);
    expect(g.phase).toBe('throwing');
    expect(g.throwsUsed).toBe(0);
    expect(g.canTrigger(2_000)).toBe(false);
  });

  it('allows retry on first two misses, escapes on the third into the escape outcome screen', () => {
    const g = new Game();
    start(g);
    g.bunnyConfirmed(2_000);
    expect(g.recordMiss(2_100)).toBe('retry');
    expect(g.recordMiss(2_200)).toBe('retry');
    expect(g.recordMiss(2_300)).toBe('escaped');
    expect(g.phase).toBe('escaped');
    // the cooldown lives on the outcome screen, not the camera
    expect(g.cooldownLeftMs(2_300)).toBe(ESCAPE_COOLDOWN_MS);
    expect(g.cooldownLeftMs(2_300 + ESCAPE_COOLDOWN_MS)).toBe(0);
    // leaving the screen returns to a ready camera — no second lockout
    g.continueAfterCatch();
    expect(g.phase).toBe('hunting');
    expect(g.canTrigger(2_300)).toBe(true);
  });

  it('escapes a single-attempt mini-game into the escape outcome screen', () => {
    const g = new Game();
    start(g);
    g.bunnyConfirmed(2_000);
    g.escape(2_300);
    expect(g.phase).toBe('escaped');
    expect(g.cooldownLeftMs(2_300)).toBe(ESCAPE_COOLDOWN_MS);
    g.continueAfterCatch();
    expect(g.phase).toBe('hunting');
    expect(g.canTrigger(2_300)).toBe(true);
  });

  it('scores a bullseye first-throw catch with a Lightning speed bonus', () => {
    const g = new Game();
    start(g);
    g.bunnyConfirmed(2_000);
    const s = g.recordHit(0.2, 2_500); // caught 0.5s after detection → Lightning +100
    expect(s).toEqual({ base: 100, accuracy: 50, firstThrow: 50, speed: 100, total: 300 });
    expect(g.caught).toBe(1);
    expect(g.phase).toBe('caught');
    expect(g.totals.total).toBe(300);
  });

  it('omits accuracy and first-throw bonuses when disabled (snare catch)', () => {
    const g = new Game();
    start(g);
    g.bunnyConfirmed(2_000);
    const s = g.recordHit(0.2, 2_500, { accuracy: false, firstThrow: false }); // 0.5s → Lightning
    expect(s.accuracy).toBe(0);
    expect(s.firstThrow).toBe(0);
    expect(s).toEqual({ base: 100, accuracy: 0, firstThrow: 0, speed: 100, total: 200 });
  });

  it('scores accuracy tiers: ≤0.35 → 50, ≤0.75 → 25, else 0', () => {
    const cases: Array<[number, number]> = [
      [0.35, 50],
      [0.5, 25],
      [0.75, 25],
      [0.9, 0],
    ];
    for (const [ratio, pts] of cases) {
      const g = new Game();
      start(g);
      g.bunnyConfirmed(2_000);
      expect(g.recordHit(ratio, 2_500).accuracy).toBe(pts);
    }
  });

  it('gives no first-throw bonus on the second throw', () => {
    const g = new Game();
    start(g);
    g.bunnyConfirmed(2_000);
    g.recordMiss(2_100);
    expect(g.recordHit(0.9, 2_200)).toEqual({
      base: 100,
      accuracy: 0,
      firstThrow: 0,
      speed: 100, // caught 0.2s after detection → Lightning
      total: 200,
    });
  });

  it('holds the post-catch cooldown on the outcome screen, then returns ready', () => {
    const g = new Game();
    start(g);
    g.bunnyConfirmed(2_000);
    g.recordHit(0.9, 5_000);
    expect(g.phase).toBe('caught');
    // cooldown counts down on the caught screen, not in the camera
    expect(g.cooldownLeftMs(5_000)).toBe(CATCH_COOLDOWN_MS);
    expect(g.cooldownLeftMs(5_000 + CATCH_COOLDOWN_MS)).toBe(0);
    // leaving forfeits any remainder — camera is catchable immediately
    g.continueAfterCatch();
    expect(g.phase).toBe('hunting');
    expect(g.canTrigger(5_001)).toBe(true);
  });

  it('splits the outcome cooldown into a locked 5s then a ready 5s', () => {
    const g = new Game();
    start(g);
    g.bunnyConfirmed(2_000);
    g.recordHit(0.9, 5_000); // pausedUntil = 15_000; readyAt = 10_000
    expect(g.outcomeProgress(5_000)).toEqual({ stage: 'locked', secondsLeft: 5, stageMsLeft: 5_000 });
    expect(g.outcomeProgress(9_900).stage).toBe('locked'); // still locked just before the flip
    expect(g.outcomeProgress(10_000)).toEqual({ stage: 'ready', secondsLeft: 5, stageMsLeft: 5_000 }); // resets to a full 5s
    expect(g.outcomeProgress(14_999).stage).toBe('ready');
    expect(g.outcomeProgress(15_000).stage).toBe('done');
  });

  it('reports a continuous, clock-synced stageMsLeft to keep the timer ring smooth', () => {
    const g = new Game();
    start(g);
    g.bunnyConfirmed(2_000);
    g.recordHit(0.9, 5_000); // pausedUntil = 15_000; readyAt = 10_000
    // stageMsLeft decreases linearly with the clock within the locked stage…
    expect(g.outcomeProgress(5_000).stageMsLeft).toBe(5_000);
    expect(g.outcomeProgress(7_500)).toEqual({ stage: 'locked', secondsLeft: 3, stageMsLeft: 2_500 });
    expect(g.outcomeProgress(9_999).stageMsLeft).toBe(1);
    // …then resets to a full window at the ready flip and drains again
    expect(g.outcomeProgress(10_000).stageMsLeft).toBe(5_000);
    expect(g.outcomeProgress(12_500)).toEqual({ stage: 'ready', secondsLeft: 3, stageMsLeft: 2_500 });
    expect(g.outcomeProgress(15_000)).toEqual({ stage: 'done', secondsLeft: 0, stageMsLeft: 0 });
  });

  it('ends in results after the last bunny is celebrated', () => {
    const g = new Game();
    start(g, 1);
    g.bunnyConfirmed(2_000);
    g.recordHit(0.2, 5_000);
    expect(g.phase).toBe('caught');
    g.continueAfterCatch();
    expect(g.phase).toBe('results');
  });

  it('resumes hunting immediately with no cooldown after dismissing a false positive', () => {
    const g = new Game();
    start(g);
    g.bunnyConfirmed(2_000);
    g.dismissFalsePositive(3_000);
    expect(g.phase).toBe('hunting');
    expect(g.canTrigger(3_000)).toBe(true);
  });

  it('tracks the timer and expires into results', () => {
    const g = new Game();
    start(g, 8, 600_000);
    expect(g.timeLeftMs(1_000)).toBe(600_000);
    expect(g.timeLeftMs(301_000)).toBe(300_000);
    expect(g.checkTimer(301_000)).toBe(false);
    expect(g.checkTimer(601_000)).toBe(true);
    expect(g.phase).toBe('results');
  });

  it('reports no time limit when the timer is off', () => {
    const g = new Game();
    start(g);
    expect(g.timeLeftMs(99_999)).toBeNull();
    expect(g.checkTimer(99_999_999)).toBe(false);
  });

  it('does not expire the timer mid-throw', () => {
    const g = new Game();
    start(g, 8, 60_000);
    g.bunnyConfirmed(2_000);
    expect(g.checkTimer(120_000)).toBe(false);
    expect(g.phase).toBe('throwing');
  });

  it('adds the speed bonus measured from detection to catch', () => {
    const g = new Game();
    start(g);
    g.bunnyConfirmed(2_000);
    const s = g.recordHit(0.2, 2_000 + 3_000); // 3s → Quick +60
    expect(s.speed).toBe(60);
    expect(g.speedLabel).toBe('Quick');
    expect(s.total).toBe(100 + 50 + 50 + 0 + 60);
  });
});

describe('speedTier', () => {
  it('tiers by elapsed time, then nothing', () => {
    expect(speedTier(0)).toEqual({ pts: 100, label: 'Lightning' });
    expect(speedTier(2_500)).toEqual({ pts: 100, label: 'Lightning' });
    expect(speedTier(2_501)).toEqual({ pts: 60, label: 'Quick' });
    expect(speedTier(5_000)).toEqual({ pts: 60, label: 'Quick' });
    expect(speedTier(5_001)).toEqual({ pts: 30, label: 'On time' });
    expect(speedTier(8_000)).toEqual({ pts: 30, label: 'On time' });
    expect(speedTier(8_001)).toEqual({ pts: 0, label: '' });
  });
});

describe('speedBonusMeter', () => {
  it('labels the live throw bonus and colour band per tier', () => {
    expect(speedBonusMeter(0)).toEqual({ text: '+100 Lightning', band: 'lightning' });
    expect(speedBonusMeter(2_500)).toEqual({ text: '+100 Lightning', band: 'lightning' });
    expect(speedBonusMeter(2_501)).toEqual({ text: '+60 Quick', band: 'quick' });
    expect(speedBonusMeter(5_000)).toEqual({ text: '+60 Quick', band: 'quick' });
    expect(speedBonusMeter(5_001)).toEqual({ text: '+30 On time', band: 'ontime' });
    expect(speedBonusMeter(8_000)).toEqual({ text: '+30 On time', band: 'ontime' });
    expect(speedBonusMeter(8_001)).toEqual({ text: 'no bonus', band: 'spent' });
  });
});
