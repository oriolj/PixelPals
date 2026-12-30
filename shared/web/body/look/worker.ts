/** The look finder's own thread. One look at a time, in the order they were asked for. */
import type { Body } from '../contract.ts';
import type { Look } from '../look.ts';
import { headOf, laneOf, wholeOf } from './crops.ts';
import { decide } from './decide.ts';
import { measure } from './measure.ts';
import { Glance, load } from './models.ts';

export interface ToLooker { id: number; picture: ImageBitmap; body: Body; lane: number; lanes: number }
export type FromLooker = { id: number; look: Partial<Look> } | { id: number; failed: string };

let ready: Promise<void> | null = null;
let last = Promise.resolve();

async function look({ picture, body, lane, lanes }: ToLooker): Promise<Partial<Look>> {
  const { width, height } = picture, whole = wholeOf(body, width, height), head = headOf(body, width, height);
  const glance = new Glance(picture, laneOf(lane, lanes, width), whole, head);
  picture.close();
  await (ready ??= load());
  const parts = await glance.patch('whole'), face = await glance.patch('head');
  return decide(measure(parts, face, await glance.words('whole'), await glance.words('head'), body, width, height));
}

self.onmessage = ({ data }: MessageEvent<ToLooker>) => {
  last = last.then(async () => {
    try { self.postMessage({ id: data.id, look: await look(data) } satisfies FromLooker); }
    catch (e) { self.postMessage({ id: data.id, failed: String((e as Error)?.message ?? e) } satisfies FromLooker); }
  });
};
