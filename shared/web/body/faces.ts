/**
 * Which player's face is looked at when, and which answer belongs to which skeleton. One look at a time, in turns, and only when
 * the last one is done: a slow machine sees fewer blinks, and keeps its skeletons. Without the model everything else goes on.
 */
import type { Body, Box } from './contract.ts';
import type { FromFaceWorker, ToFaceWorker } from './face-worker.ts';
import type { FaceSeen } from './face.ts';
import { HeadFix, type Head } from './head.ts';
import type { Delegate } from './worker.ts';

const EVERY = 80;  // ms between two looks at one player: a blink is about 150
const OLD = 400;   // ms until an answer is no longer said of this moment

interface Seat { asked: number; at: number; seen: FaceSeen | null; fix: HeadFix }
const seat = (): Seat => ({ asked: -Infinity, at: -Infinity, seen: null, fix: new HeadFix() });
type Port = Pick<Worker, 'postMessage' | 'terminate' | 'onmessage' | 'onerror'>;

export class Faces {
  /** Looks so far and how long the last took, for the measurements. */
  readonly stats = { looks: 0, found: 0, tookMs: 0 };
  private seats: Seat[];
  private asked: { seat: Seat; rough: Head } | null = null;
  private ready = false;
  private readonly worker: Port;

  constructor(lanes: number, delegate: Delegate = 'CPU', worker: Port = new Worker(new URL('./face-worker.ts', import.meta.url), { type: 'module' })) {
    this.seats = Array.from({ length: lanes }, seat);
    this.worker = worker;
    worker.onmessage = ({ data }: MessageEvent<FromFaceWorker>) => this.hear(data);
    worker.onerror = (e) => this.fail(e.message || 'could not load');
    worker.postMessage({ delegate } satisfies ToFaceWorker);
  }

  setLanes(lanes: number): void { this.seats = Array.from({ length: lanes }, seat); }
  close(): void { this.ready = false; this.worker.terminate(); }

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
    if (!this.ready || this.asked) return;
    const lane = boxes.map((_, i) => i).filter((i) => boxes[i] && rough[i] && now - this.seats[i].asked >= EVERY).sort((a, b) => this.seats[a].asked - this.seats[b].asked)[0];
    if (lane === undefined) return;
    this.seats[lane].asked = now;
    this.asked = { seat: this.seats[lane], rough: rough[lane]! };
    const copy = frame.clone(); // the same pixels, not a second picture; the worker closes it
    this.worker.postMessage({ frame: copy, box: boxes[lane]! } satisfies ToFaceWorker, [copy]);
  }

  private hear(data: FromFaceWorker): void {
    if ('ready' in data) { this.ready = true; return; }
    const { asked } = this, now = performance.now();
    this.asked = null;
    if ('failed' in data) { this.fail(data.failed); return; }
    this.stats.looks++;
    this.stats.tookMs = data.tookMs;
    if (!data.seen || !asked) return;
    this.stats.found++;
    asked.seat.seen = data.seen;
    asked.seat.at = now;
    asked.seat.fix.learn(asked.rough, data.seen, now / 1000);
  }

  private fail(why: string): void {
    console.warn(`faces: ${why}`); // the avatars blink by themselves
    this.close();
  }
}
