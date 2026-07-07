# Spec — COCO Classes the Model Can Detect (reference)

Date: 2026-06-13
Status: reference doc; grounds `game-modes.md`.

## The unlock

The game is tied to a single target only by one constant:

```
TARGET_LABEL = 'person'   // app/src/main.ts:14  and  app/src/overlay.ts:14
```

The detection model is **`onnx-community/rfdetr_nano-ONNX`** (RF-DETR Nano, trained
on **COCO**). It already emits all 80 COCO labels on every frame — the app simply
**filters** the output down to `person`. Changing the target, or letting the player
choose it, is therefore cheap: swap/parameterize that constant (see `game-modes.md`
for the implementation seam). This doc is the menu of what's available.

> Today `person` is the v1 stand-in until the custom bunny model is trained.
> Hunting **objects** instead of people is also nicer for playtesting — throwing a
> basket at a teddy bear is less awkward than throwing one at your guests.

## Full COCO 80 class list

person · bicycle · car · motorcycle · airplane · bus · train · truck · boat ·
traffic light · fire hydrant · stop sign · parking meter · bench · bird · cat ·
dog · horse · sheep · cow · elephant · bear · zebra · giraffe · backpack ·
umbrella · handbag · tie · suitcase · frisbee · skis · snowboard · sports ball ·
kite · baseball bat · baseball glove · skateboard · surfboard · tennis racket ·
bottle · wine glass · cup · fork · knife · spoon · bowl · banana · apple ·
sandwich · orange · broccoli · carrot · hot dog · pizza · donut · cake · chair ·
couch · potted plant · bed · dining table · toilet · tv · laptop · mouse · remote ·
keyboard · cell phone · microwave · oven · toaster · sink · refrigerator · book ·
clock · vase · scissors · teddy bear · toothbrush

(Exact label strings come from the model's `id2label`; the transformers.js pipeline
returns them in `detection.label`.)

## Party-reliable shortlist (recommended for a target picker)

Indoors, common, reasonably sized, and detects well at the app's ~1 FPS:

- **teddy bear** — thematically perfect (cute, a natural "catch" target)
- **book**
- **cup**
- **bottle**
- **wine glass**
- **chair**
- **couch**
- **laptop**
- **cell phone**
- **tv**
- **potted plant**
- **vase**
- **bowl**
- **clock**
- **remote**
- **keyboard**
- **person** (keep as an option / current default)

## Avoid exposing raw (unreliable indoors)

- **Too small** at phone-camera + ~1 FPS: fork, knife, spoon, mouse, toothbrush,
  scissors, cell-phone-at-distance.
- **Rarely indoors:** all vehicles (car, bus, train…), most animals (elephant,
  zebra, giraffe…), outdoor objects (traffic light, fire hydrant, stop sign,
  bench), sports gear (skis, surfboard…).

These aren't useless — they're the basis of a **comedic rarity mechanic** (a
"capture an elephant indoors" you'll essentially never complete). See the Safari
mode in `game-modes.md`.

## Practical notes for picking targets

- **Detection confidence varies by class.** `person` is robust; validate any new
  default class on a real phone before shipping it as the headline mode.
- **Curate, don't dump.** Offer the shortlist above rather than all 80 — most of
  the long tail just frustrates indoor players.
- **One source of truth.** When the picker lands, the chosen class should flow from
  a single config value into both `main.ts` and `overlay.ts` (today they each
  hard-code `'person'`).
