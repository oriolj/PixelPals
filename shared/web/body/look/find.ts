/**
 * Looks at a player and says what the avatar should look like.
 *
 *   const finder = new LookFinder();                       nothing is loaded yet
 *   const seen = await finder.find(video, body, lane, lanes)   about a second, on one processor core, never the GPU
 *   avatar.wear({ ...PLAIN, ...settle([...answers, seen]) })   more answers, better look: 3 to 5 are plenty
 *   finder.close()                                         gives back the memory (much) once everybody has a look
 *
 * null: this is no moment to look (turned round, half hidden, too far away): try again. A field that is missing: not sure.
 * Pictures go from the camera to a worker of this page and are forgotten there: nothing is saved, sent or logged.
 */
import { SURE, type Body } from '../contract.ts';
import { hipsSeen } from './crops.ts';
import type { Answer } from './decide.ts';
import type { FromLooker, ToLooker } from './worker.ts';

export { settle } from './settle.ts';

/** Shoulders to hips, in picture heights: smaller, and a face is too few pixels. */
const NEAR_ENOUGH = 0.09;

/** Is this a body to look at: near, facing the camera, and there at least down to the shoulders? In the mirror, a player's right is on the right. */
export function canLook(body: Body, ratio: number): boolean {
  const { nose, leftShoulder: a, rightShoulder: b, leftHip: c, rightHip: d } = body;
  if ([nose, a, b].some((j) => j.sure < SURE || j.x < 0 || j.x > 1 || j.y < 0 || j.y > 1)) return false;
  const across = (b.x - a.x) * ratio, neck = (a.y + b.y) / 2 - nose.y;
  if (!hipsSeen(body)) return neck > NEAR_ENOUGH / 2 && across > 0.9 * neck;
  const torso = Math.hypot(((a.x + b.x - c.x - d.x) / 2) * ratio, (a.y + b.y - c.y - d.y) / 2);
  return torso > NEAR_ENOUGH && across > 0.35 * torso && neck > 0;
}

type Waiting = { resolve: (look: Answer | null) => void; reject: (why: Error) => void };

export class LookFinder {
  private worker: Worker | null = null;
  private waiting = new Map<number, Waiting>();
  private asked = 0;
  private closed = 0;

  /** Rejects when the models cannot be loaded: that is a broken install, not a bad moment. */
  async find(video: HTMLVideoElement, body: Body, lane: number, lanes: number): Promise<Answer | null> {
    if (!video.videoWidth || !canLook(body, video.videoWidth / video.videoHeight)) return null;
    // A copy: a frame of the camera itself, held for a second, would leave the camera without one.
    const { closed } = this, picture = await createImageBitmap(video);
    if (closed !== this.closed) { picture.close(); return null; }
    this.worker ??= this.open();
    const id = this.asked++;
    return new Promise((resolve, reject) => {
      this.waiting.set(id, { resolve, reject });
      this.worker!.postMessage({ id, picture, body, lane, lanes } satisfies ToLooker, [picture]);
    });
  }

  /** Forgets everything; what was still being looked at gives null. `find` works again after it, and loads again. */
  close(): void {
    this.closed++;
    this.worker?.terminate();
    this.worker = null;
    for (const { resolve } of this.waiting.values()) resolve(null);
    this.waiting.clear();
  }

  private open(): Worker {
    const worker = new Worker(new URL('./worker.ts', import.meta.url), { type: 'module' });
    worker.onmessage = ({ data }: MessageEvent<FromLooker>) => {
      const asker = this.waiting.get(data.id);
      this.waiting.delete(data.id);
      if ('failed' in data) asker?.reject(new Error(data.failed)); else asker?.resolve(data.look);
    };
    worker.onerror = (e) => {
      const all = [...this.waiting.values()];
      this.waiting.clear();
      this.close();
      for (const { reject } of all) reject(new Error(e.message || 'the look finder could not load'));
    };
    return worker;
  }
}
