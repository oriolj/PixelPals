/**
 * A worker that looks at one close-up at a time, beside the skeletons: they come first, so a slow machine looks less often and keeps them.
 * Without its model everything else goes on.
 */
export type FromLooker<Seen> = { ready: true } | { seen: Seen | null; tookMs: number } | { failed: string };
export type Port = Pick<Worker, 'postMessage' | 'terminate' | 'onmessage' | 'onerror'>;

export class Looker<Seen> {
  /** Looks so far and how long the last took, for the measurements. */
  readonly stats = { looks: 0, found: 0, tookMs: 0 };
  private ready = false;
  private asker: ((seen: Seen | null) => void) | null = null;

  /** `hello`: the worker loads its model when it gets this. */
  constructor(private readonly name: string, private readonly worker: Port, hello: object) {
    worker.onmessage = ({ data }: MessageEvent<FromLooker<Seen>>) => this.hear(data);
    worker.onerror = (e) => this.fail(e.message || 'could not load');
    worker.postMessage(hello);
  }

  /** Loaded, and done with the last one. */
  get free(): boolean { return this.ready && !this.asker; }
  close(): void { this.ready = false; this.worker.terminate(); }

  /** The picture stays the caller's to close. */
  ask(frame: VideoFrame, what: object, answer: (seen: Seen | null) => void): void {
    this.asker = answer;
    const copy = frame.clone(); // the same pixels, not a second picture; the worker closes it
    this.worker.postMessage({ ...what, frame: copy }, [copy]);
  }

  private hear(data: FromLooker<Seen>): void {
    if ('ready' in data) { this.ready = true; return; }
    const { asker } = this;
    this.asker = null;
    if ('failed' in data) { this.fail(data.failed); return; }
    this.stats.looks++;
    this.stats.tookMs = data.tookMs;
    if (data.seen) this.stats.found++;
    asker?.(data.seen);
  }

  private fail(why: string): void {
    console.warn(`${this.name}: ${why}`);
    this.close();
  }
}

/** Whose turn it is: the lane that waited longest, but nobody twice within `every` ms. -1: nobody. */
export function nextLane(asked: readonly number[], can: (lane: number) => boolean, now: number, every: number): number {
  let best = -1;
  asked.forEach((at, lane) => { if (can(lane) && now - at >= every && (best < 0 || at < asked[best])) best = lane; });
  return best;
}
