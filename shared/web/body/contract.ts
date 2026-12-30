/**
 * Bodies as a game sees them. Pure types and maths: no camera, no MediaPipe, no DOM.
 *
 * The picture is a MIRROR: x runs 0 (left on the TV) to 1, y runs 0 (top) to 1 (down). A player who
 * lifts the right hand sees it go up on the right. `left` / `right` in a joint's name are the player's own.
 *
 * Each player stands in a LANE, an equal vertical slice of the picture, lane 0 on the left of the TV.
 * There is one tracker per lane: MediaPipe asked for three people in one picture finds only the biggest.
 */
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
export const BONES: readonly [JointName, JointName][] = [
  ['leftShoulder', 'rightShoulder'], ['leftHip', 'rightHip'],
  ['leftShoulder', 'leftElbow'], ['leftElbow', 'leftHand'], ['rightShoulder', 'rightElbow'], ['rightElbow', 'rightHand'],
  ['leftShoulder', 'leftHip'], ['rightShoulder', 'rightHip'],
  ['leftHip', 'leftKnee'], ['leftKnee', 'leftFoot'], ['rightHip', 'rightKnee'], ['rightKnee', 'rightFoot'],
];

/** `sure` 0..1: how sure the tracker is that the joint is in the picture and not hidden. */
export interface Joint { x: number; y: number; sure: number }
export type Body = Record<JointName, Joint>;
/** Below this a joint is a guess: do not draw it or act on it. */
export const SURE = 0.5;

export interface Slice { x: number; width: number }
/** Where lane `lane` is in the camera's own picture (not mirrored), in pixels. */
export function sliceOf(lane: number, lanes: number, width: number): Slice {
  const w = width / lanes;
  return { x: (lanes - 1 - lane) * w, width: w };
}

/** One lane's MediaPipe landmarks (0..1 inside its slice) as a body in the mirror. */
export function toBody(marks: readonly { x: number; y: number; visibility?: number }[], lane: number, lanes: number): Body {
  const body = {} as Body;
  for (const name of JOINTS) {
    const m = marks[SOURCE[name]];
    body[name] = { x: (lane + 1 - m.x) / lanes, y: m.y, sure: m.visibility ?? 0 };
  }
  return body;
}

/** Closer than this (in torso lengths, middle to middle) two bodies are one person seen from two lanes. */
const SAME = 0.75;
/** How much surer the other lane must be to take a person over. */
const STAY = 0.15;

function middle(body: Body, ratio: number) {
  const { leftShoulder: a, rightShoulder: b, leftHip: c, rightHip: d } = body;
  const top = { x: ((a.x + b.x) / 2) * ratio, y: (a.y + b.y) / 2 }, low = { x: ((c.x + d.x) / 2) * ratio, y: (c.y + d.y) / 2 };
  return { x: (top.x + low.x) / 2, y: (top.y + low.y) / 2, torso: Math.hypot(top.x - low.x, top.y - low.y) };
}
const sureness = (body: Body) => JOINTS.reduce((sum, name) => sum + body[name].sure, 0) / JOINTS.length;

/**
 * Somebody on the line between two lanes is found by both trackers. Leave that person in one: the lane that
 * sees them best, or the one that had them. `had`: who was in each lane before. `ratio`: picture width / height.
 */
export function oneLaneEach(bodies: readonly (Body | null)[], had: readonly boolean[], ratio: number): (Body | null)[] {
  const out = [...bodies];
  for (let i = 0; i + 1 < out.length; i++) {
    const a = out[i], b = out[i + 1];
    if (!a || !b) continue;
    const p = middle(a, ratio), q = middle(b, ratio);
    if (Math.hypot(p.x - q.x, p.y - q.y) > SAME * Math.max(p.torso, q.torso)) continue;
    const lead = sureness(a) + (had[i] ? STAY : 0) - sureness(b) - (had[i + 1] ? STAY : 0);
    out[lead >= 0 ? i + 1 : i] = null;
  }
  return out;
}
