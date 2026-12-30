/** The look finder's own thread. One look at a time, in the order they were asked for. */
import type { Body } from '../contract.ts';
import { closeUps, headOf, laneOf, wholeOf } from './crops.ts';
import type { Part } from './words.ts';
import { decide, type Answer } from './decide.ts';
import { measure } from './measure.ts';
import { Glance, load } from './models.ts';

export interface ToLooker { id: number; picture: ImageBitmap; body: Body; lane: number; lanes: number }
export type FromLooker = { id: number; look: Answer } | { id: number; failed: string };

let ready: Promise<void> | null = null;
let last = Promise.resolve();

async function look({ picture, body, lane, lanes }: ToLooker): Promise<Answer> {
  const { width, height } = picture, squares = { whole: wholeOf(body, width, height), head: headOf(body, width, height), ...closeUps(body, width, height) };
  const glance = new Glance(picture, laneOf(lane, lanes, width), squares);
  picture.close();
  await (ready ??= load());
  const parts = await glance.patch('whole'), face = await glance.patch('head');
  const seen = {} as Record<Part, Float32Array>;
  for (const part of Object.keys(squares) as Part[]) seen[part] = await glance.words(part);
  return decide(measure(parts, face, seen, body, width, height));
}

self.onmessage = ({ data }: MessageEvent<ToLooker>) => {
  last = last.then(async () => {
    try { self.postMessage({ id: data.id, look: await look(data) } satisfies FromLooker); }
    catch (e) { self.postMessage({ id: data.id, failed: String((e as Error)?.message ?? e) } satisfies FromLooker); }
  });
};
