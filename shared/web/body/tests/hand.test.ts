import { expect, it } from 'vitest';
import { createRng } from '../../rng.ts';
import { handBoxes, type Body } from '../contract.ts';
import { CalmFists, curlOf, handsAs, type HandsSeen } from '../hand.ts';
import { Hands } from '../hands.ts';
import { Puppet } from '../puppet.ts';
import { scriptedBody } from '../scripted.ts';

const STEP = 0.1;
const left = (curl: number, sure = 1): HandsSeen => ({ left: { curl, sure }, right: null });
const play = (calm: CalmFists, looks: (HandsSeen | null)[], from = 0) => looks.map((s, i) => calm.update(s, from + i * STEP).left);

it('measures how far the fingers are bent', () => {
  const hand = (tip: (x: number) => [number, number]) => {
    const p = new Array<number>(63).fill(0);
    [5, 9, 13, 17].forEach((k, i) => { const x = i - 1.5; p.splice(k * 3, 3, x, 10, 0); p.splice((k + 1) * 3, 3, x, 14, 0); p.splice((k + 3) * 3, 3, ...tip(x), 0); });
    return curlOf(p);
  };
  expect(hand((x) => [x, 20])).toBeLessThan(0.1);
  expect(hand((x) => [x, 9])).toBeGreaterThan(0.9);
  expect(curlOf(new Array<number>(63).fill(0))).toBe(0); // no numbers, no NaN
});

it('a clear look counts at once, a doubtful one the third time', () => {
  expect(play(new CalmFists(), [left(0.1), left(0.9), left(0.1)])).toEqual([0, 1, 0]);
  expect(play(new CalmFists(), [left(0.1), left(0.7), left(0.7), left(0.7), left(0.4), left(0.4), left(0.4)])).toEqual([0, 0, 0, 1, 1, 1, 0]);
  expect(play(new CalmFists(), [left(0.1), left(0.9, 0.5), left(0.1), left(0.9, 0.5), left(0.1)])).toEqual([0, 0, 0, 0, 0]); // blurred
});

it('a hand at rest does not flicker', () => { // the trembling is that of the photos' worst fifth: standard deviation 0.055
  const rng = createRng(3), noise = () => (rng() + rng() + rng() - 1.5) * 0.11, changes = (at: number) => play(new CalmFists(), Array.from({ length: 600 }, () => left(at + noise()))).filter((v, i, all) => i && v !== all[i - 1]).length;
  expect(changes(0.55)).toBeLessThan(6); // in a minute
  expect(changes(0.45)).toBeLessThan(6);
});

it('nothing is known of a hand that is hidden, and it does not come back as it was', () => {
  const calm = new CalmFists();
  play(calm, [left(0.9)]);
  expect(play(calm, [left(0.1, 0.1), null, null, null, null, null, null], STEP)).toEqual([1, 1, 1, 1, 1, 1, null]);
  expect(play(calm, [left(0.5)], 2)).toEqual([0]);
});

it('the same look again is not a second look', () => {
  const calm = new CalmFists(), look = left(0.7);
  play(calm, [left(0.1)]);
  expect(play(calm, [look, look, look], STEP)).toEqual([0, 0, 0]);
});

it('reaches the pose, each hand on its own side', () => {
  expect(new Puppet(0, 1).update(scriptedBody({ fists: { left: 1, right: 0 } }, 0, 1), 0)!.fists).toEqual({ left: 1, right: 0 });
  expect(new Puppet(0, 1).update(scriptedBody({}, 0, 1), 0)!.fists).toEqual({ left: null, right: null });
});

const marks = (at: Record<number, [number, number]>, hidden: number[] = []) => Array.from({ length: 33 }, (_, i) => ({ x: at[i]?.[0] ?? 0.5, y: at[i]?.[1] ?? 0.5, visibility: hidden.includes(i) ? 0.1 : 1 }));
const RAISED: Record<number, [number, number]> = { 11: [0.55, 0.4], 12: [0.45, 0.4], 23: [0.55, 0.65], 24: [0.45, 0.65], 13: [0.6, 0.4], 15: [0.6, 0.25], 17: [0.605, 0.2], 19: [0.5975, 0.2], 14: [0.4, 0.5], 16: [0.4, 0.65], 18: [0.4, 0.7], 20: [0.4, 0.7] };
it('looks for a hand past the wrist, turned the way it points', () => {
  const { left: up, right: down } = handBoxes(marks(RAISED), 0, 1, 0, 1280, 720);
  expect(up!.size).toBeCloseTo(128);
  expect(up!.x).toBeCloseTo(0.6);
  expect(up!.y).toBeCloseTo(0.25 - (0.275 * 128) / 720);
  expect(up!.angle).toBeCloseTo(0);
  expect(down!.y).toBeGreaterThan(0.65);
  expect(Math.abs(down!.angle)).toBeCloseTo(Math.PI);
  expect(handBoxes(marks(RAISED), 0, 3, 0, 1280, 720).left!.x).toBeCloseTo(2 / 3 + 0.2, 1); // lane 0 is on the right of the camera's picture
});
it('and not when it is hidden, outside the picture or too far away', () => {
  expect(handBoxes(marks(RAISED, [15]), 0, 1, 0, 1280, 720)).toMatchObject({ left: null, right: {} });
  expect(handBoxes(marks({ ...RAISED, 16: [0.4, 0.99], 18: [0.4, 1.05], 20: [0.4, 1.05] }), 0, 1, 0, 1280, 720).right).toBeNull();
  expect(handBoxes(marks(RAISED), 0, 1, 0, 400, 225)).toEqual({ left: null, right: null });
});

it('takes the lanes in turns, a player without hands in the picture left out', () => {
  const sent: { boxes: unknown }[] = [], port = { postMessage: (m: object) => { if ('frame' in m) sent.push(m as never); }, terminate: () => {}, onmessage: null as ((e: MessageEvent) => void) | null, onerror: null };
  const hands = new Hands(3, port as unknown as Worker), say = (data: object) => port.onmessage!({ data } as MessageEvent), frame = { clone: () => ({ close() {} }) } as unknown as VideoFrame;
  const box = (x: number) => ({ left: { x, y: 0, size: 90, angle: 0 }, right: null }), boxes = [box(0), { left: null, right: null }, box(2)];
  const show = (now: number): Body[] => { const bodies = [0, 1, 2].map((i) => scriptedBody({}, i, 3)); hands.update(frame, bodies, boxes, now); return bodies; };
  const t = performance.now(), answer = () => say({ seen: handsAs({ left: 1 }), tookMs: 9 });
  say({ ready: true });
  show(t); show(t + 5); answer();
  expect(show(t + 33).map((b) => b.hands?.left?.curl)).toEqual([0.9, undefined, undefined]);
  answer(); show(t + 66); show(t + 100); answer(); show(t + 133);
  expect(sent.map((s) => boxes.indexOf(s.boxes as never))).toEqual([0, 2, 0, 2]);
});
