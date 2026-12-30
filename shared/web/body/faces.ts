/**
 * Which player's face is looked at when, and which answer belongs to which skeleton. One look at a time, in turns, and only when
 * the last one is done: a slow machine sees fewer blinks, and keeps its skeletons. Without the model the avatars blink by themselves.
 */
import type { Body, Box } from './contract.ts';
import type { FaceSeen } from './face.ts';
import { HeadFix } from './head.ts';
import { Looker, nextLane, type Port } from './looker.ts';
import type { Delegate } from './worker.ts';

const EVERY = 80;  // ms between two looks at one player: a blink is about 150
const OLD = 400;   // ms until an answer is no longer said of this moment

interface Seat { asked: number; at: number; seen: FaceSeen | null; fix: HeadFix }
const seat = (): Seat => ({ asked: -Infinity, at: -Infinity, seen: null, fix: new HeadFix() });

export class Faces {
  private seats: Seat[];
  private readonly looker: Looker<FaceSeen>;

  constructor(lanes: number, delegate: Delegate = 'CPU', worker: Port = new Worker(new URL('./face-worker.ts', import.meta.url), { type: 'module' })) {
    this.seats = Array.from({ length: lanes }, seat);
    this.looker = new Looker('faces', worker, { delegate });
  }

  get stats() { return this.looker.stats; }
  setLanes(lanes: number): void { this.seats = Array.from({ length: lanes }, seat); }
  close(): void { this.looker.close(); }

  /**
   * A picture with the skeletons found in it, `now` in ms: puts what is known of the faces on `bodies`, and looks at one more.
   * The picture stays the caller's to close.
   */
  update(frame: VideoFrame, bodies: readonly (Body | null)[], boxes: readonly (Box | null)[], now: number): void {
    const rough = bodies.map((b) => b?.head);
    bodies.forEach((body, lane) => {
      if (!body) { if (now - this.seats[lane].at > OLD) this.seats[lane] = seat(); return; } // the next one here is somebody else
      const { at, seen, fix } = this.seats[lane];
      if (body.head) body.head = fix.apply(body.head, now / 1000);
      if (seen && now - at < OLD) body.face = seen;
    });
    if (!this.looker.free) return;
    const lane = nextLane(this.seats.map((s) => s.asked), (i) => !!boxes[i] && !!rough[i], now, EVERY);
    if (lane < 0) return;
    const mine = this.seats[lane], before = rough[lane]!;
    mine.asked = now;
    this.looker.ask(frame, { box: boxes[lane]! }, (seen) => {
      if (!seen) return;
      mine.seen = seen;
      mine.at = performance.now();
      mine.fix.learn(before, seen, mine.at / 1000);
    });
  }
}
