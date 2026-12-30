/**
 * Dresses every player: looks at whoever comes into a lane a few times, and says what their avatar should wear. When they
 * have gone the look is forgotten, and the next one in that lane is looked at again.
 *
 *   const dresser = new Dresser((lane, look) => view.setLook(lane, look ?? plain));   null: somebody new
 *   dresser.update(now, tracker.bodies, tracker.video)      every tick, seconds
 */
import { SURE, type Body } from '../contract.ts';
import { isChild, PLAIN, type Look } from '../look.ts';
import type { Answer } from './decide.ts';
import { LookFinder, settle } from './find.ts';

const STILL = 0.8;       // seconds in the lane before the first look: they are still walking in
const FIRST = 2;         // answers before the avatar gets dressed: one alone may have caught a bad moment
const ENOUGH = 5;        // and then it is done: clothes that keep changing are worse than a detail that is wrong
const GONE = 3;          // seconds away until somebody is forgotten
const IDLE = 15;         // seconds with nobody to look at until the models' memory is given back
const PATIENCE = 20;     // seconds of `looking` at most: somebody who cannot be read plays in plain clothes
const COVERED = 6;       // seconds to wait at most for somebody to take a hand off their face
const RETRY = 0.4;       // seconds after a moment that was no good

interface Seat { since: number; seen: number; tried: number; answers: Answer[]; visit: number; fixed: Partial<Look>; worn?: string }
type Finder = Pick<LookFinder, 'find' | 'close'>;

export class Dresser {
  private seats: Seat[] = [];
  private busy = false;
  private next = 0;
  private used = -Infinity;
  private open = false;
  private now = 0;
  private broken = false;
  private readonly wear: (lane: number, look: Look | null) => void;
  private readonly finder: Finder;

  constructor(wear: (lane: number, look: Look | null) => void, finder: Finder = new LookFinder()) {
    this.wear = wear;
    this.finder = finder;
  }

  /** Look at everybody again: somebody put a hat on. Or at one lane only, as if they had just come in, in `wait` seconds. */
  again(lane?: number, wait = 0): void {
    this.seats.forEach((s, i) => {
      if (lane !== undefined && i !== lane) return;
      Object.assign(s, { answers: [], visit: s.visit + 1, since: this.now + wait });
      if (i === lane) s.fixed = {};
    });
  }

  /** Is it still finding out what this one looks like? Then show that, and not a stranger's clothes. */
  looking(lane: number): boolean {
    const s = this.seats[lane];
    return !this.broken && !!s && s.answers.length < FIRST && this.now - s.since < PATIENCE;
  }

  /** Not finished: the clothes may still change. The avatar shows that somebody is at work on it, also when it is dressed already. */
  unfinished(lane: number): boolean {
    const s = this.seats[lane];
    return !this.broken && !!s && s.answers.length < ENOUGH;
  }

  /** How many good looks at whoever is there, of how many. 0 for long: not facing the camera, or too far. */
  looks(lane: number): string { return `${this.seats[lane]?.answers.length ?? 0}/${ENOUGH}`; }

  /** Somebody says what the camera got wrong. It holds until they leave; looking `again` does not undo it. */
  fix(lane: number, change: (look: Look) => Partial<Look>): void {
    const s = this.seats[lane];
    if (!s) return;
    Object.assign(s.fixed, change(this.look(s)));
    this.show(s, lane);
  }

  /** Only when something changed: the avatar jumps into new clothes with a bounce. */
  private show(s: Seat, lane: number): void {
    const look = this.look(s), worn = JSON.stringify(look);
    if (worn !== s.worn) this.wear(lane, look);
    s.worn = worn;
  }

  private look(s: Seat): Look { return { ...dress(s.answers), ...s.fixed }; }

  update(now: number, bodies: readonly (Body | null)[], video: HTMLVideoElement): void {
    this.now = now;
    if (this.seats.length !== bodies.length) this.seats = bodies.map(() => ({ since: now, seen: -Infinity, tried: -Infinity, answers: [], visit: Math.random(), fixed: {} }));
    bodies.forEach((body, lane) => {
      const s = this.seats[lane];
      if (!body) return;
      if (now - s.seen > GONE && s.seen > -Infinity) this.wear(lane, null);
      if (now - s.seen > GONE) Object.assign(s, { since: now, answers: [], visit: s.visit + 1, fixed: {}, worn: undefined });
      s.seen = now;
    });
    if (this.busy || this.broken || now < this.next) return;
    // One at a time, in turns: somebody who stands badly must not keep the others waiting.
    const lane = bodies.map((b, i) => i).filter((i) => bodies[i] && now - this.seats[i].since >= (covered(bodies[i]!) ? COVERED : STILL) && this.seats[i].answers.length < ENOUGH)
      .sort((a, b) => this.seats[a].tried - this.seats[b].tried)[0];
    if (lane === undefined) {
      if (this.open && now - this.used > IDLE) { this.finder.close(); this.open = false; }
      return;
    }
    const seat = this.seats[lane], { visit } = seat;
    this.busy = this.open = true;
    seat.tried = now;
    this.used = now;
    this.finder.find(video, bodies[lane]!, lane, bodies.length).then((seen) => {
      this.busy = false;
      if (!seen) { this.next = now + RETRY; return; }
      if (this.seats[lane] !== seat || seat.visit !== visit) return; // that was somebody else
      seat.answers.push(seen);
      if (seat.answers.length < FIRST) return;
      this.show(seat, lane);
    }, (e: Error) => {
      this.busy = false;
      this.broken = true; // no models: everybody keeps what they wear
      console.warn(`dresser: ${e.message}`);
    });
  }
}

/** A hand before the face, or a chin in it: hides the beard, and a sleeve too. */
function covered({ nose, leftShoulder: a, rightShoulder: b, leftHand, rightHand }: Body): boolean {
  const WIDE = 16 / 9, far = (p: Body['nose'], q: Body['nose']) => Math.hypot((p.x - q.x) * WIDE, p.y - q.y);
  return [leftHand, rightHand].some((h) => h.sure >= SURE && far(h, nose) < 0.75 * far(a, b));
}

/** All answers together over a plain person: what nobody was sure of stays plain. */
export function dress(answers: Answer[]): Look {
  const look = { ...PLAIN, ...settle(answers) };
  if (isChild(look.age)) look.beard = 'none';
  return look;
}
