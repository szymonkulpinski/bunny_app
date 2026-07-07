// Single source of truth for the huntable target class.
//
// The RF-DETR Nano model emits all 80 COCO labels every frame; the game filters
// to one. This module owns the label strings, their display copy, and the
// curated-vs-full split the setup picker renders. Both main.ts and overlay.ts
// resolve the active target through here instead of hard-coding 'person'.

export interface TargetClass {
  /** COCO id string the model emits, e.g. 'person', 'cell phone'. */
  label: string;
  /** Display singular, e.g. 'Human'. */
  name: string;
  /** Display plural, lowercase, e.g. 'humans' — used in HUD/results copy. */
  namePlural: string;
  emoji: string;
  /** Shown in the picker but unselectable (Bunny, until the custom model lands). */
  locked?: boolean;
}

export const DEFAULT_TARGET_LABEL = 'person';

// Full COCO-80 label order (matches the model's id2label).
const COCO_80 = [
  'person', 'bicycle', 'car', 'motorcycle', 'airplane', 'bus', 'train', 'truck',
  'boat', 'traffic light', 'fire hydrant', 'stop sign', 'parking meter', 'bench',
  'bird', 'cat', 'dog', 'horse', 'sheep', 'cow', 'elephant', 'bear', 'zebra',
  'giraffe', 'backpack', 'umbrella', 'handbag', 'tie', 'suitcase', 'frisbee',
  'skis', 'snowboard', 'sports ball', 'kite', 'baseball bat', 'baseball glove',
  'skateboard', 'surfboard', 'tennis racket', 'bottle', 'wine glass', 'cup',
  'fork', 'knife', 'spoon', 'bowl', 'banana', 'apple', 'sandwich', 'orange',
  'broccoli', 'carrot', 'hot dog', 'pizza', 'donut', 'cake', 'chair', 'couch',
  'potted plant', 'bed', 'dining table', 'toilet', 'tv', 'laptop', 'mouse',
  'remote', 'keyboard', 'cell phone', 'microwave', 'oven', 'toaster', 'sink',
  'refrigerator', 'book', 'clock', 'vase', 'scissors', 'teddy bear', 'toothbrush',
];

// Party-reliable picks (spec: coco-classes.md), Human first. These detect well
// indoors at ~1 FPS and surface at the top of the picker.
const CURATED_LABELS = [
  'person', 'teddy bear', 'book', 'cup', 'bottle', 'wine glass', 'chair',
  'couch', 'laptop', 'cell phone', 'tv', 'potted plant', 'vase', 'bowl',
  'clock', 'remote', 'keyboard',
];

const EMOJI: Record<string, string> = {
  person: '🧑', bicycle: '🚲', car: '🚗', motorcycle: '🏍️', airplane: '✈️',
  bus: '🚌', train: '🚆', truck: '🚚', boat: '⛵', 'traffic light': '🚦',
  'fire hydrant': '🧯', 'stop sign': '🛑', 'parking meter': '🅿️', bench: '🪑',
  bird: '🐦', cat: '🐱', dog: '🐶', horse: '🐴', sheep: '🐑', cow: '🐮',
  elephant: '🐘', bear: '🐻', zebra: '🦓', giraffe: '🦒', backpack: '🎒',
  umbrella: '☂️', handbag: '👜', tie: '👔', suitcase: '🧳', frisbee: '🥏',
  skis: '🎿', snowboard: '🏂', 'sports ball': '⚽', kite: '🪁',
  'baseball bat': '🏏', 'baseball glove': '🧤', skateboard: '🛹', surfboard: '🏄',
  'tennis racket': '🎾', bottle: '🍾', 'wine glass': '🍷', cup: '☕', fork: '🍴',
  knife: '🔪', spoon: '🥄', bowl: '🥣', banana: '🍌', apple: '🍎',
  sandwich: '🥪', orange: '🍊', broccoli: '🥦', carrot: '🥕', 'hot dog': '🌭',
  pizza: '🍕', donut: '🍩', cake: '🍰', chair: '🪑', couch: '🛋️',
  'potted plant': '🪴', bed: '🛏️', 'dining table': '🍽️', toilet: '🚽', tv: '📺',
  laptop: '💻', mouse: '🖱️', remote: '🎛️', keyboard: '⌨️', 'cell phone': '📱',
  microwave: '📟', oven: '🍳', toaster: '🍞', sink: '🚰', refrigerator: '🧊',
  book: '📖', clock: '⏰', vase: '🏺', scissors: '✂️', 'teddy bear': '🧸',
  toothbrush: '🪥',
};

// Overrides where the display name isn't just the title-cased label.
const DISPLAY_NAME: Record<string, string> = { person: 'Human', tv: 'TV' };
const PLURAL: Record<string, string> = { person: 'humans' };

const titleCase = (label: string) => label.charAt(0).toUpperCase() + label.slice(1);

function pluralize(label: string): string {
  if (/(s|sh|ch|x)$/.test(label)) return `${label}es`;
  if (/[^aeiou]y$/.test(label)) return `${label.slice(0, -1)}ies`;
  return `${label}s`;
}

function makeTarget(label: string): TargetClass {
  return {
    label,
    name: DISPLAY_NAME[label] ?? titleCase(label),
    namePlural: PLURAL[label] ?? pluralize(label),
    emoji: EMOJI[label] ?? '🎯',
  };
}

export const BUNNY: TargetClass = {
  label: 'bunny',
  name: 'Bunny',
  namePlural: 'bunnies',
  emoji: '🐰',
  locked: true,
};

export const CURATED: TargetClass[] = CURATED_LABELS.map(makeTarget);
export const MORE: TargetClass[] = COCO_80.filter((l) => !CURATED_LABELS.includes(l)).map(makeTarget);

const ALL = [BUNNY, ...CURATED, ...MORE];

/** Resolve a label to its target, falling back to the default so a bad value never crashes the loop. */
export function findTarget(label: string): TargetClass {
  return ALL.find((t) => t.label === label) ?? makeTarget(DEFAULT_TARGET_LABEL);
}
