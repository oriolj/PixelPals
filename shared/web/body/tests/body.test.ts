import { expect, it } from 'vitest';
import { JOINTS, oneLaneEach, OVER, sliceOf, toBody, type Body } from '../contract.ts';
import { Stats } from '../stats.ts';

const marks = (x: number, y = 0.5) => Array.from({ length: 33 }, () => ({ x, y, visibility: 0.9 }));
const answer = (ms: number, ...present: boolean[]) => ({
  bodies: present.map((p, i) => (p ? toBody(marks(0.5), i, present.length) : null)), capturedAt: ms - 60, doneAt: ms, tookMs: 20,
});

it('lane 0 is the left of the TV, so the right of the camera picture', () => {
  expect(sliceOf(0, 3, 1200)).toEqual({ x: 800, width: 400 });
  expect(sliceOf(2, 3, 1200)).toEqual({ x: 0, width: 400 });
  expect(sliceOf(1, 3, 1200, 0.5)).toEqual({ x: 200, width: 800 }); // with half of each neighbour
  expect(sliceOf(2, 3, 1200, 0.5)).toEqual({ x: 0, width: 600 }); // the picture ends there
});

it('a point in a slice lands where a mirror shows it', () => {
  for (const over of [0, OVER]) for (const lanes of [1, 2, 3, 4]) for (let lane = 0; lane < lanes; lane++) {
    const slice = sliceOf(lane, lanes, 1200, over);
    const inPicture = (slice.x + 0.25 * slice.width) / 1200;
    const body = toBody(marks(0.25, 0.7), lane, lanes, over);
    for (const name of JOINTS) {
      expect(body[name].x).toBeCloseTo(1 - inPicture);
      expect(body[name].y).toBe(0.7);
    }
  }
});

/** A body standing at x with a torso 0.25 high, in a 16:9 picture. */
function person(x: number, sure = 0.9): Body {
  const body = toBody(marks(0.5), 0, 1);
  for (const name of JOINTS) body[name] = { x, y: name.endsWith('Shoulder') ? 0.3 : 0.55, sure };
  return body;
}
const lanesOf = (bodies: (Body | null)[], before: (Body | null)[] = []) => oneLaneEach(bodies, before, 16 / 9).map((b) => !!b);

it('somebody on the line is in one lane, and does not flicker between two', () => {
  expect(lanesOf([person(0.48), person(0.51)])).toEqual([true, false]);
  expect(lanesOf([null, person(0.46)])).toEqual([false, false]); // an empty lane that sees the neighbour's arm
  expect(lanesOf([person(0.52), person(0.52)], [person(0.49), null])).toEqual([true, false]);
  expect(lanesOf([person(0.56), person(0.56)], [person(0.55), null])).toEqual([true, false]);
  expect(lanesOf([person(0.62), person(0.62)], [person(0.59), null])).toEqual([false, true]); // really gone over
  expect(lanesOf([null, person(0.6), person(0.63, 0.5)])).toEqual([false, true, false]);
  expect(lanesOf([person(0.75), null], [person(0.4), null])).toEqual([false, false]); // a tracker that jumped to the neighbour
});

it('a player who leaves does not take the neighbour along', () => {
  // the first one walked off, and that tracker now sees the neighbour, who leans over the line
  expect(lanesOf([person(0.45), person(0.45)], [person(0.2), person(0.47)])).toEqual([false, true]);
});

it('hips that are only guessed do not move somebody to another lane', () => {
  const b = person(0.4);
  b.leftHip = b.rightHip = { x: 0.9, y: 0.9, sure: 0.1 };
  expect(lanesOf([b, null], [person(0.4), null])).toEqual([true, false]);
});

it('two people side by side stay two', () => {
  expect(lanesOf([person(0.42), person(0.55)])).toEqual([true, true]);
  expect(lanesOf([person(0.2), null, person(0.8)])).toEqual([true, false, true]);
});

it('counts a lane from its first body, and a gap only when the body comes back', () => {
  const stats = new Stats(2);
  for (let i = 0; i < 10; i++) stats.tracked(answer(i * 100, false, false));
  expect(stats.report().lanes[0].seen).toBeNull();
  for (let i = 10; i < 20; i++) stats.tracked(answer(i * 100, i < 13 || i > 15, false));
  expect(stats.report().lanes[0]).toEqual({ seen: 0.7, longestGap: 400 });
  for (let i = 20; i < 60; i++) stats.tracked(answer(i * 100, false, false));
  expect(stats.report().lanes[0]).toEqual({ seen: 0.7, longestGap: 400 });
  expect(stats.report().lanes[1].seen).toBeNull();
});

it('reports rates and the camera-to-skeleton delay', () => {
  const stats = new Stats(1);
  for (let i = 0; i < 60; i++) { stats.frame(i * 20); if (i % 2) stats.tracked(answer(i * 20, true)); }
  const r = stats.report();
  expect(r.camera).toBeCloseTo(50);
  expect(r.tracked).toBeCloseTo(25);
  expect(r.delay.median).toBe(60);
  expect(r.work).toBe(20);
});
