/**
 * How much every measure counts for every question: logistic regressions, fitted on 150 people in freely licensed photos, by day and
 * by lamp light. They belong to the words in words.py: change those, and these must be fitted again. A sum above 0 is a yes.
 */
import type { Word } from './words.ts';

/** What the pixels say, beside the words. The last three are a colour's (CIE Lab). */
export type Seen = 'onHead' | 'onEyes' | 'hairLow' | 'uneven' | 'forearms' | 'shins' | 'lightness' | 'redness' | 'yellowness';
export type Rule = { bias: number } & Partial<Record<Word | Seen, number>>;

export const RULES = {
  hat: { bias: -2.83, cap: 0.653, beanie: 0.41, otherHat: 0.827, onHead: 2.49 },
  knownHat: { bias: 0.05, cap: 0.957, beanie: 0.44, otherHat: -1.454, onHead: 2.207 },
  beanie: { bias: 0.69, cap: -0.663, beanie: 0.695 },
  glasses: { bias: -1.87, glasses: 1.281, onEyes: 0.78 },
  beard: { bias: -0.66, beard: 0.906, man: 0.177 },
  skirt: { bias: -0.88, skirt: 0.809 },
  /** Only where the pixels show two cloths (layers in measure.ts). Set by hand on 285 pictures, not fitted. */
  open: { bias: 1.28, open: 1, uneven: -5 },
  child: { bias: -1.92, child: 0.827, childFace: 0.915 },
  longHair: { bias: -0.49, longHair: 0.898, hairLow: 2.836 },
  longSleeves: { bias: -1.96, sleeves: 0.768, forearms: 3.526 },
  longTrousers: { bias: -1.42, trousers: 0.735, shins: 3.422 },
  skinTone: { bias: 1.77, darkSkin: 0.236, darkBust: 0.141, lightness: -0.006 },
} satisfies Record<string, Rule>;

/** The highest one is the hair's colour. */
export const HAIR_RULES = {
  black: { bias: 1.83, blackHair: 0.482, brownHair: 0.084, blondHair: -0.169, redHair: -0.299, greyHair: -0.07, lightness: -0.024, redness: -0.016, yellowness: -0.069 },
  brown: { bias: 0.18, blackHair: -0.159, brownHair: 0.704, blondHair: -0.056, redHair: -0.068, greyHair: -0.044, lightness: -0.001, redness: 0.01, yellowness: -0.006 },
  blond: { bias: -1.27, blackHair: -0.376, brownHair: 0.114, blondHair: 0.396, redHair: -0.014, greyHair: -0.116, lightness: 0.034, redness: -0.027, yellowness: -0.017 },
  red: { bias: 0.03, blackHair: -0.074, brownHair: -0.089, blondHair: 0.05, redHair: 0.359, greyHair: -0.318, lightness: -0.029, redness: 0.078, yellowness: 0.083 },
  grey: { bias: -0.77, blackHair: 0.128, brownHair: -0.815, blondHair: -0.221, redHair: 0.022, greyHair: 0.549, lightness: 0.02, redness: -0.045, yellowness: 0.01 },
} satisfies Record<string, Rule>;
