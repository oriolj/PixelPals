/**
 * What a face does: closed eyes, an open mouth, a smile, eyebrows. Pure: `faceOf` reads the face model's answer,
 * `CalmFace` counts it from the player's own face at rest and takes the noise out.
 * Measured on photos of people as far away as players (docs/body-games.md): the smile is the surest, eyebrows the least.
 */

/** What a face does. Sides as in the mirror: `left` is the eye on the left of the TV. */
export interface Face {
  /** How far each eye is closed, 0..1. */
  left: number; right: number;
  /** How far the mouth is open, 0..1. */
  mouth: number;
  /** 1 a broad smile, 0 a face at rest, -1 the corners pulled down. */
  smile: number;
  /** 1 eyebrows all the way up (surprised), 0 at rest, -1 pulled down (cross). */
  brows: number;
}

/** One look at a face, not yet compared with how this player usually looks. A new object for every look. */
export interface FaceSeen {
  /** The model's scores: about 0.1 for an open eye, 0.5 and more for a closed one, 0.35 for a laugh or a glance down. */
  left: number; right: number;
  smile: number;
  /** Between the lips, how high the corners of the mouth are, how high the eyebrows are: in heights of the face, the last two as if it looked straight ahead. */
  gap: number; corners: number; brows: number;
  /** As in Head, radians. */
  turn: number; nod: number; tilt: number;
}
/** What `faceOf` needs of MediaPipe's FaceLandmarkerResult. */
interface Result {
  faceLandmarks: { x: number; y: number }[][];
  faceBlendshapes: { categories: { categoryName: string; score: number }[] }[];
  facialTransformationMatrixes: { data: ArrayLike<number> }[];
}
const TOP = 10, CHIN = 152, LIPS = [13, 14], CORNERS = [61, 291], EYES = [33, 263], BROWS = [105, 334];
const limit = (v: number, low = 0, high = 1) => Math.max(low, Math.min(high, v));

/** The picture given to the model must be square and not mirrored. null: it found no face. */
export function faceOf({ faceLandmarks: [p], faceBlendshapes: [b], facialTransformationMatrixes: [m] }: Result): FaceSeen | null {
  if (!p || !b || !m) return null;
  const score = (name: string) => b.categories.find((c) => c.categoryName === name)?.score ?? 0;
  const { data: d } = m, long = Math.hypot(d[8], d[9], d[10]) || 1, turn = -Math.atan2(d[8], d[10]), nod = -Math.asin(limit(d[9] / long, -1, 1)), tilt = -Math.atan2(d[1], d[0]);
  const up = { x: p[TOP].x - p[CHIN].x, y: p[TOP].y - p[CHIN].y }, face = Math.hypot(up.x, up.y) || 1;
  /** How high the middle of `a` is over the middle of `b`. */
  const over = (a: number[], b: number[]) => {
    const mid = (n: number[], k: 'x' | 'y') => (p[n[0]][k] + p[n[1]][k]) / 2;
    return ((mid(a, 'x') - mid(b, 'x')) * up.x + (mid(a, 'y') - mid(b, 'y')) * up.y) / (face * face);
  };
  return {
    left: score('eyeBlinkLeft'), right: score('eyeBlinkRight'), smile: (score('mouthSmileLeft') + score('mouthSmileRight')) / 2,
    gap: Math.hypot(p[LIPS[0]].x - p[LIPS[1]].x, p[LIPS[0]].y - p[LIPS[1]].y) / face,
    corners: over(CORNERS, LIPS) - 0.086 * nod, brows: over(BROWS, EYES) + 0.062 * nod,
    turn, nod, tilt,
  };
}

/** A usual face, until this player's own is known. */
const USUAL = { eyes: 0.15, smile: 0.05, corners: -0.005, brows: 0.143 };
const GONE = 0.6;       // seconds without a look until nothing is known any more
const SHUT = 0.13;      // a blink is shown at least this long: a real one falls between two looks
const SIDEWAYS = 0.5;   // turned further than this only the smile and the mouth can be trusted
const beyond = (d: number, noise: number, full: number) => limit((Math.abs(d) - noise) / (full - noise)) * Math.sign(d);
const middle = (list: number[]) => [...list].sort((a, b) => a - b)[(list.length - 1) >> 1];

export class CalmFace {
  private usual = { ...USUAL };
  private since = -1;
  private seenAt = -Infinity;
  private last: FaceSeen | null = null;
  private readonly lately: { smile: number[]; corners: number[]; brows: number[] } = { smile: [], corners: [], brows: [] };
  private readonly shutUntil = { left: -Infinity, right: -Infinity };
  private readonly shut = { left: false, right: false };
  private winks = 0;
  private readonly out: Face = { left: 0, right: 0, mouth: 0, smile: 0, brows: 0 };

  /** `now` in seconds. The same look again, or none, changes nothing but the time. The same object every time; null: not known. */
  update(seen: FaceSeen | null, now: number): Face | null {
    if (seen && seen !== this.last) this.read(seen, now);
    this.last = seen;
    if (now - this.seenAt > GONE) return null;
    for (const side of ['left', 'right'] as const) this.out[side] = this.shut[side] || now < this.shutUntil[side] ? 1 : 0;
    return this.out;
  }

  private read(seen: FaceSeen, now: number): void {
    const { usual, out, lately } = this;
    if (now - this.seenAt > GONE) { lately.smile = []; lately.corners = []; lately.brows = []; this.shut.left = this.shut.right = false; }
    const dt = limit(now - this.seenAt, 0, 0.2), early = now - this.since < 3 || this.since < 0;
    // Narrow eyes and dark glasses are how somebody looks, not eyes that have just closed.
    if (this.since < 0) { this.since = now; usual.eyes = Math.min(0.4, (seen.left + seen.right) / 2); }
    this.seenAt = now;
    /** Quickly down, slowly up: nobody rests on a smile or with closed eyes. */
    const least = (was: number, v: number, most: number, up: number) => Math.min(most, was + (v - was) * dt * (v < was ? 1.5 : up));
    /** The usual one, quickly in the first seconds, then slowly, so that an expression is not taken for the face. */
    const often = (was: number, v: number) => was + (v - was) * dt * (early ? 1.5 : 0.05);
    /** Half of the way at a time, and not for trembling. */
    const follow = (was: number, to: number) => (Math.abs(to - was) < 0.1 && to !== 0 ? was : Math.abs(to - was) < 0.02 ? to : was + (to - was) * 0.6);
    const calm = (k: keyof typeof lately, v: number) => { lately[k].push(v); if (lately[k].length > 3) lately[k].shift(); return middle(lately[k]); };
    const ahead = Math.abs(seen.turn) < SIDEWAYS;

    // Eyes. Looking down lowers the lids as well: it takes more then.
    const both = (seen.left + seen.right) / 2, down = Math.max(0, seen.nod - 0.2) * 0.8;
    if (ahead) {
      const closed = (v: number, was: boolean) => v - usual.eyes - down > (was ? 0.17 : 0.27) && v > (was ? 0.32 : 0.42) + down;
      const one = Math.abs(seen.left - seen.right) > 0.4 && Math.min(seen.left, seen.right) < usual.eyes + 0.15 && Math.abs(seen.turn) < 0.3;
      this.winks = one ? this.winks + 1 : 0; // a wink lasts, and one eye alone is also what a reflection in glasses does
      const wink = this.winks > 1 ? (seen.left > seen.right ? 'left' : 'right') : null;
      for (const side of ['left', 'right'] as const) {
        const shut = one ? wink === side : closed(both, this.shut[side]);
        if (shut && !this.shut[side]) this.shutUntil[side] = now + SHUT;
        this.shut[side] = shut;
      }
      if (!this.shut.left && !this.shut.right) usual.eyes = least(usual.eyes, both, 0.4, 0.4);
    } else this.shut.left = this.shut.right = false;

    const open = limit((seen.gap - 0.045) / 0.1);
    out.mouth = follow(out.mouth, open);

    const smile = calm('smile', seen.smile), corners = calm('corners', seen.corners), brows = calm('brows', seen.brows);
    usual.smile = least(usual.smile, seen.smile, 0.35, 0.12);
    const happy = beyond(Math.max(0, smile - usual.smile), 0.12, 0.6);
    if (ahead && happy === 0 && open < 0.2) usual.corners = often(usual.corners, seen.corners);
    const glum = ahead && happy === 0 && open < 0.2 ? Math.min(0, beyond(corners - usual.corners, 0.009, 0.026)) : 0;
    out.smile = follow(out.smile, happy || glum);

    if (ahead) usual.brows = often(usual.brows, seen.brows);
    const lift = ahead ? brows - usual.brows : 0;
    out.brows = follow(out.brows, beyond(lift, 0.013, lift > 0 ? 0.045 : 0.034));
  }
}

/** A look that means this face, for bodies without a camera. */
export function seenAs(face: Face, head: Pick<FaceSeen, 'turn' | 'nod' | 'tilt'>): FaceSeen {
  const eye = (v: number) => 0.1 + 0.6 * v;
  return {
    left: eye(face.left), right: eye(face.right), smile: Math.max(0, face.smile) * 0.75, gap: face.mouth > 0 ? 0.045 + 0.1 * face.mouth : 0,
    corners: USUAL.corners + Math.min(0, face.smile) * 0.026, brows: USUAL.brows + face.brows * (face.brows > 0 ? 0.045 : 0.034), ...head,
  };
}
