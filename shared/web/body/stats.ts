/** Is the tracking good enough to play with? Numbers only, no pictures. */
import type { Tracked } from './tracker.ts';

const WINDOW = 300; // answers remembered for the medians, about 10 s

export interface LaneReport {
  /** 0..1 of the time since this lane first saw somebody. null: nobody yet. */
  seen: number | null;
  /** The longest time a body was lost and then found again, ms. Walking away for good is not a gap. */
  longestGap: number;
}
export interface Report {
  camera: number; tracked: number;                // per second
  delay: { median: number; worst: number };       // camera to skeleton, ms; worst = 95th percentile
  work: number;                                   // median ms the trackers take
  lanes: LaneReport[];
}
interface Lane { last: number; seen: number; answers: number; atLast: { seen: number; answers: number }; gap: number; lost: boolean }

const at = (sorted: number[], q: number) => sorted[Math.min(sorted.length - 1, Math.floor(sorted.length * q))] ?? 0;
const sort = (values: number[]) => [...values].sort((a, b) => a - b);
const rate = (times: number[]) => (times.length < 2 ? 0 : ((times.length - 1) * 1000) / (times[times.length - 1] - times[0]));
const keep = (list: number[], value: number) => { list.push(value); if (list.length > WINDOW) list.shift(); };

export class Stats {
  private frames: number[] = [];
  private answers: number[] = [];
  private delays: number[] = [];
  private works: number[] = [];
  private lanes: (Lane | null)[];
  constructor(lanes: number) { this.lanes = Array.from({ length: lanes }, () => null); }

  frame(now: number): void { keep(this.frames, now); }
  tracked(t: Tracked): void {
    keep(this.answers, t.doneAt);
    keep(this.delays, t.doneAt - t.capturedAt);
    keep(this.works, t.tookMs);
    t.bodies.forEach((body, i) => {
      let lane = this.lanes[i];
      if (!lane) {
        if (!body) return;
        lane = this.lanes[i] = { last: t.doneAt, seen: 0, answers: 0, atLast: { seen: 0, answers: 0 }, gap: 0, lost: false };
      }
      lane.answers++;
      if (!body) { lane.lost = true; return; }
      lane.seen++;
      if (lane.lost) lane.gap = Math.max(lane.gap, t.doneAt - lane.last);
      lane.lost = false;
      lane.last = t.doneAt;
      lane.atLast = { seen: lane.seen, answers: lane.answers };
    });
  }

  report(): Report {
    const delays = sort(this.delays);
    return {
      camera: rate(this.frames), tracked: rate(this.answers),
      delay: { median: at(delays, 0.5), worst: at(delays, 0.95) },
      work: at(sort(this.works), 0.5),
      lanes: this.lanes.map((l) => (l ? { seen: l.atLast.seen / l.atLast.answers, longestGap: l.gap } : { seen: null, longestGap: 0 })),
    };
  }
}
