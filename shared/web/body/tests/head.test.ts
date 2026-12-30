import { expect, it } from 'vitest';
import { toBody } from '../contract.ts';
import { CalmHead, headOf, Spring, type Head } from '../head.ts';
import { Puppet } from '../puppet.ts';
import { scriptedBody } from '../scripted.ts';

const DEG = Math.PI / 180, RATIO = 16 / 9;
/** A head in space, seen by a camera that does not mirror: the player's left is on its right. */
function marks({ turn = 0, nod = 0, tilt = 0 }, at = { x: 0.5, y: 0.4 }, size = 0.05) {
  const face: Record<number, [number, number, number]> = { 0: [0, -0.15, 1.3], 2: [-0.4, 0.2, 1], 5: [0.4, 0.2, 1], 7: [-1, 0, 0], 8: [1, 0, 0] }; // in the mirror: right, up, to the camera
  const out = Array.from({ length: 33 }, () => ({ x: at.x, y: at.y, visibility: 1 }));
  for (const [n, [x, y, z]] of Object.entries(face)) {
    const y1 = y * Math.cos(nod) - z * Math.sin(nod), z1 = y * Math.sin(nod) + z * Math.cos(nod), x1 = x * Math.cos(turn) + z1 * Math.sin(turn);
    const X = x1 * Math.cos(tilt) - y1 * Math.sin(tilt), Y = x1 * Math.sin(tilt) + y1 * Math.cos(tilt);
    out[+n] = { x: at.x - (X * size) / RATIO, y: at.y - Y * size, visibility: 1 };
  }
  return out;
}
const read = (h: { turn?: number; nod?: number; tilt?: number }) => headOf(marks(h), RATIO)!;

it('reads which way a head turns, nods and tilts, as in a mirror', () => {
  const ahead = read({});
  expect(ahead.turn).toBeCloseTo(0, 5);
  for (const deg of [-40, -20, 20, 40]) {
    const { turn } = read({ turn: deg * DEG }), { tilt } = read({ tilt: deg * DEG });
    expect(turn / DEG / deg).toBeGreaterThan(0.7);
    expect(turn / DEG / deg).toBeLessThan(1.15);
    expect(tilt / DEG).toBeCloseTo(deg * 0.85, 0);
  }
  expect(read({ nod: 20 * DEG }).nod - ahead.nod).toBeGreaterThan(8 * DEG);
  expect(read({ nod: -20 * DEG }).nod - ahead.nod).toBeLessThan(-8 * DEG);
  expect(Math.abs(read({ tilt: 20 * DEG }).turn)).toBeLessThan(2 * DEG);
});

it('turning does not move the head to the side, and no face is no head', () => {
  expect(read({ turn: 0.6 }).x).toBeCloseTo(0.5, 5);
  const back = marks({});
  back[0].visibility = 0.1;
  expect(headOf(back, RATIO)).toBeNull();
  expect(toBody(back, 0, 1).head).toBeUndefined();
  const left = toBody(marks({ turn: 0.5 }, { x: 0.2, y: 0.4 }), 1, 2).head!; // lane 1 of 2 is the left half of the camera's picture
  expect(left.x).toBeCloseTo(0.9, 5);
  expect(left.turn).toBeGreaterThan(0.3);
});

const still: Head = { turn: 0, nod: 0.3, tilt: 0, x: 0, y: 0.5 };
/** 30 answers a second. */
const feed = (calm: CalmHead, n: number, from: number, head: (i: number) => Head | null) => Array.from({ length: n }, (_, i) => ({ ...calm.update(head(i), from + i / 30)! }));

it('trembling and one wild answer do not move the head, a real turn does', () => {
  const calm = new CalmHead(), noise = (i: number) => Math.sin(i * 12.9) * 0.025;
  const quiet = feed(calm, 90, 0, (i) => ({ ...still, turn: noise(i) + (i === 50 ? 0.8 : 0), nod: 0.3 + noise(i + 7), tilt: noise(i + 3) + (i === 50 ? -0.7 : 0) }));
  for (const h of quiet.slice(5)) for (const k of ['turn', 'nod', 'tilt'] as const) expect(Math.abs(h[k])).toBeLessThan(0.03);
  expect(feed(calm, 6, 3, () => ({ ...still, turn: 0.6 })).at(-1)!.turn).toBeGreaterThan(0.5);
});

it('a nod counts from how this player holds the head, and is not forgotten while it lasts', () => {
  const calm = new CalmHead();
  expect(Math.abs(feed(calm, 60, 0, () => still).at(-1)!.nod)).toBeLessThan(0.05);
  expect(feed(calm, 60, 2, () => ({ ...still, nod: 0.65 })).at(-1)!.nod).toBeGreaterThan(0.22);
});

it('a face that is lost goes back to the middle softly', () => {
  const calm = new CalmHead();
  feed(calm, 30, 0, () => ({ ...still, turn: 0.6 }));
  const after = feed(calm, 90, 1, () => null).map((h) => h.turn);
  expect(after[5]).toBeGreaterThan(0.5);
  expect(after.at(-1)).toBeLessThan(0.05);
  for (let i = 1; i < after.length; i++) expect(after[i - 1] - after[i]).toBeLessThan(0.07);
});

it('the spring starts softly, never overshoots, and is the same at 30 and 120 frames a second', () => {
  const run = (fps: number) => { const s = new Spring(); s.follow(0, 0, 11); return Array.from({ length: fps }, () => s.follow(1, 1 / fps, 11)); };
  const fast = run(120), slow = run(30);
  expect(fast[0]).toBeLessThan(0.01);
  expect(Math.max(...fast)).toBeLessThanOrEqual(1);
  expect(fast[59]).toBeCloseTo(slow[14], 5);
  expect(fast.at(-1)).toBeGreaterThan(0.99);
});

it('a puppet passes the head on, in torsos from the neck', () => {
  const puppet = new Puppet(0, 1), body = scriptedBody({ head: { turn: 0.5, nod: 0, tilt: 0 } }, 0, 1);
  const pose = puppet.update(body, 0)!;
  expect(pose.head!.turn).toBeGreaterThan(0.4);
  expect(pose.head!.y).toBeCloseTo(0.5, 1);
  const { head: _, ...faceless } = body;
  expect(new Puppet(0, 1).update(faceless, 0)!.head).toBeNull();
});
