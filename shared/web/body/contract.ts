/**
 * Bodies as a game sees them. Pure types and maths: no camera, no MediaPipe, no DOM.
 *
 * The picture is a MIRROR: x runs 0 (left on the TV) to 1, y runs 0 (top) to 1 (down). A player who
 * lifts the right hand sees it go up on the right. `left` / `right` in a joint's name are the player's own.
 *
 * Each player stands in a LANE, an equal vertical slice of the picture, lane 0 on the left of the TV.
 * There is one tracker per lane: MediaPipe asked for three people in one picture finds only the biggest.
 */
import type { FaceSeen } from './face.ts';
import type { HandsSeen, Side } from './hand.ts';
import { headOf, type Head } from './head.ts';

export const JOINTS = [
  'nose', 'leftShoulder', 'rightShoulder', 'leftElbow', 'rightElbow', 'leftHand', 'rightHand',
  'leftHip', 'rightHip', 'leftKnee', 'rightKnee', 'leftFoot', 'rightFoot',
] as const;
export type JointName = (typeof JOINTS)[number];
/** MediaPipe's index of each joint. A hand is the index knuckle, a foot is the ankle. */
const SOURCE: Record<JointName, number> = {
  nose: 0, leftShoulder: 11, rightShoulder: 12, leftElbow: 13, rightElbow: 14, leftHand: 19, rightHand: 20,
  leftHip: 23, rightHip: 24, leftKnee: 25, rightKnee: 26, leftFoot: 27, rightFoot: 28,
};
/** A fast hand blurs the knuckle first: the wrist will do. */
const SPARE: Partial<Record<JointName, number>> = { leftHand: 15, rightHand: 16 };
export const BONES: readonly [JointName, JointName][] = [
  ['leftShoulder', 'rightShoulder'], ['leftHip', 'rightHip'],
  ['leftShoulder', 'leftElbow'], ['leftElbow', 'leftHand'], ['rightShoulder', 'rightElbow'], ['rightElbow', 'rightHand'],
  ['leftShoulder', 'leftHip'], ['rightShoulder', 'rightHip'],
  ['leftHip', 'leftKnee'], ['leftKnee', 'leftFoot'], ['rightHip', 'rightKnee'], ['rightKnee', 'rightFoot'],
];

/** `sure` 0..1: how sure the tracker is that the joint is in the picture and not hidden. */
export interface Joint { x: number; y: number; sure: number }
/** `head`, `face`, `hands`: only when they are seen. */
export type Body = Record<JointName, Joint> & { head?: Head; face?: FaceSeen; hands?: HandsSeen };
/** Below this a joint is a guess: do not draw it or act on it. */
export const SURE = 0.5;

export interface Slice { x: number; width: number }
/**
 * How far a tracker looks past the lines of its lane, in lanes, while it has a player: an arm or a step may cross.
 * Without a player it looks between its lines only, or it would find the neighbour.
 */
export const OVER = 0.5;
/** Where lane `lane` is in the camera's own picture (not mirrored), in pixels; `over`: with that much of its neighbours. */
export function sliceOf(lane: number, lanes: number, width: number, over = 0): Slice {
  const w = width / lanes, from = Math.max(0, lanes - 1 - lane - over), to = Math.min(lanes, lanes - lane + over);
  return { x: from * w, width: (to - from) * w };
}

/** One lane's MediaPipe landmarks (0..1 inside its slice, `over` included) as a body in the mirror. `ratio`: the whole picture's width / height. */
export function toBody(marks: readonly { x: number; y: number; visibility?: number }[], lane: number, lanes: number, over = 0, ratio = 16 / 9): Body {
  const body = {} as Body, slice = sliceOf(lane, lanes, 1, over);
  for (const name of JOINTS) {
    const spare = marks[SPARE[name] ?? SOURCE[name]];
    let m = marks[SOURCE[name]];
    if ((m.visibility ?? 0) < SURE && (spare.visibility ?? 0) >= SURE) m = spare;
    body[name] = { x: 1 - slice.x - m.x * slice.width, y: m.y, sure: m.visibility ?? 0 };
  }
  const head = headOf(marks, ratio * slice.width);
  if (head) body.head = { ...head, x: 1 - slice.x - head.x * slice.width };
  return body;
}

/** A square of the camera's own picture (not mirrored): the middle as 0..1 of the picture, the side in its pixels. */
export interface Box { x: number; y: number; size: number }
/** From ear to ear, in pixels of the camera. Nearer the edge of what can be read: a blink is lost in the noise. */
const FACE_LEAST = 24;
/** Where to look for the face of the same landmarks as in `toBody`. null: not facing the camera, or too far to read. `width`, `height`: of the whole picture. */
export function faceBox(marks: readonly { x: number; y: number; visibility?: number }[], lane: number, lanes: number, over: number, width: number, height: number): Box | null {
  const [nose, earL, earR, a, b] = [marks[0], marks[7], marks[8], marks[11], marks[12]], slice = sliceOf(lane, lanes, 1, over);
  if ([nose, a, b].some((m) => (m.visibility ?? 0) < SURE)) return null;
  const far = (p: typeof nose, q: typeof nose) => Math.hypot((p.x - q.x) * slice.width * width, (p.y - q.y) * height);
  const head = Math.max(far(earL, earR), far(a, b) * 0.38); // from the side the ears are close together
  if (head < FACE_LEAST) return null;
  return { x: slice.x + ((nose.x + earL.x + earR.x) / 3) * slice.width, y: (nose.y + earL.y + earR.y) / 3, size: head * 2.4 };
}

/** A square round a hand, in the camera's own picture. `angle`: which way the hand points, 0 up, in radians clockwise. */
export interface HandBox extends Box { angle: number }
export type HandBoxes = Record<Side, HandBox | null>;
/** Between the shoulders, in pixels of the camera: about twice as long as the hand. With less it is a blot. */
const HAND_LEAST = 45;
/** Where to look for the hands of the same landmarks as in `toBody`: just past the wrists, as wide as the shoulders. null: hidden or out of the picture. */
export function handBoxes(marks: readonly { x: number; y: number; visibility?: number }[], lane: number, lanes: number, over: number, width: number, height: number): HandBoxes {
  const slice = sliceOf(lane, lanes, 1, over), at = (i: number) => ({ x: (slice.x + marks[i].x * slice.width) * width, y: marks[i].y * height }), sure = (...n: number[]) => n.every((i) => (marks[i].visibility ?? 0) >= SURE);
  const [a, b, c, d] = [11, 12, 23, 24].map(at);
  // Somebody seen from the side has narrow shoulders and hands as big as ever.
  const wide = Math.max(Math.hypot(a.x - b.x, a.y - b.y), sure(23, 24) ? 0.62 * Math.hypot((a.x + b.x - c.x - d.x) / 2, (a.y + b.y - c.y - d.y) / 2) : 0);
  const box = (elbow: number, wrist: number, little: number, index: number): HandBox | null => {
    if (wide < HAND_LEAST || !sure(11, 12, elbow, wrist)) return null;
    const e = at(elbow), w = at(wrist), p = at(little), i = at(index);
    // Half the way of the forearm and half that of the knuckles: each is noisy, or short, when it points at the camera.
    const arm = { x: w.x - e.x, y: w.y - e.y }, palm = { x: (2 * i.x + p.x) / 3 - w.x, y: (2 * i.y + p.y) / 3 - w.y };
    const m = Math.hypot(arm.x, arm.y), n = Math.hypot(palm.x, palm.y) || 1, trust = m > 0.3 * wide ? 1 / m : 0;
    const way = Math.atan2(palm.y / n + arm.y * trust, palm.x / n + arm.x * trust);
    const x = (w.x + Math.cos(way) * 0.275 * wide) / width, y = (w.y + Math.sin(way) * 0.275 * wide) / height;
    return x < 0 || x > 1 || y < 0 || y > 1 ? null : { x, y, size: wide, angle: way + Math.PI / 2 };
  };
  return { left: box(13, 15, 17, 19), right: box(14, 16, 18, 20) };
}

/** Closer than this (in torso lengths, middle to middle) two bodies are one person seen from two lanes. */
const SAME = 0.75;
/** A player whose middle is this far over the line, in lanes, has changed lanes. Less is leaning. Nobody arrives leaning. */
const LEAN = 0.2;

function middle(body: Body, ratio: number) {
  const { leftShoulder: a, rightShoulder: b, leftHip: c, rightHip: d } = body;
  const top = { x: ((a.x + b.x) / 2) * ratio, y: (a.y + b.y) / 2 };
  // Hips behind a table are a wild guess: go by the shoulders then.
  const low = Math.min(c.sure, d.sure) >= SURE ? { x: ((c.x + d.x) / 2) * ratio, y: (c.y + d.y) / 2 }
    : { x: top.x, y: top.y + Math.hypot((a.x - b.x) * ratio, a.y - b.y) * 1.4 };
  return { x: (top.x + low.x) / 2, y: (top.y + low.y) / 2, torso: Math.hypot(top.x - low.x, top.y - low.y) };
}

/**
 * Who belongs to which lane: it is the middle of the body that counts, never an arm. A body that went over to the next
 * lane is dropped from its old one, and somebody found by two trackers is left in one: the lane whose player was
 * nearest to there just before (`before`), else the one they stand in. `ratio`: picture width / height.
 */
export function oneLaneEach(bodies: readonly (Body | null)[], before: readonly (Body | null)[], ratio: number): (Body | null)[] {
  const { length } = bodies, at = bodies.map((b) => b && middle(b, ratio)), was = before.map((b) => b && middle(b, ratio));
  const out = bodies.map((b, i) => {
    const lane = at[i] ? (at[i].x / ratio) * length : 0, lean = was[i] ? LEAN : 0;
    return lane < i - lean || lane > i + 1 + lean ? null : b;
  });
  for (let i = 0; i + 1 < length; i++) {
    const p = at[i], q = at[i + 1];
    if (!out[i] || !out[i + 1] || !p || !q) continue;
    if (Math.hypot(p.x - q.x, p.y - q.y) > SAME * Math.max(p.torso, q.torso)) continue;
    const here = { x: (p.x + q.x) / 2, y: (p.y + q.y) / 2 }, far = (k: number) => (was[k] ? Math.hypot(was[k].x - here.x, was[k].y - here.y) : Infinity);
    const first = was[i] || was[i + 1] ? far(i) <= far(i + 1) : (here.x / ratio) * length < i + 1;
    out[first ? i + 1 : i] = null;
  }
  return out;
}
