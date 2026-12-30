/**
 * What the measures mean for the avatar. Whatever is not sure is left out, and the avatar keeps its default: a missing cap is fine,
 * an invented beard on a child is not. So `yes` must be clearer than `no` wherever a mistake would show.
 *
 * Never said: curly hair and a moustache. We could not tell them apart well enough.
 */
import type { Look } from '../look.ts';
import { HAIR, nearest, SKIN, type Lab } from './colour.ts';
import type { Measures } from './measure.ts';
import { HAIR_RULES, RULES, type Rule, type Seen } from './rules.ts';
import type { Word } from './words.ts';

type Numbers = Partial<Record<Word | Seen, number>>;
const sum = (rule: Rule, numbers: Numbers) => Object.entries(rule).reduce((s, [key, k]) => s + (key === 'bias' ? k : k * (numbers[key as Word | Seen] ?? 0)), 0);
const colour = ([lightness, redness, yellowness]: Lab) => ({ lightness, redness, yellowness });

/** The usual trunk width, in shoulder-to-hip lengths: a small child's is rounder. */
const TRUNK = { child: 0.93, adult: 0.74 };

export function decide(m: Measures): Partial<Look> {
  // An arm or a leg that was not seen is as likely bare as covered.
  const numbers: Numbers = { ...m.words, onHead: m.onHead, onEyes: m.onEyes, hairLow: m.hairLow, forearms: m.forearms ?? 0.5, shins: m.shins ?? 0.5 };
  const says = (rule: keyof typeof RULES, yes: number, no: number): boolean | null => {
    const s = sum(RULES[rule], numbers);
    return s > yes ? true : s < no ? false : null;
  };
  const look: Partial<Look> = {};

  const child = says('child', 0, 0)!;
  look.child = child;

  const hat = says('hat', 0.5, -1);
  if (hat === false) look.hat = 'none';
  // A headband or a wide hat is neither of ours: better no hat than the wrong one.
  else if (hat && says('knownHat', 0.5, 0.5)) {
    look.hat = says('beanie', 0, 0) ? 'beanie' : 'cap';
    if (m.hat) look.hatColor = m.hat.hex;
  }

  // Easier to say than the rest: somebody who wears glasses misses them at once, and glasses on a bare face are only funny.
  look.glasses = says('glasses', -0.7, -0.7)!;

  const beard = child ? false : says('beard', 0.5, -0.5);
  if (beard !== null) look.beard = beard ? 'beard' : 'none';

  if (!hat && says('bald', -0.5, -0.5)) look.hairStyle = 'none';
  else {
    const long = says('longHair', 0.5, -0.5);
    if (long !== null) look.hairStyle = long ? 'long' : 'short';
  }
  if (m.hair) look.hair = hairOf(m.hair, numbers);
  if (m.skin) look.skin = skinOf(m.skin, numbers);

  if (m.top) look.top = m.top.hex;
  const sleeves = says('longSleeves', 0.3, -0.3);
  if (sleeves !== null) look.sleeves = sleeves ? 'long' : 'short';

  const skirt = says('skirt', 1, 0);
  if (skirt !== null) look.skirt = skirt;
  if (m.bottom) look.bottom = m.bottom.hex;
  const trousers = says('longTrousers', 0.3, 0);
  if (trousers !== null && !skirt) look.trousers = trousers ? 'long' : 'short';
  if (m.shoes) look.shoes = m.shoes.hex;

  // Arms beside the body, a coat or a skirt widen a trunk, so only a part of the difference counts.
  if (m.trunk) look.build = Math.round(Math.max(0.85, Math.min(1.25, 1 + (m.trunk / (child ? TRUNK.child : TRUNK.adult) - 1) * 0.35)) * 100) / 100;
  return look;
}

/**
 * A face in the shade is a dark one to a camera, and a dark one in the sun a light one: by brightness alone, dark skin came out much
 * too light. The words know the difference; brightness only helps.
 */
function skinOf(seen: Lab, numbers: Numbers): string {
  const tone = sum(RULES.skinTone, { ...numbers, ...colour(seen) }); // 1 light .. 4 very dark, but a fit keeps to the middle:
  return SKIN[Math.max(0, Math.min(SKIN.length - 1, Math.round(2.8 * tone - 2.34)))].hex; // so it is stretched again
}

function hairOf(seen: Lab, numbers: Numbers): string {
  const all = { ...numbers, ...colour(seen) };
  const [family] = (Object.keys(HAIR_RULES) as (keyof typeof HAIR_RULES)[]).map((k) => [k, sum(HAIR_RULES[k], all)] as const).reduce((a, b) => (b[1] > a[1] ? b : a));
  return nearest(seen, HAIR[family]).hex;
}
