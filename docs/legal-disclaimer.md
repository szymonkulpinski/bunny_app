# Legal disclaimer — archived (not currently in the app)

Status: **Removed from the live app** (was Variant B, the subtle line on the setup
screen). Archived here so the wording, the research, and the re-implementation
steps aren't lost.

> **Note on deployment:** this file lives under `docs/` and is **not** deployed.
> `make deploy` runs `vite build` (output → `app/dist`) then `wrangler deploy`,
> and `app/wrangler.jsonc` ships only `./dist`. Files under repo-root `docs/`
> are never part of the Vite build. (Only files in `app/public/**` get copied
> into `dist`.)

## When to put it back

Re-enable the disclaimer **before / when the CV model that detects the real Lindt
gold bunny ships.** Right now the model isn't in the app, so the disclaimer is
premature. Once the app functionally targets the real branded product, the
disclaimer should be visible on the first screen the user sees.

## Wording

**Full** (use in an About screen / modal — e.g. Variant A or C):

> Bunny Hunt is an independent, non-commercial fan project, made for fun. It is
> not affiliated with, endorsed by, or sponsored by Lindt & Sprüngli AG. Any
> trademarks are the property of their respective owners.

**Short** (the line that was shipped as Variant B):

> An independent fan project — not affiliated with or endorsed by Lindt &
> Sprüngli AG. Trademarks belong to their owners.

## Legal context (from research)

- A disclaimer does **not** by itself cure infringement. It reduces consumer
  **confusion** and demonstrates **good faith** under *nominative fair use*
  (using someone's mark only as needed to identify their product, without
  implying endorsement).
- It must be **visibly obvious**, not buried in small print "for the lawyers to
  find." This is the main reason to consider Variant A or C over the quiet
  Variant B once the model ships.
- The wording above is the standard, battle-tested pattern (used by many fan
  projects: theShowBase, Hundo Hunter, the Aero `TRADEMARKS.md`, etc.).
- The project **name** "Bunny Hunt" is generic and low risk. The real exposure is
  **trade dress**: using the actual Lindt product photo and the
  gold-foil-wrap + red-ribbon + bell look. A gold/red *app UI palette* alone is
  low risk (color marks protect gold-on-a-chocolate-bunny, not a gold UI), but it
  contributes to the overall "is this official?" impression.

## How to re-implement (Variant B — the subtle line)

All three placement options were prototyped in
[`app/mockups/disclaimer.html`](../app/mockups/disclaimer.html) — open it in a
browser to compare:

- **A** — short line + tappable "About & legal" modal (most balanced; recommended
  once the model ships, since it's both visible and clean)
- **B** — subtle bottom line only (what was shipped, restored below)
- **C** — prominent gold callout box

To restore **Variant B**:

1. In `app/index.html`, add this as the **last child of `#setup-screen`** (right
   after the closing `</div>` of `#setup-footer`):

   ```html
   <p id="legal-note">An independent fan project — not affiliated with or endorsed by Lindt &amp; Sprüngli AG. Trademarks belong to their owners.</p>
   ```

2. In `app/src/style.css`, add this rule right after the `#load-note` rule:

   ```css
   #legal-note { font-size: 12px; color: rgba(62, 38, 20, 0.55); margin: 14px 0 0; text-align: center; line-height: 1.5; }
   ```

For Variant A or C, copy the corresponding markup/CSS (and, for A, the
`.about-overlay` modal + a small open/close handler) from
`app/mockups/disclaimer.html`.

## Pre-launch trade-dress checklist (before the model ships)

- [ ] Hero / in-game bunny art is **our own**, not the real Lindt product photo,
      and visually distinct from it.
- [ ] Keep the gold/red palette, but avoid replicating the specific
      gold-foil-wrap + red ribbon + bell combination.
- [ ] CV model trained only on **our own** images of the bunnies.
- [ ] Disclaimer renders on the first screen the user sees (consider the more
      visible Variant A/C rather than the quiet Variant B).
