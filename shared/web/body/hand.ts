/**
 * Is a hand open or a fist? Pure: `curlOf` reads the hand model's answer, `CalmFists` makes one steady yes or no of many looks.
 * Measured on photos (docs/body-games.md): a raised hand is nearly always right; one that hangs, or holds something, is a guess more often.
 */

/** The player's own hands. */
export type Side = 'left' | 'right';
/** 0 open, 1 closed, null: not known. */
export type Fists = Record<Side, number | null>;
/** One look at a hand. `sure` 0..1: is there a hand at all? `curl`: 0 fingers stretched, about 0.9 a fist, 0.3 to 0.6 a hand at rest. */
export interface HandSeen { curl: number; sure: number }
/** One look at a player's hands. A new object for every look. */
export type HandsSeen = Record<Side, HandSeen | null>;

const WRIST = 0, KNUCKLES = [5, 9, 13, 17]; // MediaPipe's order: knuckle, two joints, tip

/** How far the four fingers are bent back towards the wrist, from the model's 21 points (x, y, z each): the thumb says little. */
export function curlOf(points: ArrayLike<number>): number {
  const way = (from: number, to: number) => [0, 1, 2].map((k) => points[to * 3 + k] - points[from * 3 + k]);
  let sum = 0;
  for (const knuckle of KNUCKLES) {
    const palm = way(WRIST, knuckle), finger = way(knuckle + 1, knuckle + 3), long = Math.hypot(...palm) * Math.hypot(...finger);
    const cos = long ? palm.reduce((s, v, k) => s + v * finger[k], 0) / long : 1;
    sum += Math.acos(Math.max(-1, Math.min(1, cos))) / Math.PI;
  }
  return sum / KNUCKLES.length;
}

const GONE = 0.6;                              // seconds without a look until nothing is known any more
const HAND = 0.3;                              // less sure than this: no hand
const OPEN = 0.48, CLOSED = 0.62;              // between them it stays what it was: a hand at rest is there
const CLEAR = { open: 0.25, closed: 0.78, sure: 0.8 }; // one such look is enough
const TIMES = 3;                               // the others must say it this often in a row

class CalmFist {
  private at = -Infinity;
  private fist: number | null = null;
  private against = 0; // looks in a row that say otherwise

  read({ curl, sure }: HandSeen, now: number): void {
    if (sure < HAND) return;
    if (now - this.at > GONE) { this.fist = null; this.against = 0; }
    this.at = now;
    if (this.fist === null) { this.fist = curl > (OPEN + CLOSED) / 2 ? 1 : 0; return; }
    const says = curl > CLOSED ? 1 : curl < OPEN ? 0 : this.fist, clear = sure > CLEAR.sure && (curl > CLEAR.closed || curl < CLEAR.open);
    this.against = says === this.fist ? 0 : this.against + 1;
    if (this.against && (clear || this.against >= TIMES)) { this.fist = says; this.against = 0; }
  }
  known(now: number): number | null { return now - this.at > GONE ? null : this.fist; }
}

export class CalmFists {
  private readonly hands = { left: new CalmFist(), right: new CalmFist() };
  private last: HandsSeen | null = null;

  /** `now` in seconds. The same look again, or none, changes nothing but the time. */
  update(seen: HandsSeen | null, now: number): Fists {
    if (seen && seen !== this.last) for (const side of ['left', 'right'] as const) if (seen[side]) this.hands[side].read(seen[side], now);
    this.last = seen;
    return { left: this.hands.left.known(now), right: this.hands.right.known(now) };
  }
}

/** A look that means these fists, for bodies without a camera. */
export function handsAs(fists: Partial<Record<Side, number>>): HandsSeen {
  const hand = (v?: number): HandSeen | null => (v === undefined ? null : { curl: 0.1 + 0.8 * v, sure: 1 });
  return { left: hand(fists.left), right: hand(fists.right) };
}
