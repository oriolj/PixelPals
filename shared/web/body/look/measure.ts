/**
 * From two patches (whole body, head) and what CLIP made of them to a handful of numbers about a player. Pure: no camera, no
 * models. What the numbers mean for the avatar is decided in decide.ts.
 */
import { SURE, type Body, type JointName } from '../contract.ts';
import { CLOTHES, lab, nearest, type Lab, type Paint } from './colour.ts';
import { LINEAR } from './light.ts';
import { headOf, hipsSeen, spot, wholeOf, type Spot, type Square } from './crops.ts';
import { KINDS, WORDS, type Kinds, type Part, type Word } from './words.ts';

/** What a pixel is, in the model's own numbers. */
export const PART = { background: 0, hair: 1, skin: 2, face: 3, clothes: 4, worn: 5 } as const;
export const SIDE = 256;
/** A square of the picture, SIDE x SIDE: its colours (rgba, the light already corrected) and the part each pixel belongs to. */
export interface Patch { rgba: Uint8ClampedArray; part: Uint8Array }
/** A paint, and the share of the pixels that voted for it. */
export interface Vote { hex: string; share: number }

/** Another cloth down the middle of the chest, with the sleeves' cloth on both sides of it: a jacket worn open, or a tie, or a print. */
export interface Layers {
  /** How different the two cloths are (CIE Lab, brightness counts half: a lamp on one side is no other cloth). */ apart: number;
  /** In how much of the chest's height it is so. */ rows: number;
  /** How much its width changes from row to row, in shoulder widths. A print is an island, an opening is not. */ uneven: number;
  /** Its width, in shoulder widths: a tie is narrow. */ wide: number;
  inner: Vote; outer: Vote;
}

export interface Measures {
  /** How much more the picture is like the word than like its opposite. */
  words: Record<Word, number>;
  /** How sure each kind is, 0..1, together 1. */
  kinds: Kinds;
  /** Something worn on the head, among all that is above the eyes. */ onHead: number;
  /** Something worn over the eyes. */ onEyes: number;
  /** Hair lower than the mouth, in squares of the head's unit. */ hairLow: number;
  /** How much of the forearms / shins is clothes and not skin. null: not seen. */ forearms: number | null; shins: number | null;
  /** The same of the lower half of the upper arms: a t-shirt's sleeve ends before it, one that is pushed up does not. */ elbows: number | null;
  /** Is the top of the head in the picture? */ crown: boolean;
  /** Are the legs in the picture at all? */ legs: boolean;
  /** null: the arms or the chest are not seen well enough to say. */ layers: Layers | null;
  /** How wide the trunk is, in shoulder-to-hip lengths. */ trunk: number | null;
  skin: Lab | null; hair: Lab | null; hat: Vote | null; /** The darkest things round the mouth. */ beard: Lab | null; /** Cloth between the chin and the shoulders. */ neck: Vote | null; top: Vote | null; bottom: Vote | null; shoes: Vote | null;
}

const clamp = (v: number, low: number, high: number) => Math.max(low, Math.min(high, v));

/** One patch with its place in the picture. */
class Area {
  readonly patch: Patch;
  private readonly from: Square;
  constructor(patch: Patch, from: Square) { this.patch = patch; this.from = from; }

  to(p: Spot): Spot { return { x: ((p.x - this.from.x) / this.from.size) * SIDE, y: ((p.y - this.from.y) / this.from.size) * SIDE }; }
  /** Pixels of a box around (x, y), all in patch pixels. */
  box(left: number, top: number, right: number, low: number): number[] {
    const out: number[] = [];
    for (let y = Math.max(0, Math.ceil(top)); y <= Math.min(SIDE - 1, low); y++) for (let x = Math.max(0, Math.ceil(left)); x <= Math.min(SIDE - 1, right); x++) out.push(y * SIDE + x);
    return out;
  }
  /** Pixels closer than `wide` to the line from a to b. */
  along(a: Spot, b: Spot, wide: number): number[] {
    const long = Math.max(1e-6, (b.x - a.x) ** 2 + (b.y - a.y) ** 2);
    return this.box(Math.min(a.x, b.x) - wide, Math.min(a.y, b.y) - wide, Math.max(a.x, b.x) + wide, Math.max(a.y, b.y) + wide).filter((i) => {
      const x = i % SIDE, y = (i - x) / SIDE, t = clamp(((x - a.x) * (b.x - a.x) + (y - a.y) * (b.y - a.y)) / long, 0, 1);
      return (a.x + t * (b.x - a.x) - x) ** 2 + (a.y + t * (b.y - a.y) - y) ** 2 <= wide * wide;
    });
  }
  only(pixels: readonly number[], ...parts: number[]): number[] { return pixels.filter((i) => parts.includes(this.patch.part[i])); }
  lab(i: number): Lab {
    const { rgba } = this.patch;
    return lab(LINEAR[rgba[i * 4]], LINEAR[rgba[i * 4 + 1]], LINEAR[rgba[i * 4 + 2]]);
  }
  /** Every pixel votes for its nearest paint: stripes, folds and prints do not mix into a mud that nobody wears. */
  vote(pixels: readonly number[], from: readonly Paint[], least: number): Vote | null {
    if (pixels.length < least) return null;
    const votes = new Map<string, number>();
    for (const i of pixels) { const { hex } = nearest(this.lab(i), from, 0.7); votes.set(hex, (votes.get(hex) ?? 0) + 1); }
    const [hex, most] = [...votes].reduce((a, b) => (b[1] > a[1] ? b : a));
    return { hex, share: most / pixels.length };
  }
  /** The colour of the darkest third: a beard among skin and lips. */
  dark(pixels: readonly number[], least: number): Lab | null {
    if (pixels.length < least) return null;
    const all = pixels.map((i) => this.lab(i)).sort((a, b) => a[0] - b[0]).slice(0, Math.ceil(pixels.length / 3));
    return [0, 1, 2].map((c) => median(all.map((l) => l[c]))) as unknown as Lab;
  }
  /** The middle one of each number, light and shade included. */
  static typical(all: readonly Lab[]): Lab { return [0, 1, 2].map((c) => median(all.map((l) => l[c]))) as unknown as Lab; }
  /** One colour for something that has one, like skin: the middle of its pixels, without the shadows. */
  middle(pixels: readonly number[], least: number): Lab | null {
    if (pixels.length < least) return null;
    const lit = pixels.map((i) => this.lab(i)).sort((a, b) => a[0] - b[0]).slice(Math.floor(pixels.length * 0.4), Math.ceil(pixels.length * 0.9));
    return [0, 1, 2].map((c) => median(lit.map((l) => l[c]))) as unknown as Lab;
  }
}
export function median(values: readonly number[]): number {
  const sorted = [...values].sort((a, b) => a - b), half = sorted.length >> 1;
  return sorted.length % 2 ? sorted[half] : (sorted[half - 1] + sorted[half]) / 2;
}
const unlike = (a: Lab, b: Lab) => Math.hypot((a[0] - b[0]) / 2, a[1] - b[1], a[2] - b[2]);
const dot = (a: readonly number[], b: Float32Array) => a.reduce((s, v, i) => s + v * b[i], 0);
const mix = (a: Spot, b: Spot, t: number): Spot => ({ x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t });
const apart = (a: Spot, b: Spot) => Math.hypot(a.x - b.x, a.y - b.y);

/** Looks across the chest, row by row, for cloth unlike the sleeves' with the sleeves' cloth on both sides. */
function layersOf(W: Area, arms: number[], neck: Spot, hips: Spot, across: number, low: number): Layers | null {
  if (arms.length < 30) return null;
  // 40 columns from shoulder to shoulder and 7 beyond each: of somebody turned to one side, one edge of the jacket is out there.
  const COLUMNS = 40, MORE = 7, SEEN = 12, LEAST = 3, BESIDE = 7, torso = Math.max(1, apart(neck, hips)), deep = Math.min(torso, 1.5 * across) / torso; // the hips may be a guess, far below
  const end = clamp((low - neck.y) / Math.max(1, hips.y - neck.y) / deep, 0, 0.71), start = Math.min(0.2, end * 0.4); // close to the camera only the top of the chest is in the picture
  const rows = Array.from({ length: 18 }, (_, i) => Array.from({ length: COLUMNS + 2 * MORE + 1 }, (_, c) => {
    const p = mix(neck, hips, (start + (i / 17) * (end - start)) * deep), x = Math.round(p.x + ((c - MORE) / COLUMNS - 0.5) * across), y = Math.round(p.y);
    return x < 0 || y < 0 || x >= SIDE || y >= SIDE ? -1 : W.only([y * SIDE + x], PART.clothes)[0] ?? -1;
  }));
  const sleeve = Area.typical(arms.map((i) => W.lab(i))), chest = rows.flatMap((r) => r.slice(MORE + 10, MORE + 31)).filter((i) => i >= 0).map((i) => W.lab(i));
  if (chest.length < 60) return null;
  const other = Area.typical(chest.sort((a, b) => unlike(b, sleeve) - unlike(a, sleeve)).slice(0, Math.ceil(chest.length * 0.35)));
  const widths: number[] = [], inner: number[] = [], outer = [...arms];
  let seen = 0;
  for (const row of rows) {
    if (row.filter((i) => i >= 0).length < SEEN) continue;
    seen++;
    const is = row.map((i) => (i < 0 ? null : unlike(W.lab(i), other) < unlike(W.lab(i), sleeve) ? 'other' : 'sleeve'));
    let from = 0, to = 0; // the longest stretch of the other cloth that starts near the middle
    for (let c = MORE + 6; c < MORE + 35; c++) {
      if (is[c] !== 'other') continue;
      let low = c, high = c;
      while (low > 0 && is[low - 1] === 'other') low--;
      while (high < row.length && (is[high] === 'other' || is[high + 1] === 'other')) high++; // a thread between is no end
      if (high - low > to - from) [from, to] = [low, high];
      c = high;
    }
    const beside = (part: typeof is) => part.filter((k) => k === 'sleeve').length >= LEAST;
    if (to - from < LEAST || !beside(is.slice(Math.max(0, from - BESIDE), from)) || !beside(is.slice(to, to + BESIDE))) continue;
    widths.push((to - from) / COLUMNS);
    row.forEach((i, c) => { if (is[c] === 'sleeve') outer.push(i); else if (c >= from && c < to && i >= 0) inner.push(i); });
  }
  const of = { inner: W.vote(inner, CLOTHES, 1), outer: W.vote(outer, CLOTHES, 1) };
  if (!of.inner || !of.outer) return { apart: 0, rows: 0, uneven: 0, wide: 0, inner: { hex: '#000000', share: 0 }, outer: { hex: '#000000', share: 0 } };
  return { apart: unlike(sleeve, other), rows: widths.length / seen, uneven: Math.max(...widths) - Math.min(...widths), wide: median(widths), inner: of.inner, outer: of.outer };
}

export function measure(whole: Patch, head: Patch, close: Record<Part, Float32Array>, body: Body, width: number, height: number): Measures {
  const H = new Area(head, headOf(body, width, height)), W = new Area(whole, wholeOf(body, width, height));
  const at = (n: JointName) => W.to(spot(body, n, width, height)), sure = (...n: JointName[]) => n.every((j) => body[j].sure >= SURE);

  const words = {} as Record<Word, number>;
  for (const [word, { of, like }] of Object.entries(WORDS)) {
    words[word as Word] = dot(like, close[of]) * 100;
  }
  const kinds = Object.fromEntries(Object.entries(KINDS).map(([group, { of, like }]) => {
    const lean = Object.entries(like).map(([kind, v]) => [kind, Math.exp(100 * (dot(v, close[of]) - 0.2))] as const), all = lean.reduce((s, [, v]) => s + v, 0);
    return [group, Object.fromEntries(lean.map(([kind, v]) => [kind, v / all]))];
  })) as Kinds;

  // The head, in its own unit: nose to shoulders.
  const nose = H.to(spot(body, 'nose', width, height)), u = SIDE / 2.5;
  const above = H.box(nose.x - 0.55 * u, 0, nose.x + 0.55 * u, nose.y - 0.4 * u), eyes = H.box(nose.x - 0.4 * u, nose.y - 0.42 * u, nose.x + 0.4 * u, nose.y);
  const share = (part: number, pixels: number[]) => { const on = H.only(pixels, PART.hair, PART.face, PART.worn).length; return on ? H.only(pixels, part).length / on : 0; };
  const near = H.box(nose.x - 0.9 * u, 0, nose.x + 0.9 * u, SIDE - 1), hair = H.only(near, PART.hair);
  const face = H.only(H.box(nose.x - 0.45 * u, nose.y - 0.5 * u, nose.x + 0.45 * u, nose.y + 0.4 * u), PART.face);

  // Arms and legs: along the bone, away from the joints.
  const cover = (pairs: [JointName, JointName][], from: number, to: number) => {
    const seen = pairs.filter((p) => sure(...p)).flatMap(([a, b]) => W.only(W.along(mix(at(a), at(b), from), mix(at(a), at(b), to), 2.5), PART.skin, PART.clothes));
    return seen.length < 12 ? null : W.only(seen, PART.clothes).length / seen.length;
  };
  const neck = mix(at('leftShoulder'), at('rightShoulder'), 0.5), hips = mix(at('leftHip'), at('rightHip'), 0.5), torso = Math.max(1, apart(neck, hips));
  const across = Math.max(apart(at('leftShoulder'), at('rightShoulder')), 0.4 * torso);
  const thigh = (side: 'left' | 'right') => sure(`${side}Hip`, `${side}Knee`) ? W.along(mix(at(`${side}Hip`), at(`${side}Knee`), 0.2), mix(at(`${side}Hip`), at(`${side}Knee`), 0.75), 0.16 * across) : [];
  const foot = (side: 'left' | 'right') => {
    if (!sure(`${side}Foot`, `${side}Knee`)) return [];
    const ankle = at(`${side}Foot`), down = mix(at(`${side}Knee`), ankle, 1.22);
    return W.along(mix(ankle, down, 0.4), down, 0.13 * torso);
  };
  const arms = (['left', 'right'] as const).flatMap((s) => (sure(`${s}Shoulder`, `${s}Elbow`) ? W.only(W.along(mix(at(`${s}Shoulder`), at(`${s}Elbow`), 0.2), mix(at(`${s}Shoulder`), at(`${s}Elbow`), 0.9), 2), PART.clothes) : []));
  const runs: number[] = [];
  for (let t = 0.35; t < 0.85; t += 0.05) {
    const { x, y } = mix(neck, hips, t), row = Math.round(y) * SIDE, on = (c: number) => c >= 0 && c < SIDE && whole.part[row + c] === PART.clothes;
    if (y < 0 || y >= SIDE || !on(Math.round(x))) continue;
    let left = Math.round(x), right = left;
    while (on(left - 1)) left--;
    while (on(right + 1)) right++;
    runs.push((right - left + 1) / torso);
  }

  return {
    words, kinds, onHead: share(PART.worn, above), onEyes: share(PART.worn, eyes),
    hairLow: hair.filter((i) => i > (nose.y + 0.15 * u) * SIDE).length / (u * u),
    forearms: cover([['leftElbow', 'leftHand'], ['rightElbow', 'rightHand']], 0.15, 0.6), elbows: cover([['leftShoulder', 'leftElbow'], ['rightShoulder', 'rightElbow']], 0.6, 0.9), shins: cover([['leftKnee', 'leftFoot'], ['rightKnee', 'rightFoot']], 0.15, 0.6),
    crown: spot(body, 'nose', width, height).y > 0.85 * headOf(body, width, height).unit, legs: hipsSeen(body), layers: layersOf(W, arms, neck, hips, across, W.to({ x: 0, y: height }).y - 1),
    trunk: runs.length < 5 || !hipsSeen(body) ? null : median(runs),
    skin: H.middle(face, 150), hair: H.middle(hair, 150), hat: H.vote(H.only(above, PART.worn), CLOTHES, 200),
    beard: H.dark(H.box(nose.x - 0.3 * u, nose.y + 0.12 * u, nose.x + 0.3 * u, nose.y + 0.6 * u), 150),
    neck: H.vote(H.only(H.box(nose.x - 0.35 * u, nose.y + 0.7 * u, nose.x + 0.35 * u, nose.y + 0.98 * u), PART.clothes, PART.worn), CLOTHES, 60),
    top: W.vote(W.only(W.along(mix(neck, hips, 0.15), mix(neck, hips, 0.8), 0.36 * across), PART.clothes), CLOTHES, 80),
    bottom: W.vote(W.only([...thigh('left'), ...thigh('right')], PART.clothes), CLOTHES, 60), shoes: W.vote(W.only([...foot('left'), ...foot('right')], PART.worn, PART.clothes), CLOTHES, 20),
  };
}
