import { describe, expect, it } from 'vitest';
import { CATCH_ROTATION, createCatchRotation, pickCatchGame } from './catchMinigame';

describe('pickCatchGame — deterministic rotation', () => {
  it('alternates throw → snare → throw …', () => {
    expect(pickCatchGame(0)).toBe('throw');
    expect(pickCatchGame(1)).toBe('snare');
    expect(pickCatchGame(2)).toBe('throw');
    expect(pickCatchGame(3)).toBe('snare');
  });

  it('wraps by the rotation length', () => {
    expect(pickCatchGame(CATCH_ROTATION.length)).toBe(pickCatchGame(0));
    expect(pickCatchGame(CATCH_ROTATION.length + 1)).toBe(pickCatchGame(1));
  });
});

describe('createCatchRotation — dismiss keeps the same game type', () => {
  it('advances on each completed encounter', () => {
    const r = createCatchRotation();
    expect(r.next()).toBe('throw');
    expect(r.next()).toBe('snare');
    expect(r.next()).toBe('throw');
  });

  it('keeps the same game type after a dismissed false positive', () => {
    const r = createCatchRotation();
    expect(r.next()).toBe('throw'); // first encounter: throw
    r.revert(); // user taps "Not a …" — detection was wrong
    expect(r.next()).toBe('throw'); // next real encounter must still be throw (was snare before fix)
  });

  it('preserves a snare across a dismissal too', () => {
    const r = createCatchRotation();
    expect(r.next()).toBe('throw'); // encounter 0
    expect(r.next()).toBe('snare'); // encounter 1
    r.revert(); // dismiss the snare detection
    expect(r.next()).toBe('snare'); // still snare
  });
});
