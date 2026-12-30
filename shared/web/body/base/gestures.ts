/**
 * The gestures that mean the same in every body game. Pure: poses in, how far each one is held out.
 *   ready  both arms stretched up   yes, this is me, let us start
 *   again  a hand on the nose and the other one up      the head swells and bursts, and the new one is a new look at the player
 *   strong elbows out at the shoulders, forearms up; droop: forearms down. For the games to use, they mean nothing in a menu
 *   pause  arms crossed in an X, hands at the shoulders     the menu; in a menu: back
 * They are held, not flicked: a small child does them slowly, and nobody does them by accident.
 */
import type { Point, Pose } from '../puppet.ts';

export type Gesture = 'ready' | 'again' | 'pause' | 'strong' | 'droop';
/** `amount`: 0 nothing .. 1 done. `done`: in this one update. `burst`: seconds since the head burst. */
export interface Held { amount: Record<Gesture, number>; done: Gesture | null; /** Being made now, whether or not it means something here. */ on: Gesture | null; burst: number }
export const IDLE: Readonly<Held> = { amount: { ready: 0, again: 0, pause: 0, strong: 0, droop: 0 }, done: null, on: null, burst: Infinity };

const HOLD: Record<Gesture, number> = { again: 2.6, pause: 1, ready: 1.2, strong: 0.6, droop: 0.6 }; // seconds; in the order in which they win
const FORGET = 1.4; // it runs back faster than it fills
/** Seconds without a head, and until the new one is there. */
export const HEADLESS = 1, REGROWN = 1.6;

/** How big a head is drawn: 1 as always, 3 about to burst, 0 none. */
export function headSize({ amount, burst }: Pick<Held, 'amount' | 'burst'>): number {
  if (burst < HEADLESS) return 0;
  if (burst < REGROWN) { const t = (burst - HEADLESS) / (REGROWN - HEADLESS) - 1; return 1 + 2.7 * t ** 3 + 1.7 * t ** 2; } // a little too far, and back
  return 1 + 2 * amount.again ** 1.4;
}

/** Stretched: with the elbows at the shoulders it is `strong`. */
export function armsUp({ joints: j }: Pose, before = false): boolean {
  return Math.min(j.leftHand.y, j.rightHand.y) > j.nose.y + (before ? -0.1 : 0.05) && Math.min(j.leftElbow.y - j.leftShoulder.y, j.rightElbow.y - j.rightShoulder.y) > (before ? 0.15 : 0.25);
}
/** Both upper arms level and out to the sides, both forearms straight up (1) or down (-1). */
function bent({ joints: j }: Pose, way: 1 | -1, before: boolean): boolean {
  const more = before ? 0.1 : 0;
  return ([['left', -1], ['right', 1]] as const).every(([s, out]) => {
    const shoulder = j[`${s}Shoulder`], elbow = j[`${s}Elbow`], hand = j[`${s}Hand`];
    return Math.abs(elbow.y - shoulder.y) < 0.22 + more && (elbow.x - shoulder.x) * out > 0.2 - more && (hand.y - elbow.y) * way > 0.3 - more && Math.abs(hand.x - elbow.x) < 0.3 + more;
  });
}

/** `before`: it was held already, then a little less is enough. The tracker sees a hand before a face or a chest badly. Distances in torsos. */
const SHAPE: Record<Gesture, (pose: Pose, before: boolean) => boolean> = {
  ready: (pose, before) => armsUp(pose, before),
  strong: (pose, before) => bent(pose, 1, before),
  droop: (pose, before) => bent(pose, -1, before),
  again({ joints: { nose, leftHand, rightHand } }, before) {
    const near = (h: Point) => Math.hypot(h.x - nose.x, h.y - nose.y) < (before ? 0.62 : 0.42), up = (h: Point) => h.y > nose.y + (before ? 0.1 : 0.3);
    return (near(leftHand) && up(rightHand)) || (near(rightHand) && up(leftHand));
  },
  // Arms that are only folded have their hands lower, at the elbows.
  pause({ joints: { nose, leftShoulder, rightShoulder, leftHand, rightHand } }, before) {
    const y = (leftShoulder.y + rightShoulder.y) / 2, low = y - (before ? 0.4 : 0.3);
    return leftHand.x - rightHand.x > (before ? 0.05 : 0.18) && [leftHand, rightHand].every((h) => h.y > low && h.y < nose.y + 0.1) && Math.abs(leftHand.y - rightHand.y) < 0.4;
  },
};

/** One player's. */
export class Gestures {
  private spent: Gesture | null = null; // done, and not let go since
  private readonly held: Held = structuredClone(IDLE);

  update(pose: Pose | null, dt: number, allowed: readonly Gesture[]): Held {
    const { held } = this, now = pose?.seen ? (Object.keys(HOLD) as Gesture[]).find((g) => SHAPE[g](pose, held.on === g)) ?? null : null;
    held.on = now;
    if (now !== this.spent) this.spent = null;
    held.done = null;
    held.burst += dt;
    for (const g of Object.keys(HOLD) as Gesture[]) {
      const holds = now === g && this.spent !== g && allowed.includes(g) && held.burst > REGROWN;
      held.amount[g] = Math.max(0, Math.min(1, held.amount[g] + (dt / HOLD[g]) * (holds ? 1 : -FORGET)));
      if (!holds || held.amount[g] < 1) continue;
      held.done = this.spent = g;
      held.amount[g] = 0;
      if (g === 'again') held.burst = 0;
    }
    return held;
  }
}
