/**
 * The camera as a controller: `bodies[lane]` is the newest skeleton of each lane, or null.
 *
 *   const tracker = new BodyTracker(2);
 *   await tracker.start();            opens the camera; throws with a reason when there is none
 *   tracker.bodies[0]?.leftHand       read it every frame
 *
 * Pictures stay in this page's memory: nothing is saved or sent. While the trackers are busy the
 * newest frame waits for them, but not for long: a slow machine skips frames instead of falling behind.
 */
import { oneLaneEach, type Body, type Box, type HandBoxes } from './contract.ts';
import { Faces } from './faces.ts';
import { Hands } from './hands.ts';
import type { Delegate, FromWorker, ToWorker } from './worker.ts';

/** One answer of the trackers. Times are performance.now() milliseconds. */
export interface Tracked { bodies: (Body | null)[]; capturedAt: number; doneAt: number; tookMs: number }

interface Round { at: number; bodies: (Body | null)[]; boxes: (Box | null)[]; hands: (HandBoxes | null)[]; tookMs: number; /** Kept for the faces and hands; to be closed. */ frame: VideoFrame | null }
const noRound = (): Round => ({ at: 0, bodies: [], boxes: [], hands: [], tookMs: 0, frame: null });

/** A frame that waited longer than this is dropped: the next one is nearly here. ms */
const FRESH = 12;

export class BodyTracker {
  bodies: (Body | null)[] = [];
  readonly video = document.createElement('video');
  onFrame: () => void = () => {};
  onTracked: (t: Tracked) => void = () => {};
  onError: (why: string) => void = (why) => { throw new Error(why); };
  private workers: Worker[] = [];
  private readonly delegate: Delegate;
  /** Lanes that still have to answer: to load, or for the picture `round`. */
  private busy = 0;
  private round = noRound();
  /** What the faces do; null: not asked for. */
  readonly faces: Faces | null;
  /** Open hands and fists; null: not asked for. */
  readonly hands: Hands | null;
  private waiting: { frame: VideoFrame; at: number; arrived: number } | null = null;

  /**
   * The GPU is faster on every machine tried, also with a game drawing. The CPU is for one that has no usable GPU.
   * `faces`: where to read blinks, mouths and smiles, or null for a game that does not show them. `hands`: tell fists from open hands.
   */
  constructor(lanes: number, delegate: Delegate = 'GPU', faces: Delegate | null = 'CPU', hands = true) {
    this.delegate = delegate;
    this.faces = faces && new Faces(lanes, faces);
    this.hands = hands ? new Hands(lanes) : null;
    this.setLanes(lanes);
  }

  get lanes(): number { return this.workers.length; }
  setLanes(lanes: number): void {
    for (const worker of this.workers) worker.terminate();
    this.bodies = Array.from({ length: lanes }, () => null);
    this.busy = lanes;
    this.round.frame?.close();
    this.round = noRound(); // a half answered picture of the old lanes
    this.faces?.setLanes(lanes);
    this.hands?.setLanes(lanes);
    this.workers = this.bodies.map((_, lane) => {
      const worker = new Worker(new URL('./worker.ts', import.meta.url), { type: 'module' });
      worker.onmessage = ({ data }: MessageEvent<FromWorker>) => this.hear(lane, data);
      worker.onerror = (e) => this.onError(e.message || 'the tracker could not load');
      worker.postMessage({ lane, lanes, delegate: this.delegate } satisfies ToWorker);
      return worker;
    });
  }

  async start(): Promise<MediaTrackSettings> {
    // 720p is plenty: the model looks at 256 x 256 pixels. More frames per second matter more.
    const stream = await navigator.mediaDevices.getUserMedia({
      audio: false, video: { width: { ideal: 1280 }, height: { ideal: 720 }, frameRate: { ideal: 60 } },
    });
    const track = stream.getVideoTracks()[0];
    track.onended = () => this.onError('the camera was unplugged');
    this.video.muted = true;
    this.video.srcObject = stream;
    await this.video.play();
    this.video.requestVideoFrameCallback(this.frame);
    return track.getSettings();
  }

  private readonly frame = (now: number, info: VideoFrameCallbackMetadata) => {
    this.video.requestVideoFrameCallback(this.frame);
    this.onFrame();
    this.waiting?.frame.close();
    this.waiting = { frame: new VideoFrame(this.video), at: info.captureTime ?? now, arrived: performance.now() };
    this.next();
  };

  private next(): void {
    if (this.busy || !this.waiting) return;
    const { frame, at, arrived } = this.waiting;
    this.waiting = null;
    if (performance.now() - arrived <= FRESH) {
      this.busy = this.workers.length;
      this.round = { at, bodies: this.workers.map(() => null), boxes: this.workers.map(() => null), hands: this.workers.map(() => null), tookMs: 0, frame: this.faces || this.hands ? frame : null };
      for (const [lane, worker] of this.workers.entries()) {
        const copy = frame.clone(); // the same pixels, not a second picture
        worker.postMessage({ frame: copy, wide: !!this.bodies[lane] } satisfies ToWorker, [copy]);
      }
    }
    if (this.round.frame !== frame) frame.close(); // else when the skeletons are known: faces and hands are looked for with them
  }

  private hear(lane: number, data: FromWorker): void {
    if ('failed' in data) this.onError(data.failed); // and go on: the next picture may work
    this.busy--;
    if ('body' in data) {
      this.round.bodies[lane] = data.body;
      this.round.boxes[lane] = data.box;
      this.round.hands[lane] = data.hands;
      this.round.tookMs = Math.max(this.round.tookMs, data.tookMs);
    }
    if (this.busy) return;
    const { at, bodies, boxes, hands, tookMs, frame } = this.round;
    this.round = noRound();
    if (bodies.length) this.bodies = oneLaneEach(bodies, this.bodies, this.video.videoWidth / this.video.videoHeight);
    if (frame) {
      const now = performance.now(), here = <T>(list: (T | null)[]) => list.map((box, i) => this.bodies[i] && box);
      this.faces?.update(frame, this.bodies, here(boxes), now);
      this.hands?.update(frame, this.bodies, here(hands), now);
      frame.close();
    }
    this.next(); // it needs to know who is where
    if (!bodies.length) return; // that was the loading
    this.onTracked({ bodies: this.bodies, capturedAt: at, doneAt: performance.now(), tookMs });
  }
}
