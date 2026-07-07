# Spec — Game Modes on the Same Detection Engine

Date: 2026-06-13
Status: spec / brainstorm; Mode 1 approved as first build.

## Premise

The detection pipeline is a generic 80-class COCO object detector (see
`coco-classes.md`). The whole game layer hangs off **one constant**
(`TARGET_LABEL = 'person'`). Make the target configurable and the **existing
freeze-and-throw catch loop powers many games** — no new detection work, and it all
ships before the custom bunny model exists.

This doc lists candidate modes and the minimal path to the first one.

## Modes

### 1. Pick-your-prey (single-class hunt) — **build first**
The current Bunny Hunt loop, but the player chooses the target on the setup screen
(Bunny / Teddy / Cup / Bottle / …). Smallest possible change; everything else
(freeze, throw, score, gallery, results) is untouched. This is the foundation the
other modes build on.

### 2. Scavenger Bingo (multi-class)
A small grid/list of *different* classes — catch one of each (a book, a cup, a
chair, a laptop…). First to clear the card wins. The active target rotates through
the remaining cells; the catch loop is unchanged.

### 3. Safari / Dex (collection)
Open-ended: roam and "capture" as many **distinct** classes as you can into a
collection grid, with **rarity** (common: chair, cup; rare/comedic: elephant,
surfboard — practically impossible indoors). Time-boxed. Leans on the trophy
gallery that already exists.

### 4. Time Attack
60 seconds, one class — catch as many as possible (how many cups in the kitchen?).
Pure reuse of the loop + timer; results show a count instead of a 0/N.

### 5. Hot / Cold I-Spy
One player secretly picks a class; others hunt it. The existing "getting warm"
low-confidence shimmer already provides the warmer/colder feel.

## Open design decisions (resolve before multi-mode)

- **Basket metaphor for non-bunny targets.** "Throw a basket at a cup" is a little
  odd. Either keep the basket as a playful universal constant, or shift the verb per
  target ("tag" / "snap"). Decide before Bingo/Safari, where many object types mix.
- **Curated shortlist vs. free choice.** Recommend the curated party-reliable list
  from `coco-classes.md`; free choice over all 80 frustrates indoor players.
- **Generalize copy.** Strings that hard-code "bunny/bunnies" (HUD basket counter,
  results "8/8 bunnies", catch breakdown "Bunny caught") need to read for any
  target — e.g. "8/8 found" or templated by target name.

## Minimal implementation path — Mode 1

1. **Single source for the target.** Promote `TARGET_LABEL` to one shared config
   value consumed by both `app/src/main.ts` (currently `:14`, used at `:87` and
   `:109`) and `app/src/overlay.ts` (currently `:14`, used at `:88`), removing the
   duplicated constant.
2. **Carry the choice through setup.** Extend `SetupChoice` in
   `app/src/screens.ts` with `targetLabel`; `initSetupScreen` reads the picker and
   passes it in `onStart`.
3. **Picker UI.** Add a target-class picker to the setup screen
   (`app/index.html` + `app/src/style.css`), sourced from the party-reliable
   shortlist. This **shares the setup screen with the "How to play" strip**
   (`how-to-play.md`) — coordinate vertical order.
4. **Generalize copy.** Replace hard-coded "bunny/bunnies" in `hud.ts` /
   `screens.ts` / `main.ts` with the chosen target's name (or a neutral "found").
5. **Keep the catch loop and scoring untouched** — only the filtered label and the
   display copy change.

Later modes (Bingo, Safari, Time Attack, I-Spy) all build on this same
config seam.

## Verification (Mode 1)

- Pick `cup` (or `teddy bear`) on setup, run the full loop on a phone: scan →
  freeze on that object → throw → catch → results; HUD counter and results copy
  read correctly for the chosen target.
- Default path (bunny/`person`) is unchanged.
- Vitest specs (`game.test.ts`, `screens.test.ts`, `hud.test.ts`) still pass.
