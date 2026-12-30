import { expect, it } from 'vitest';
import type { Body, JointName } from '../../contract.ts';
import { scriptedBody } from '../../scripted.ts';
import { SKIN } from '../colour.ts';
import { headOf, laneOf, spot, wholeOf, type Square } from '../crops.ts';
import { decide } from '../decide.ts';
import { canLook } from '../find.ts';
import { measure, PART, SIDE, type Measures, type Patch } from '../measure.ts';
import { WORDS, type Word } from '../words.ts';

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

/** A drawn person: skin, brown hair, a red shirt with short sleeves, long navy trousers. */
function draw(from: Square, bare: string): Patch {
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
  const nose = at('nose');
  line({ x: nose.x, y: nose.y - 0.4 * u }, { x: nose.x, y: nose.y - 0.4 * u }, 0.5 * u, PART.hair, '#6f4a2c');
  line(nose, nose, 0.45 * u, PART.face, bare);
  return { rgba, part };
}
const seen = (bare = '#e8b48c') => measure(draw(wholeOf(body, W, H), bare), draw(headOf(body, W, H), bare), new Float32Array(512), new Float32Array(512), body, W, H);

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
  const m = measure(nothing, nothing, new Float32Array(512), new Float32Array(512), body, W, H);
  for (const key of ['skin', 'hair', 'hat', 'top', 'bottom', 'shoes', 'forearms', 'shins', 'trunk'] as const) expect(m[key]).toBe(null);
  const look = decide(m);
  for (const key of ['skin', 'hair', 'hatColor', 'top', 'bottom', 'shoes', 'build'] as const) expect(look).not.toHaveProperty(key);
});

/** The drawn person, with words that say so. */
const say = (words: Partial<Record<Word, number>>, more: Partial<Measures> = {}): Measures =>
  ({ ...seen(), words: { ...(Object.fromEntries(Object.keys(WORDS).map((w) => [w, -4])) as Record<Word, number>), ...words }, ...more });

it('a clear hat, glasses, beard and skirt are worn; of the faint ones only the glasses', () => {
  expect(decide(say({}))).toMatchObject({ hat: 'none', glasses: false, beard: 'none', skirt: false, child: false });
  expect(decide(say({ glasses: 4, beard: 4, skirt: 4 }))).toMatchObject({ glasses: true, beard: 'beard', skirt: true });
  const faint = decide(say({ glasses: 1.4, beard: 1, skirt: 1.7 }));
  expect(faint.glasses).toBe(true);
  for (const key of ['beard', 'skirt'] as const) expect(faint).not.toHaveProperty(key);
  expect(decide(say({ cap: 8, otherHat: 0 }, { onHead: 0.9 })).hat).toBe('cap');
  expect(decide(say({ beanie: 8, cap: 0, otherHat: 0 }, { onHead: 0.9 })).hat).toBe('beanie');
});

it('a helmet is no cap: it is left out', () => expect(decide(say({ otherHat: 8 }, { onHead: 0.9 }))).not.toHaveProperty('hat'));

it('a child never gets a beard', () => expect(decide(say({ child: 5, childFace: 5, beard: 9 }))).toMatchObject({ child: true, beard: 'none' }));

it('the words decide on dark or light skin more than the light on the face does', () => {
  const step = (m: Measures) => SKIN.findIndex((p) => p.hex === decide(m).skin);
  const dark = { darkSkin: 4, darkArms: 4 }, light = { darkSkin: -3, darkArms: -3 };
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
