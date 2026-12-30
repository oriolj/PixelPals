/**
 * A skeleton turned into something to play with, the same for a small child and an adult: distances in torsos
 * (shoulders to hips = 1), feet at height 0, y UP, x from the middle of the player's lane. Also finds jumps.
 *
 * Give it the tracker's body every tick, the same one again while there is no newer. Joints the tracker is
 * not sure of go back to a standing pose, so legs hidden by a table still look like legs.
 */
import { CalmFace, type Face } from './face.ts';
import { CalmFists, type Fists } from './hand.ts';
import { CalmHead, type Head } from './head.ts';
import { JOINTS, SURE, type Body, type Joint, type JointName } from './contract.ts';

export interface Point { x: number; y: number }
export interface Pose {
  joints: Record<JointName, Point>;
  /** Which way the head looks, without noise. null: the face has not been seen, go by the nose. */
  head: Head | null;
  /** Calm. null: not known, the avatar blinks and smiles by itself. */
  face: Face | null;
  /** 0 an open hand, 1 a fist, null: not known. Steady. */
  fists: Fists;
  /** Hips above (+) or below (-) where they are when standing. */
  rise: number;
  /** True for the one update in which a jump is noticed. */
  jumped: boolean;
  handsUp: boolean;
  /** False while the camera has lost them for a moment: still drawn, but nothing they do counts. */
  seen: boolean;
}
/** Hip height when standing, until the player's own legs have been seen (a child's are shorter for the torso). */
export const HIPS = 1.85;
const STANDING: Record<JointName, [number, number]> = {
  nose: [0, 1.5], leftShoulder: [-0.35, 1], rightShoulder: [0.35, 1], leftElbow: [-0.5, 0.45], rightElbow: [0.5, 0.45],
  leftHand: [-0.55, -0.1], rightHand: [0.55, -0.1], leftHip: [-0.2, 0], rightHip: [0.2, 0],
  leftKnee: [-0.22, -0.9], rightKnee: [0.22, -0.9], leftFoot: [-0.25, -HIPS], rightFoot: [0.25, -HIPS],
};
/** Legs are drawn this much shorter than they are: a toy's proportions, and the hands and the face get more of the screen. */
export const TOY_LEGS = 0.78;
const LOST_AFTER = 0.7;   // seconds without a body until the player is gone
const UNSEEN = 0.2;       // and until what they do stops counting
const HOLD = 0.25;        // a joint that is lost stays where it was this long, then goes back to standing
const JUMP = 0.25;        // torsos up, within JUMP_TIME, make a jump
const JUMP_TIME = 0.3;
const LANDED = 0.12;
/**
 * The tracker trembles by a few hundredths of a torso, most at the hands. A joint that is only that far from where it was drawn is
 * hardly followed; one that is further away has really moved, and is followed at once: no delay where it would be felt.
 */
const TREMBLE = { limb: [0.035, 0.17], rest: [0.022, 0.12] } as const;
const STEADY = 4;         // how fast a joint that only trembles is followed, per second
const REACH = 1.3;        // how far from the middle of the lane the hips may be

export class Puppet {
  private torso = 0;
  private rest = 0;       // the hips' picture height when standing
  private legs = HIPS;    // from the hips to the ground when standing
  private last: Body | null = null;
  private seenAt = -Infinity;
  private armed = true;
  private lately: { at: number; rise: number }[] = [];
  private readonly sureAt: Partial<Record<JointName, number>> = {};
  private readonly rel = {} as Record<JointName, Point>;
  private readonly drawn = {} as Record<JointName, Point>;
  private readAt = 0;
  private head = new CalmHead();
  private face = new CalmFace();
  private fists = new CalmFists();
  private pose: Pose | null = null;
  private readonly middle: number;
  private readonly ratio: number;

  /** `ratio`: width / height of the camera's picture. */
  constructor(lane: number, lanes: number, ratio = 16 / 9) {
    this.middle = ((lane + 0.5) / lanes) * ratio;
    this.ratio = ratio;
  }

  /** `now` in seconds. null = nobody there. */
  update(body: Body | null, now: number): Pose | null {
    if (body && body !== this.last && this.read(body, now)) this.seenAt = now;
    else if (this.pose) this.pose.jumped = false;
    this.last = body;
    if (this.pose) this.pose.seen = now - this.seenAt <= UNSEEN;
    if (now - this.seenAt > LOST_AFTER) { this.pose = null; this.torso = 0; }
    return this.pose;
  }

  private read(body: Body, now: number): boolean {
    const at = (j: Joint): Point => ({ x: j.x * this.ratio, y: j.y });
    const sure = (...names: JointName[]) => names.every((n) => body[n].sure >= SURE);
    if (!sure('leftShoulder', 'rightShoulder')) return false;
    const a = at(body.leftShoulder), b = at(body.rightShoulder);
    const neck = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
    // Hips out of the picture (at a desk): guess them from the shoulders.
    let hips: Point | null = null;
    if (sure('leftHip', 'rightHip')) {
      const c = at(body.leftHip), d = at(body.rightHip);
      hips = { x: (c.x + d.x) / 2, y: (c.y + d.y) / 2 };
    }
    const size = hips ? Math.hypot(neck.x - hips.x, neck.y - hips.y) : Math.hypot(a.x - b.x, a.y - b.y) * 1.4;
    if (size < 0.02) return false;
    const fresh = this.torso === 0;
    this.torso = fresh ? size : this.torso + (size - this.torso) * 0.05;
    const t = this.torso;
    hips ??= { x: neck.x, y: neck.y + t };
    const feet = (['leftFoot', 'rightFoot'] as const).filter((n) => body[n].sure >= SURE).map((n) => (at(body[n]).y - hips.y) / t);
    const legs = feet.length ? Math.max(0.5, Math.min(2.4, Math.max(...feet))) : null;
    if (fresh) { this.head = new CalmHead(); this.face = new CalmFace(); this.fists = new CalmFists(); this.rest = hips.y; this.legs = legs ?? HIPS; this.armed = true; this.lately = []; for (const n of JOINTS) this.rel[n] = { x: STANDING[n][0], y: STANDING[n][1] }; }

    const rise = (this.rest - hips.y) / t;
    // Follow somebody who walks nearer or further. Slowly while crouching, or standing up would be a jump.
    const follow = rise < -0.2 ? 0.005 : rise > 0.2 ? 0.02 : 0.08;
    this.rest += (hips.y - this.rest) * follow;
    if (legs) this.legs += (legs - this.legs) * follow;
    this.lately = this.lately.filter((l) => now - l.at <= JUMP_TIME);
    const jumped = this.armed && rise > JUMP && this.lately.some((l) => rise - l.rise > JUMP);
    if (jumped) this.armed = false;
    else if (rise < LANDED) this.armed = true;
    this.lately.push({ at: now, rise });

    const x = Math.max(-REACH, Math.min(REACH, (hips.x - this.middle) / t));
    const joints = {} as Record<JointName, Point>, still = 1 - Math.exp(-Math.min(0.2, now - this.readAt) * STEADY);
    this.readAt = now;
    for (const n of JOINTS) {
      const rel = this.rel[n];
      if (body[n].sure >= SURE) {
        const p = at(body[n]);
        this.sureAt[n] = now;
        rel.x = (p.x - hips.x) / t;
        rel.y = (hips.y - p.y) / t;
      } else if (now - (this.sureAt[n] ?? -Infinity) > HOLD) {
        rel.x += (STANDING[n][0] - rel.x) * 0.15;
        rel.y += (STANDING[n][1] - rel.y) * 0.15;
      }
      const y = rel.y < 0 && /Knee|Foot/.test(n) ? rel.y * TOY_LEGS : rel.y;
      const to = { x: x + rel.x, y: Math.max(0, this.legs * TOY_LEGS + rise + y) }, was = fresh ? to : this.drawn[n];
      const far = Math.hypot(to.x - was.x, to.y - was.y), [from, full] = /Hand|Elbow|Foot|Knee/.test(n) ? TREMBLE.limb : TREMBLE.rest;
      const moved = Math.max(0, Math.min(1, (far - from) / (full - from))), by = still + (1 - still) * moved;
      this.drawn[n] = joints[n] = { x: was.x + (to.x - was.x) * by, y: was.y + (to.y - was.y) * by };
    }
    const handsUp = joints.leftHand.y > joints.nose.y && joints.rightHand.y > joints.nose.y;
    const h = body.head, head = this.head.update(h ? { ...h, x: (h.x * this.ratio - neck.x) / t, y: (neck.y - h.y) / t } : null, now);
    this.pose = { joints, head, face: this.face.update(body.face ?? null, now), fists: this.fists.update(body.hands ?? null, now), rise, jumped, handsUp, seen: true };
    return true;
  }
}
