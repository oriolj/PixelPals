/**
 * What the measures mean for the avatar. Whatever is not sure is left out, and the avatar keeps its default: a missing cap is fine,
 * an invented beard on a child is not. So `yes` must be clearer than `no` wherever a mistake would show.
 *
 * Never said: curly hair. We could not tell it apart well enough.
 */
import { isChild, type Age, type Look } from '../look.ts';
import { HAIR, nearest, SKIN, type Lab } from './colour.ts';
import type { Measures } from './measure.ts';
import { HAIR_RULES, RULES, type Rule, type Seen } from './rules.ts';
import type { Word } from './words.ts';

type Numbers = Partial<Record<Word | Seen, number>>;
const sum = (rule: Rule, numbers: Numbers) => Object.entries(rule).reduce((s, [key, k]) => s + (key === 'bias' ? k : k * (numbers[key as Word | Seen] ?? 0)), 0);
const colour = ([lightness, redness, yellowness]: Lab) => ({ lightness, redness, yellowness });

type Shape = Exclude<Look['beard'], 'none'>;
/** How much a look leans to each kind of top and of beard, and to something round the neck. */
export interface Leaning { tops: Record<Look['topStyle'], number>; beard: Record<Shape, number>; neck: Record<'buff' | 'scarf', number>; wrapped: number; /** How old the face looks. */ years: number; /** A jacket worn open. */ open?: number }
/** What one look at somebody found. `leaning`: too faint to decide in one look, so settle.ts averages it over all. */
export type Answer = Partial<Look> & { leaning?: Leaning };

/** The years the words lean to, in the middle. They are not real years, hence the odd limits in `ageOf`: a ten-year-old reads as nine or so. */
const yearsOf = (ages: Record<string, number>) => Math.exp(Object.entries(ages).reduce((s, [year, sure]) => s + sure * Math.log(+year.slice(1)), 0));
export const ageOf = (years: number): Age => (years < 7 ? 'little' : years < 10 ? 'kid' : years < 15 ? 'teen' : 'adult');

/** A moustache alone is rare: only when it is clearer than both beards together. */
export const shapeOf = ({ goatee, beard, moustache }: Record<Shape, number>): Shape => (moustache > goatee + beard ? 'moustache' : goatee > beard ? 'goatee' : 'beard');

/** How much it looks like a jacket worn open: above 0 it is one. Two cloths of one paint are left closed: nobody would see the difference. */
function openOf({ layers: two, words }: Measures): number {
  if (!two || two.apart < 17 || two.rows < 0.55 || two.inner.hex === two.outer.hex) return -1;
  // Broad, of quite another colour and all the way down: then the words matter less.
  return sum(RULES.open, { open: words.open, uneven: two.uneven }) + (two.apart > 25 && two.wide > 0.3 ? 2.5 * (two.rows - 0.65) : 0);
}

/** `over`: is a jacket worn open? Then what CLIP says of the top is about the jacket. */
export function topOf({ tops, neck, wrapped }: Leaning, sleeves?: Look['sleeves'], over: Look['over'] = 'none'): Pick<Look, 'topStyle' | 'neck'> & Partial<Look> {
  if (over !== 'none') return { topStyle: 'tee', over: tops.hoodie > Math.max(0.4, tops.zip + tops.halfzip) ? 'hoodie' : 'jacket', neck: wrapped <= 0.85 ? 'none' : neck.scarf > 0.85 && wrapped > 2.5 ? 'scarf' : 'buff' }; // inside a collar a buff looks much like a scarf
  // Two kinds of zip share what speaks for a zip, and a hoodie won by a hair from both: together first, then which of the two.
  // No t-shirt has sleeves to the elbows, so what speaks for one says nothing then.
  const { halfzip, zip, ...rest } = tops, others = sleeves === 'up' ? { ...rest, tee: 0 } : rest, [other, sure] = most(others), bare = sleeves === 'short'; // nobody plays in a fleece with bare arms
  const style = bare ? (others.shirt > others.tee ? 'shirt' : 'tee') : halfzip + zip > sure ? (halfzip > zip ? 'halfzip' : 'zip') : other;
  const topStyle = style === 'tee' && sleeves === 'long' ? 'sweater' : style;
  // Under a jacket something closes the collar or nothing does, and a wrong yes only closes it. On a t-shirt a buff nobody wears is odd.
  if (neck.buff + neck.scarf > 0.75 && wrapped > 2.5) return { topStyle, neck: neck.buff > neck.scarf ? 'buff' : 'scarf' };
  return { topStyle, neck: /zip|hoodie/.test(style) && wrapped > 1 ? 'buff' : 'none' };
}

const PUSHED = -0.8; // by the words alone, less than this has short sleeves
/** The usual trunk width, in shoulder-to-hip lengths: a small child's is rounder. */
const TRUNK: Record<Age, number> = { little: 0.93, kid: 0.86, teen: 0.77, adult: 0.74 };
export function decide(m: Measures): Answer {
  // An arm or a leg that was not seen is as likely bare as covered.
  const numbers: Numbers = { ...m.words, onHead: m.onHead, onEyes: m.onEyes, hairLow: m.hairLow, forearms: m.forearms ?? 0.5, shins: m.shins ?? 0.5 };
  const says = (rule: keyof typeof RULES, yes: number, no: number): boolean | null => {
    const s = sum(RULES[rule], numbers);
    return s > yes ? true : s < no ? false : null;
  };
  const look: Answer = {};

  const years = yearsOf(m.kinds.age), age = ageOf(years), child = isChild(age);
  look.age = age;

  const hat = says('hat', 0.5, -1);
  if (hat === false) look.hat = 'none';
  // A headband or a wide hat is neither of ours: better no hat than the wrong one.
  else if (hat && says('knownHat', 0.5, 0.5)) {
    look.hat = says('beanie', 0, 0) ? 'beanie' : 'cap';
    if (m.hat) look.hatColor = m.hat.hex;
  }

  look.glasses = says('glasses', -0.5, -0.5)!;
  if (look.glasses) look.frames = m.kinds.frames.round > 0.7 ? 'round' : 'square';

  const beard = child ? false : says('beard', 0, -0.5);
  if (beard !== null) look.beard = beard ? shapeOf(m.kinds.beardShape) : 'none';
  if (beard) look.beardColor = beardOf(m);

  const { hairline } = m.kinds, bald = hairline.bald + hairline.sides;
  // Nearly everybody who is bald on top has some hair round the sides. Very sure only: between 0.8 and 0.94 were high foreheads and very short
  // hair, and calling those bald is unkind. A baby's thin hair looks bald to CLIP too.
  if (!m.crown) { if (!child && bald > 0.9) look.hairStyle = 'sides'; } // cut off: only a high bare forehead tells something
  else if (!hat && !child && bald > 0.94) look.hairStyle = 'sides';
  else {
    const long = says('longHair', 0.5, -0.5);
    if (long !== null) look.hairStyle = long ? 'long' : 'short';
  }
  if (m.hair && m.crown) look.hair = hairOf(m.hair, numbers);
  else if (!m.crown && look.beardColor) look.hair = look.beardColor;
  // Short hair round a bald head is seldom enough to measure, and then it is the ceiling or the lamp.
  if (look.hairStyle === 'sides') { if (look.beardColor) look.hair = look.beardColor; else delete look.hair; }
  if (m.skin) look.skin = skinOf(m.skin, numbers);

  if (m.neck) look.neckColor = m.neck.hex;
  const sleeves = says('longSleeves', 0.3, -0.3);
  // Bare forearms, but cloth down to the elbows: a t-shirt's sleeve ends half way there.
  const up = !sleeves && (m.elbows ?? 0) > 0.95 && m.words.sleeves > PUSHED;
  if (sleeves !== null || up) look.sleeves = sleeves ? 'long' : up ? 'up' : 'short';
  const two = m.layers, opened = openOf(m), open = opened > 0;
  if (open && look.sleeves === 'short') look.sleeves = 'up';
  if (two) look.over = open ? 'jacket' : 'none';
  if (two && open) Object.assign(look, { top: two.inner.hex, overColor: two.outer.hex, sleeves: look.sleeves ?? 'long' });
  else if (m.top) look.top = m.top.hex;
  look.leaning = { tops: m.kinds.topStyle, beard: m.kinds.beardShape, neck: m.kinds.neck, wrapped: m.words.wrapped, years, ...(two && { open: opened }) };
  Object.assign(look, topOf(look.leaning, look.sleeves, look.over));

  const skirt = m.legs ? says('skirt', 1, 0) : null;
  if (skirt !== null) look.skirt = skirt;
  if (m.bottom) look.bottom = m.bottom.hex;
  const trousers = says('longTrousers', 0.3, 0);
  if (trousers !== null && !skirt && m.legs) look.trousers = trousers ? 'long' : 'short';
  if (m.shoes) look.shoes = m.shoes.hex;

  // Arms beside the body, a coat or a skirt widen a trunk, so only a part of the difference counts.
  if (m.trunk) look.build = Math.round(Math.max(0.85, Math.min(1.25, 1 + (m.trunk / TRUNK[age] - 1) * 0.35)) * 100) / 100;
  return look;
}

/**
 * A face in the shade is a dark one to a camera, and a dark one in the sun a light one: by brightness alone, dark skin came out much
 * too light. The words know the difference; brightness only helps.
 */
function skinOf(seen: Lab, numbers: Numbers): string {
  const tone = sum(RULES.skinTone, { ...numbers, ...colour(seen) }); // 1 light .. 4 very dark, but a fit keeps to the middle:
  return SKIN[Math.max(0, Math.min(SKIN.length - 1, Math.round(3.4 * tone - 3.1)))].hex; // so it is stretched again
}

const most = <K extends string>(kinds: Record<K, number>) => (Object.entries(kinds) as [K, number][]).reduce((a, b) => (b[1] > a[1] ? b : a));

/** The words name the colour, the darkest hairs say how dark: a beard in a dim room looks grey or black by its pixels alone. */
function beardOf(m: Measures): string {
  const [family] = most(m.kinds.beardColor);
  return m.beard ? nearest(m.beard, HAIR[family]).hex : HAIR[family][0].hex;
}

function hairOf(seen: Lab, numbers: Numbers): string {
  const all = { ...numbers, ...colour(seen) };
  const [family] = (Object.keys(HAIR_RULES) as (keyof typeof HAIR_RULES)[]).map((k) => [k, sum(HAIR_RULES[k], all)] as const).reduce((a, b) => (b[1] > a[1] ? b : a));
  return nearest(seen, HAIR[family]).hex;
}
