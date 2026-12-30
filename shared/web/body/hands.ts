/** Whose hands are looked at when, both of a player at once, and which answer belongs to which skeleton. Like faces.ts. */
import type { Body, HandBoxes } from './contract.ts';
import type { HandsSeen } from './hand.ts';
import { Looker, nextLane, type Port } from './looker.ts';

const EVERY = 80;  // ms between two looks at one player
const OLD = 400;   // ms until an answer is no longer said of this moment

interface Seat { asked: number; at: number; seen: HandsSeen | null }
const seat = (): Seat => ({ asked: -Infinity, at: -Infinity, seen: null });

export class Hands {
  private seats: Seat[];
  private readonly looker: Looker<HandsSeen>;

  constructor(lanes: number, worker: Port = new Worker(new URL('./hand-worker.ts', import.meta.url), { type: 'module' })) {
    this.seats = Array.from({ length: lanes }, seat);
    this.looker = new Looker('hands', worker, { load: true });
  }

  get stats() { return this.looker.stats; }
  setLanes(lanes: number): void { this.seats = Array.from({ length: lanes }, seat); }
  close(): void { this.looker.close(); }

  /** A picture with the skeletons found in it, `now` in ms: puts what is known of the hands on `bodies`, and looks once more. */
  update(frame: VideoFrame, bodies: readonly (Body | null)[], boxes: readonly (HandBoxes | null)[], now: number): void {
    bodies.forEach((body, lane) => {
      const { at, seen } = this.seats[lane];
      if (body && seen && now - at < OLD) body.hands = seen;
      if (!body && now - at > OLD) this.seats[lane] = seat();
    });
    if (!this.looker.free) return;
    const lane = nextLane(this.seats.map((s) => s.asked), (i) => !!(boxes[i]?.left || boxes[i]?.right), now, EVERY);
    if (lane < 0) return;
    const mine = this.seats[lane];
    mine.asked = now;
    this.looker.ask(frame, { boxes: boxes[lane]! }, (seen) => { if (seen) { mine.seen = seen; mine.at = performance.now(); } });
  }
}
