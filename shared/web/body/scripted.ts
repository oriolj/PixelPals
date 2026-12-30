/** Bodies without a camera, in the tracker's own terms: for the keyboard, pads, bots, demos and tests. */
import { seenAs, type Face } from './face.ts';
import { handsAs, type Side } from './hand.ts';
import { JOINTS, type Body, type JointName } from './contract.ts';

export interface Puppeteer {
  /** Where each hand points from its shoulder, length <= 1, y UP. Absent: hanging down. */
  left?: { x: number; y: number }; right?: { x: number; y: number };
  /** Both upper arms level to the sides, the forearms straight up (1) or down (-1). Goes before `left` and `right`. */
  bent?: 1 | -1;
  /** Torsos off the ground. */
  lift?: number;
  /** Torsos to the side. */
  step?: number;
  /** Radians, see head.ts. Absent: it looks where the hands point. */
  head?: { turn: number; nod: number; tilt: number };
  /** Absent: not known, the avatar blinks and smiles by itself. */
  face?: Partial<Face>;
  /** 0 an open hand, 1 a fist. Absent: not known. */
  fists?: Partial<Record<Side, number>>;
}
const TORSO = 0.22; // of the picture's height
const AT: Record<JointName, [number, number]> = { // torsos from the hips, y down
  nose: [0, -1.5], leftShoulder: [-0.35, -1], rightShoulder: [0.35, -1], leftElbow: [-0.5, -0.45], rightElbow: [0.5, -0.45],
  leftHand: [-0.55, 0.1], rightHand: [0.55, 0.1], leftHip: [-0.2, 0], rightHip: [0.2, 0],
  leftKnee: [-0.22, 0.9], rightKnee: [0.22, 0.9], leftFoot: [-0.25, 1.85], rightFoot: [0.25, 1.85],
};
const ARM = 1.15;

export function scriptedBody(p: Puppeteer, lane: number, lanes: number, ratio = 16 / 9): Body {
  const body = {} as Body, middle = (lane + 0.5) / lanes;
  for (const n of JOINTS) {
    let [x, y] = AT[n];
    const arm = n.startsWith('left') ? p.left : p.right;
    if (arm && (n.endsWith('Hand') || n.endsWith('Elbow'))) {
      const far = n.endsWith('Hand') ? ARM : ARM / 2;
      x = (n.startsWith('left') ? -0.35 : 0.35) + arm.x * far;
      y = -1 - arm.y * far;
    }
    if (p.bent && /Hand|Elbow/.test(n)) { x = (n.startsWith('left') ? -1 : 1) * 0.88; y = n.endsWith('Hand') ? -1 - 0.62 * p.bent : -1; }
    body[n] = { x: middle + ((x + (p.step ?? 0)) * TORSO) / ratio, y: 0.52 + (y - (p.lift ?? 0)) * TORSO, sure: 1 };
  }
  const arms = [p.left, p.right].filter((arm) => arm !== undefined), sum = (k: 'x' | 'y') => arms.reduce((s, arm) => s + arm[k], 0) / Math.max(1, arms.length);
  const head = p.head ?? { turn: 0.5 * sum('x'), nod: -0.25 * sum('y'), tilt: -0.12 * sum('x') };
  body.head = { ...head, x: body.nose.x, y: body.nose.y };
  if (p.face) body.face = seenAs({ left: 0, right: 0, mouth: 0, smile: 0, brows: 0, ...p.face }, head);
  if (p.fists) body.hands = handsAs(p.fists);
  return body;
}
