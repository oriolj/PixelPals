import { expect, it } from 'vitest';
import type { Body, JointName } from '../../contract.ts';
import { scriptedBody } from '../../scripted.ts';
import { SKIN } from '../colour.ts';
import { headOf, laneOf, spot, wholeOf, type Square } from '../crops.ts';
import { decide } from '../decide.ts';
import { canLook } from '../find.ts';
import { measure, PART, SIDE, type Measures, type Patch } from '../measure.ts';
import { settle } from '../settle.ts';
import { KINDS, WORDS, type Kinds, type Part, type Word } from '../words.ts';

const NOTHING = Object.fromEntries(['whole', 'head', 'eyes', 'mouth', 'neck', 'bust'].map((p) => [p, new Float32Array(512)])) as Record<Part, Float32Array>;
const W = 1280, H = 720, body = scriptedBody({}, 0, 3);

it('the squares hold the player, in the camera picture and not in the mirror', () => {
  const head = headOf(body, W, H), whole = wholeOf(body, W, H);
  expect(spot(body, 'nose', W, H).x).toBeCloseTo((W * 5) / 6, 5); // lane 0 is on the left of the mirror
  for (const n of Object.keys(body) as JointName[]) {
    const { x, y } = spot(body, n, W, H);
    expect(x > whole.x && x < whole.x + whole.size && y > whole.y && y < whole.y + whole.size).toBe(true);
  }
  expect(spot(body, 'nose', W, H).y - head.y).toBeGreaterThan(head.unit); // room for a hat
  expect(head.size).toBeLessThan(whole.size / 2);
  const lane = laneOf(0, 3, W);
  expect(lane.x + lane.width).toBeCloseTo(W, 5);
  expect(lane.x).toBeLessThan((W * 2) / 3);
});

it('looks only at somebody who is near and turned to the camera', () => {
  const change = (f: (b: Body) => void) => { const b = structuredClone(body); f(b); return b; };
  expect(canLook(body, W / H)).toBe(true);
  expect(canLook(change((b) => { [b.leftShoulder, b.rightShoulder] = [b.rightShoulder, b.leftShoulder]; }), W / H)).toBe(false); // the back
  expect(canLook(change((b) => { b.nose.sure = 0.2; }), W / H)).toBe(false);
  expect(canLook(change((b) => { for (const j of Object.values(b)) { j.x *= 0.3; j.y *= 0.3; } }), W / H)).toBe(false); // far away
});

it('somebody close to the camera is looked at from the waist up, and their legs are not made up', () => {
  // Measured on a laptop with one person sitting in front of it.
  const close = structuredClone(body), put = (n: JointName, x: number, y: number, sure: number) => { close[n] = { ...close[n], x, y, sure }; };
  for (const n of Object.keys(close) as JointName[]) put(n, 0.45, 2, 0.01);
  put('nose', 0.49, 0.61, 1); put('leftShoulder', 0.32, 0.86, 1); put('rightShoulder', 0.63, 0.92, 1); put('leftHip', 0.35, 1.56, 0); put('rightHip', 0.54, 1.59, 0);
  expect(canLook(close, W / H)).toBe(true);
  const head = headOf(close, W, H), whole = wholeOf(close, W, H);
  expect(head.unit).toBeCloseTo(0.28 * H, 0);
  expect(whole.y + whole.size).toBeLessThan(1.15 * H);
  const all: Patch = { rgba: new Uint8ClampedArray(SIDE * SIDE * 4).fill(200), part: new Uint8Array(SIDE * SIDE).fill(PART.clothes) };
  const look = decide(measure(all, all, NOTHING, close, W, H));
  expect(look).toHaveProperty('top');
  for (const key of ['skirt', 'trousers', 'bottom', 'shoes', 'build'] as const) expect(look).not.toHaveProperty(key);
  put('rightShoulder', 0.36, 0.9, 1); // sideways
  expect(canLook(close, W / H)).toBe(false);
});

/** A drawn person: skin, brown hair, a red shirt with short sleeves, long navy trousers. */
/** `down`: something else down the front, from this far to that far down the chest, and how wide. */
type Down = { from: number; to: number; wide: number; hex: string; low?: number };
function draw(from: Square, bare: string, down?: Down): Patch {
  const rgba = new Uint8ClampedArray(SIDE * SIDE * 4).fill(255), part = new Uint8Array(SIDE * SIDE);
  const at = (n: JointName) => { const p = spot(body, n, W, H); return { x: ((p.x - from.x) / from.size) * SIDE, y: ((p.y - from.y) / from.size) * SIDE }; };
  const u = ((headOf(body, W, H).unit) / from.size) * SIDE;
  const line = (a: { x: number; y: number }, b: { x: number; y: number }, wide: number, kind: number, hex: string) => {
    const long = (b.x - a.x) ** 2 + (b.y - a.y) ** 2 || 1;
    for (let y = 0; y < SIDE; y++) for (let x = 0; x < SIDE; x++) {
      const t = Math.max(0, Math.min(1, ((x - a.x) * (b.x - a.x) + (y - a.y) * (b.y - a.y)) / long));
      if (Math.hypot(a.x + t * (b.x - a.x) - x, a.y + t * (b.y - a.y) - y) > wide) continue;
      part[y * SIDE + x] = kind;
      for (let c = 0; c < 3; c++) rgba[(y * SIDE + x) * 4 + c] = parseInt(hex.slice(1 + c * 2, 3 + c * 2), 16);
    }
  };
  const middle = (a: JointName, b: JointName) => ({ x: (at(a).x + at(b).x) / 2, y: (at(a).y + at(b).y) / 2 });
  for (const s of ['left', 'right'] as const) {
    line(at(`${s}Hip`), at(`${s}Knee`), 0.25 * u, PART.clothes, '#34457a');
    line(at(`${s}Knee`), at(`${s}Foot`), 0.2 * u, PART.clothes, '#34457a');
    line(at(`${s}Shoulder`), at(`${s}Elbow`), 0.18 * u, PART.clothes, '#d9483b');
    line(at(`${s}Elbow`), at(`${s}Hand`), 0.13 * u, PART.skin, bare);
  }
  line(middle('leftShoulder', 'rightShoulder'), middle('leftHip', 'rightHip'), 0.75 * u, PART.clothes, '#d9483b');
  if (down) {
    const a = middle('leftShoulder', 'rightShoulder'), b = middle('leftHip', 'rightHip'), spot = (t: number) => ({ x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t });
    line(spot(down.from), spot(down.to), down.wide * u, PART.clothes, down.hex);
  }
  const nose = at('nose');
  line({ x: nose.x, y: nose.y - 0.4 * u }, { x: nose.x, y: nose.y - 0.4 * u }, 0.5 * u, PART.hair, '#6f4a2c');
  line(nose, nose, 0.45 * u, PART.face, bare);
  return { rgba, part };
}
const seen = (bare = '#e8b48c') => measure(draw(wholeOf(body, W, H), bare), draw(headOf(body, W, H), bare), NOTHING, body, W, H);

it('measures the colours and the bare parts of a drawn person', () => {
  const m = seen();
  expect(m.top!.hex).toBe('#d9483b');
  expect(m.bottom!.hex).toBe('#34457a');
  expect(m.forearms).toBe(0);
  expect(m.shins).toBe(1);
  expect(m.onHead).toBe(0);
  expect(m.hat).toBe(null);
  expect(m.trunk).toBeGreaterThan(0.6);
});

it('nothing seen is null, not a guess', () => {
  const nothing: Patch = { rgba: new Uint8ClampedArray(SIDE * SIDE * 4), part: new Uint8Array(SIDE * SIDE) };
  const m = measure(nothing, nothing, NOTHING, body, W, H);
  for (const key of ['skin', 'hair', 'hat', 'top', 'bottom', 'shoes', 'forearms', 'shins', 'trunk'] as const) expect(m[key]).toBe(null);
  const look = decide(m);
  for (const key of ['skin', 'hair', 'hatColor', 'top', 'bottom', 'shoes', 'build'] as const) expect(look).not.toHaveProperty(key);
});

/** A face of this many years, as the words lean. */
const aged = (year: 5 | 8 | 14 | 40) => ({ ...seen().kinds, age: { ...(Object.fromEntries(Object.keys(KINDS.age.like).map((k) => [k, 0])) as Kinds['age']), [`y${year}`]: 1 } });

/** The drawn person, with words that say so. */
const say = (words: Partial<Record<Word, number>>, more: Partial<Measures> = {}): Measures =>
  ({ ...seen(), kinds: aged(40), words: { ...(Object.fromEntries(Object.keys(WORDS).map((w) => [w, -4])) as Record<Word, number>), ...words }, ...more });

it('a clear hat, glasses, beard and skirt are worn; of the faint ones only the glasses', () => {
  expect(decide(say({}))).toMatchObject({ hat: 'none', glasses: false, beard: 'none', skirt: false, age: 'adult' });
  expect(decide(say({ glasses: 4, beard: 4, skirt: 4 }))).toMatchObject({ glasses: true, beard: expect.stringMatching(/goatee|beard|moustache/), skirt: true });
  const faint = decide(say({ glasses: 1.4, beard: 1, skirt: 1.7 }));
  expect(faint.glasses).toBe(true);
  for (const key of ['beard', 'skirt'] as const) expect(faint).not.toHaveProperty(key);
  expect(decide(say({ cap: 8, otherHat: 0 }, { onHead: 0.9 })).hat).toBe('cap');
  expect(decide(say({ beanie: 8, cap: 0, otherHat: 0 }, { onHead: 0.9 })).hat).toBe('beanie');
});

it('a bald head has its beard\'s colour round the sides; a high forehead, a baby and a hat are not bald', () => {
  const kinds = (bald: number): Kinds => ({ ...aged(40), hairline: { bald, sides: 0, hair: 1 - bald, hat: 0 }, beardShape: { goatee: 0.5, beard: 0.2, moustache: 0.3 }, beardColor: { black: 0, brown: 1, blond: 0, red: 0, grey: 0 } });
  const bald = decide(say({ beard: 4 }, { kinds: kinds(0.98), hair: [67, 0, 5], beard: [17, 2, 4] }));
  expect(bald).toMatchObject({ hairStyle: 'sides', beard: 'goatee', beardColor: '#2e2019', hair: '#2e2019' });
  expect(decide(say({}, { kinds: kinds(0.98), hair: [67, 0, 5] }))).not.toHaveProperty('hair'); // it is the ceiling that was measured
  expect(decide(say({}, { kinds: kinds(0.9) })).hairStyle).not.toBe('sides');
  expect(decide(say({}, { kinds: { ...kinds(0.98), age: aged(5).age } })).hairStyle).not.toBe('sides');
});

it('the kind of top and the neck are what all looks together say, not one vote each', () => {
  const lean = (halfzip: number, hoodie: number, tee: number, wrapped = 0, moustache = 0.4) => ({ leaning: { tops: { halfzip, hoodie, tee, sweater: 0, zip: 0, shirt: 0 }, years: 40, neck: { buff: 0, scarf: 0 }, beard: { goatee: 0.4, beard: 0.2, moustache }, wrapped } });
  expect(settle([lean(0.23, 0.27, 0.16, 1.1), lean(0.23, 0.27, 0.16, 1.7), lean(0.42, 0.21, 0.1, 1.7)])).toMatchObject({ topStyle: 'halfzip', neck: 'buff' });
  expect(settle([{ ...lean(0, 0, 1), sleeves: 'long' }])).toMatchObject({ topStyle: 'sweater', neck: 'none', sleeves: 'long' });
  expect(settle([{ ...lean(0.6, 0.2, 0.1), sleeves: 'short' }]).topStyle).toBe('tee');
  expect(settle([{ ...lean(0, 0, 1), beard: 'moustache' }, { ...lean(0, 0, 1), beard: 'goatee' }]).beard).toBe('goatee');
  expect(settle([{ ...lean(0, 0, 1, 0, 0.9), beard: 'moustache' }]).beard).toBe('moustache');
});

it('something round the neck: easily said under a zip, only when clear on a t-shirt', () => {
  const top = (style: 'tee' | 'zip'): Kinds => ({ ...seen().kinds, topStyle: { tee: 0, sweater: 0, halfzip: 0, zip: 0, hoodie: 0, shirt: 0, [style]: 1 }, neck: { none: 0.1, collar: 0, tie: 0, buff: 0.2, scarf: 0.7 } });
  expect(decide(say({ wrapped: 1.5, sleeves: 5 }, { kinds: top('zip'), forearms: 1 })).neck).toBe('buff');
  expect(decide(say({ wrapped: 1.5 }, { kinds: top('tee') })).neck).toBe('none');
  expect(decide(say({ wrapped: 3 }, { kinds: top('tee') })).neck).toBe('scarf');
  expect(decide(say({ wrapped: 0, sleeves: 5 }, { kinds: top('zip'), forearms: 1 })).neck).toBe('none');
});

it('a helmet is no cap: it is left out', () => expect(decide(say({ otherHat: 8 }, { onHead: 0.9 }))).not.toHaveProperty('hat'));

it('hair is not guessed when the top of the head is outside the picture', () => {
  const cut = decide(say({ beard: 4, longHair: -4 }, { crown: false }));
  expect(cut).not.toHaveProperty('hairStyle');
  expect(cut.hair).toBe(cut.beardColor);
  const { kinds } = seen();
  expect(decide(say({ beard: 4 }, { crown: false, kinds: { ...kinds, hairline: { bald: 0.95, sides: 0, hair: 0.05, hat: 0 } } })).hairStyle).toBe('sides');
});

it('four ages, a child never gets a beard, and one odd look does not make somebody older', () => {
  const at = (year: 5 | 8 | 14 | 40) => decide(say({ beard: 9 }, { kinds: aged(year) }));
  expect(([5, 8, 14, 40] as const).map((y) => at(y).age)).toEqual(['little', 'kid', 'teen', 'adult']);
  for (const y of [5, 8] as const) expect(at(y).beard).toBe('none');
  expect(settle([at(5), at(5), at(8), at(5), at(5)]).age).toBe('little');
});

it('the words decide on dark or light skin more than the light on the face does', () => {
  const step = (m: Measures) => SKIN.findIndex((p) => p.hex === decide(m).skin);
  const dark = { darkSkin: 4, darkBust: 4 }, light = { darkSkin: -3, darkBust: -3 };
  expect(step(say(dark, { skin: [60, 15, 20] }))).toBeGreaterThanOrEqual(7); // dark skin in the sun
  expect(step(say(light, { skin: [45, 15, 20] }))).toBeLessThanOrEqual(3); // light skin in the shade
});

it('build stays mild', () => {
  for (const trunk of [0.1, 0.5, 0.74, 1, 3]) {
    const { build } = decide(say({}, { trunk }));
    expect(build).toBeGreaterThanOrEqual(0.85);
    expect(build).toBeLessThanOrEqual(1.25);
  }
});

it('a jacket worn open: its own cloth on the arms and both sides, the t-shirt down the middle', () => {
  const wear = (down: Down | undefined, words: Partial<Record<Word, number>>) => decide(say({ sleeves: 5, ...words }, { forearms: 1, layers: measure(draw(wholeOf(body, W, H), '#e8b48c', down), draw(headOf(body, W, H), '#e8b48c'), NOTHING, body, W, H).layers }));
  const front = { from: 0, to: 1, wide: 0.25, hex: '#dcc7a3' };
  expect(wear(front, { open: 1 })).toMatchObject({ over: 'jacket', top: '#dcc7a3', overColor: '#d9483b', sleeves: 'long', topStyle: 'tee' });
  expect(wear(front, { open: -3 })).toMatchObject({ over: 'none' }); // a tie
  expect(wear({ ...front, from: 0.4, to: 0.5, wide: 0.18 }, { open: 1 })).toMatchObject({ over: 'none' }); // a print
  expect(wear(front, { open: 0.5, sleeves: -5 })).toMatchObject({ over: 'jacket', sleeves: 'up' });
  expect(wear(undefined, { open: 3 })).toMatchObject({ over: 'none', top: '#d9483b' });
});

it('the t-shirt under a jacket has the colour that was seen under the jacket', () => {
  const open = { over: 'jacket', top: '#dcc7a3', overColor: '#34457a' } as const, closed = { over: 'none', top: '#34457a' } as const;
  expect(settle([open, open, closed])).toEqual(open);
  expect(settle([closed, closed, open])).toMatchObject(closed);
});
