# Spec — "How to Play" Walkthrough Onboarding

Date: 2026-06-13 (rewritten 2026-06-13 after the game diverged from the original 3-step strip idea)
Status: implemented.

## Context

Bunny Hunt is handed around at a party to people who've never seen it, so the setup
screen needs onboarding before the first hunt. The original spec proposed a static
3-step strip (Hide → Scan → "swipe to throw the basket"). The game has since moved
on and that copy is wrong:

- There are now **two alternating catch minigames**, not one — **Throw** (pull the
  basket back & release, ≤3 tries) and **Snare** (tap fast to cinch a loop before an
  8s timer drains). "Swipe to throw" no longer describes the mechanic.
- The hunted thing is **configurable** (any target from the picker), not always a bunny.
- A **scoring layer** exists (speed tiers, bullseye, first-throw bonuses) that nothing
  onboarded.

A static strip can't carry that, and the user wanted players to *see* each mechanic.
So the onboarding is a **swipeable walkthrough** the player opens from the setup screen,
each page showing a small looping animation of the real mechanic.

## Decision

A **"How to play" button** sits in the setup-screen dead zone (between the Timer card
and the pinned "Start Hunt" footer). Tapping it opens a **full-screen 5-page swipeable
walkthrough** in the existing Chocolate Bunny style:

1. **Hide** — "Have someone hide the targets around the room…" (critter peeks out from behind a couch).
2. **Scan** — "Sweep your phone…the closer you get, the hotter it glows, until one locks on." (reticle sweeps, warm pill escalates, detection bbox + "Found it!" on lock-on).
3. **Throw** — "Pull the basket back and release to lob it — you get three tries." (finger pulls the basket off the arc, releases, it flies a smooth parabola into the ring).
4. **Snare** — "Other targets drop a loop instead. Tap fast to cinch it…before the timer runs out." (loop cinches inward, drain bar runs down).
5. **Score** — "Be quick, hit the bullseye, and land it on the first throw…" (points count to +300 with Lightning / Bullseye / First-throw chips + confetti).

### Behaviour
- **Entry: button only.** No auto-popup, no "seen" persistence — returning players never
  see it unless they tap it.
- Horizontal **swipe** + tappable **dot indicators** + top-right **Skip ✕**. The last page's
  arrow becomes a red **"Start hunting →"** pill that closes the overlay.
- Copy uses generic **"targets"** (not "bunnies") so it fits any picker choice, in the
  playful Bunny Hunt tone. No per-target string logic.
- All animations are pure CSS (the Throw uses `offset-path`); only the Score count-up runs
  a small `requestAnimationFrame` loop while the overlay is open.

### Visual treatment
Reuse the **Chocolate Bunny** tokens/components and existing keyframes; no new colors. The
walkthrough confetti is scoped to its own `.htp-confetti-piece` / `htp-confetti-fall`
so it doesn't clobber the catch-celebration confetti.

## Implementation

| File | Change |
|---|---|
| `app/index.html` | `#howto-open` button in the setup dead zone; `#howto-overlay` (5 `.htp-page`s, dots, Skip, Next) as a sibling after `#results-screen`. |
| `app/src/style.css` | `.howto-btn`/`.howto-q`, `#howto-overlay` (`z-index:12`, safe-area insets), `.htp-*` layout, and all `htp-*` page-animation keyframes. |
| `app/src/howto.ts` | **New** `initHowToPlay()` — page nav (`render`/`goTo`), open/close, pointer swipe (mirrors `throw.ts`), Score count-up rAF, confetti generation. |
| `app/src/main.ts` | Calls `initHowToPlay()` once at startup (independent of game phase / start flow). |
| `app/src/howto.test.ts` | Unit tests: open starts on page 1, Next advances, last page swaps to "Start hunting →" and closes, dots jump, Skip closes. |

The design was prototyped and approved in `mockups/how-to-play-mockup.html`, which
remains the visual source of truth.

## Verification

- `cd app && npm test` — `howto.test.ts` plus the existing suites pass; `npm run build` is clean.
- iPhone Safari: setup shows "How to play" in the dead zone with "Start Hunt" still pinned;
  tapping opens the overlay; swipe / dots / Next walk all 5 pages with their animations;
  Skip and "Start hunting →" close back to setup; starting a hunt is unaffected.
- A first-time player can state the loop after reading: scan → freeze → (pull-back throw **or**
  tap-cinch snare) → bonus points.
