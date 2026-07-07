import type { Box, Vec, Zone } from './throwPhysics';

/** What a catch mini-game is handed when a bunny is confirmed. */
export interface CatchTarget {
  box: Box;
  zone: Zone;
}

/** Kinds of catch mini-game, in rotation order. */
export const CATCH_ROTATION = ['throw', 'snare'] as const;
export type CatchKind = (typeof CATCH_ROTATION)[number];

/** Terminal result of one catch attempt, fed back to the game/scoring/trophy flow. */
export interface CatchOutcome {
  hit: boolean;
  /** 0 = perfect (bullseye / instant cinch) … 1 = barely. Drives bonus scoring. */
  accuracyRatio: number;
  /** Where to composite the catch marker on the trophy photo (canvas px). */
  landing: Vec;
  kind: CatchKind;
}

/** Common contract: only one mini-game is active at a time on the shared canvas. */
export interface CatchMinigame {
  start(target: CatchTarget): void;
  stop(): void;
}

/**
 * Deterministic rotation: encounter 0 → throw, 1 → snare, 2 → throw, …
 * Frequency is controlled by editing/repeating entries in CATCH_ROTATION
 * (e.g. ['throw','throw','snare'] makes the throw twice as common).
 */
export function pickCatchGame(encounterIndex: number): CatchKind {
  return CATCH_ROTATION[encounterIndex % CATCH_ROTATION.length];
}

/**
 * Stateful cursor over CATCH_ROTATION. Each real encounter calls next(); a
 * detection dismissed as a false positive ("Not a …") calls revert() so the
 * next real encounter keeps the same game type instead of flipping to the other.
 */
export function createCatchRotation(startIndex = 0) {
  let index = startIndex;
  return {
    /** Pick this encounter's game and advance the rotation. */
    next(): CatchKind {
      const kind = pickCatchGame(index);
      index++;
      return kind;
    },
    /** Undo the last next() — the encounter turned out to be a false positive. */
    revert(): void {
      if (index > 0) index--;
    },
    /** Current cursor position (inspection/tests). */
    peekIndex(): number {
      return index;
    },
  };
}
