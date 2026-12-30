/**
 * Where a head is and which way it looks, from the tracker's points on the face, and calm enough to put on an avatar.
 * Pure. Measured against MediaPipe's face model on 255 photos of people about as far away as players: a turn is 4-5 degrees off,
 * a tilt 3, a nod 6 (see docs/body-games.md). So a nod is only ever measured from the player's own usual one.
 */
export interface Head {
  /** Radians, in the mirror. `turn`: + looks to the right of the TV. `nod`: + looks down. `tilt`: + leans over to the left of the TV. */
  turn: number; nod: number; tilt: number;
  /** The middle between the ears. For the tracker 0..1 of the picture, in a Pose torsos from the neck (up is +). Turning does not move it, as it does the nose. */
  x: number; y: number;
}
type Mark = { x: number; y: number; visibility?: number };
/** MediaPipe's: nose, the eyes' middles and the ears, the player's own left first. */
const NOSE = 0, EYES = [2, 5] as const, EARS = [7, 8] as const;
const SURE = 0.5;

/** `ratio`: width / height of the picture the marks are 0..1 of. The marks are not mirrored yet. null: no face to go by. */
export function headOf(marks: readonly Mark[], ratio: number): Head | null {
  if ([NOSE, ...EYES].some((n) => (marks[n]?.visibility ?? 0) < SURE) || !marks[EARS[1]]) return null;
  const at = (n: number) => ({ x: -marks[n].x * ratio, y: marks[n].y });
  const nose = at(NOSE), [eyeL, eyeR] = EYES.map(at), [earL, earR] = EARS.map(at), ears = { x: (earL.x + earR.x) / 2, y: (earL.y + earR.y) / 2 };
  const lean = Math.atan2(earR.y - earL.y + eyeR.y - eyeL.y, earR.x - earL.x + eyeR.x - eyeL.x), c = Math.cos(lean), s = Math.sin(lean);
  /** From the ears, along the face: x to its side, y down it. */
  const along = (p: { x: number; y: number }) => ({ x: c * (p.x - ears.x) + s * (p.y - ears.y), y: -s * (p.x - ears.x) + c * (p.y - ears.y) });
  const half = Math.abs(along(earR).x), front = { x: (along(nose).x + (along(eyeL).x + along(eyeR).x) / 2) / 2, y: (along(nose).y + (along(eyeL).y + along(eyeR).y) / 2) / 2 };
  const size = Math.hypot(half, front.x);
  if (size < 0.004 || Math.abs(lean) > 1.2) return null; // the back of a head, or a guess
  return { turn: 0.85 * Math.atan2(front.x, half), nod: (0.7 * front.y) / size, tilt: -0.85 * lean, x: -ears.x / ratio, y: ears.y };
}

const KEYS = ['turn', 'nod', 'tilt', 'x', 'y'] as const;
/** The most a head may do on the avatar, and how much it may tremble before it moves at all. Radians, torsos. */
const MOST = { turn: 0.85, nod: 0.4, tilt: 0.5, x: 0.6, y: 0.75 }, TREMBLE = { turn: 0.045, nod: 0.045, tilt: 0.03, x: 0.012, y: 0.012 };
const GONE = 0.4; // seconds without a face until the head goes back to the middle

/**
 * What the head means to do, without the tracker's noise: one wild answer is ignored (the middle one of three counts), trembling is
 * swallowed, and a nod counts from how this player usually holds the head. The avatar then follows with a spring (`Spring`).
 */
export class CalmHead {
  private last: Head[] = [];
  private usual = 0;
  private since = -1;
  private seenAt = -Infinity;
  private before = 0;
  private readonly out: Head = { turn: 0, nod: 0, tilt: 0, x: 0, y: 0 };

  /** `x`, `y` in torsos from the neck. null: no face in this answer. The same object every time; null until a face was seen. */
  update(head: Head | null, now: number): Head | null {
    const { out } = this, dt = Math.min(0.2, now - this.before);
    this.before = now;
    if (!head) {
      if (this.since < 0) return null;
      if (now - this.seenAt > GONE) for (const k of ['turn', 'nod', 'tilt'] as const) out[k] *= Math.exp(-dt * 3);
      return out;
    }
    if (this.since < 0) { this.since = now; this.usual = head.nod; out.x = head.x; out.y = head.y; }
    if (now - this.seenAt > GONE) this.last = [];
    this.seenAt = now;
    this.last.push(head);
    if (this.last.length > 3) this.last.shift();
    const middle = (k: keyof Head) => this.last.map((h) => h[k]).sort((p, q) => p - q)[(this.last.length - 1) >> 1];
    // Quickly in the first second, then slowly, and hardly at all during a real nod.
    const nod = middle('nod'), off = nod - this.usual, learn = now - this.since < 1 ? 3 : Math.abs(off) < 0.2 ? 0.15 : 0.04;
    this.usual += off * Math.min(1, dt * learn);
    for (const k of KEYS) {
      // Turned far away the nod is a wild guess.
      const want = k === 'nod' ? (nod - this.usual) * Math.cos(Math.min(1.4, Math.abs(middle('turn')) * 1.4)) : middle(k), d = Math.max(-MOST[k], Math.min(MOST[k], want)) - out[k];
      out[k] += Math.sign(d) * Math.max(0, Math.abs(d) - TREMBLE[k]);
    }
    return out;
  }
}

/** Follows a value like something with weight: starts and stops softly, never overshoots, the same at every frame rate. */
export class Spring {
  private speed = 0;
  private started = false;
  value = 0;
  /** `quick` per second: it is most of the way there after 3 / quick seconds. */
  follow(want: number, dt: number, quick: number): number {
    if (!this.started) { this.started = true; return (this.value = want); }
    const d = this.value - want, k = (this.speed + quick * d) * dt, fade = Math.exp(-quick * dt);
    this.speed = (this.speed - quick * k) * fade;
    return (this.value = want + (d + k) * fade);
  }
}

/**
 * The face model knows better than the skeleton which way a head looks, but it answers less often and later. So the skeleton
 * moves the head and the face model corrects it: what the two differ by is learnt a part at a time, and nothing ever jumps.
 */
export class HeadFix {
  private readonly off = { turn: 0, nod: 0, tilt: 0 };
  private learnt = -Infinity;
  private before = 0;

  /** `rough` and `face` from the same picture. */
  learn(rough: Head, face: Pick<Head, 'turn' | 'nod' | 'tilt'>, now: number): void {
    this.learnt = now;
    for (const k of ['turn', 'nod', 'tilt'] as const) this.off[k] += (Math.max(-0.5, Math.min(0.5, face[k] - rough[k])) - this.off[k]) * 0.4;
  }

  apply(head: Head, now: number): Head {
    const { off } = this, dt = Math.min(0.2, Math.max(0, now - this.before));
    this.before = now;
    // No face any more: slowly back to the skeleton's word. A nod counts from the usual one, so that one stays as it is.
    if (now - this.learnt > GONE) for (const k of ['turn', 'tilt'] as const) off[k] *= Math.exp(-dt * 1.5);
    return { ...head, turn: head.turn + off.turn, nod: head.nod + off.nod, tilt: head.tilt + off.tilt };
  }
}
