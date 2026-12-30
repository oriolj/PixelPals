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
import type { Body } from './contract.ts';
import type { FromWorker, ToWorker } from './worker.ts';

/** One answer of the trackers. Times are performance.now() milliseconds. */
export interface Tracked { bodies: (Body | null)[]; capturedAt: number; doneAt: number; tookMs: number }

/** A frame that waited longer than this is dropped: the next one is nearly here. ms */
const FRESH = 12;

export class BodyTracker {
  bodies: (Body | null)[] = [];
  readonly video = document.createElement('video');
  onFrame: () => void = () => {};
  onTracked: (t: Tracked) => void = () => {};
  onError: (why: string) => void = (why) => { throw new Error(why); };
  private readonly worker = new Worker(new URL('./worker.ts', import.meta.url), { type: 'module' });
  private busy = true; // until the trackers are loaded
  private waiting: { frame: VideoFrame; at: number; arrived: number } | null = null;
  private wanted: number;

  constructor(lanes: number) {
    this.wanted = lanes;
    this.worker.onmessage = ({ data }: MessageEvent<FromWorker>) => this.hear(data);
    this.worker.onerror = (e) => this.onError(e.message || 'the tracker could not load');
    this.setLanes(lanes);
  }

  get lanes(): number { return this.wanted; }
  setLanes(lanes: number): void {
    this.wanted = lanes;
    this.bodies = Array.from({ length: lanes }, () => null);
    this.busy = true;
    this.tell({ lanes });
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
    if (performance.now() - arrived > FRESH) return frame.close();
    this.busy = true;
    this.tell({ frame, at }, [frame]);
  }

  private hear(data: FromWorker): void {
    if ('failed' in data) return this.onError(data.failed);
    this.busy = false;
    this.next();
    // An answer to a frame sent before the lanes changed fits nobody.
    if ('ready' in data || data.bodies.length !== this.wanted) return;
    this.bodies = data.bodies;
    this.onTracked({ bodies: data.bodies, capturedAt: data.at, doneAt: performance.now(), tookMs: data.tookMs });
  }

  private tell(message: ToWorker, transfer: Transferable[] = []): void { this.worker.postMessage(message, transfer); }
}
