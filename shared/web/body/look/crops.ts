/** Which parts of the picture to look at: the head and the whole body, both square. Pure maths, in the camera's own pixels. */
import { OVER, sliceOf, type Body, type JointName } from '../contract.ts';

export interface Square { x: number; y: number; size: number }
export interface Spot { x: number; y: number }

/** A joint in the camera's own picture: the body comes from the mirror. */
export function spot(body: Body, name: JointName, width: number, height: number): Spot {
  return { x: (1 - body[name].x) * width, y: body[name].y * height };
}
const between = (a: Spot, b: Spot): Spot => ({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 });

/** `unit`: from the nose down to the shoulders, the size everything on a head is measured in. A bowed head keeps a usable one. */
export function headOf(body: Body, width: number, height: number): Square & { unit: number } {
  const at = (n: JointName) => spot(body, n, width, height), nose = at('nose');
  const neck = between(at('leftShoulder'), at('rightShoulder')), hips = between(at('leftHip'), at('rightHip'));
  const unit = Math.max(neck.y - nose.y, 0.45 * Math.hypot(neck.x - hips.x, neck.y - hips.y));
  return { x: nose.x - 1.25 * unit, y: nose.y - 1.5 * unit, size: 2.5 * unit, unit };
}

export function wholeOf(body: Body, width: number, height: number): Square {
  const { x, y, size, unit } = headOf(body, width, height);
  const all = (Object.keys(body) as JointName[]).map((n) => spot(body, n, width, height));
  const left = Math.min(x + 0.3 * unit, ...all.map((p) => p.x)), right = Math.max(x + size - 0.3 * unit, ...all.map((p) => p.x));
  const top = Math.min(y + 0.2 * unit, ...all.map((p) => p.y)), low = Math.max(...all.map((p) => p.y)) + 0.35 * unit; // the feet end below the ankles
  const side = Math.max(right - left, low - top) * 1.04;
  return { x: (left + right - side) / 2, y: (top + low - side) / 2, size: side };
}

/** What of the picture may be shown: the lane and half of its neighbours', as the trackers do. The rest may be somebody else. */
export const laneOf = (lane: number, lanes: number, width: number) => sliceOf(lane, lanes, width, OVER / 2);
