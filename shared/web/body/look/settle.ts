/** Several answers about one player made into one. Pure. */
import type { Look } from '../look.ts';
import { labOf } from './colour.ts';
import { median } from './measure.ts';

/** What nobody should get by mistake. It must be in more than half of ALL the answers: one that was not sure counts against it. */
const PLAIN_UNLESS = { hat: 'none', glasses: false, beard: 'none', skirt: false } as const;
const COLOURS = ['skin', 'hair', 'hatColor', 'top', 'bottom', 'shoes'] as const;

const far = (a: string, b: string) => { const p = labOf(a), q = labOf(b); return Math.hypot(p[0] - q[0], p[1] - q[1], p[2] - q[2]); };
/** The colour nearest to all the others: a median, so one frame with a hand before the face does not count. */
function middle(colours: string[]): string {
  const cost = colours.map((c) => colours.reduce((sum, other) => sum + far(c, other), 0));
  return colours[cost.indexOf(Math.min(...cost))];
}
/** The value given most often, and how often. The first one wins a draw. */
function most<T>(values: T[]): [T, number] {
  const counts = new Map<T, number>();
  for (const v of values) counts.set(v, (counts.get(v) ?? 0) + 1);
  return [...counts].reduce((a, b) => (b[1] > a[1] ? b : a));
}

export function settle(answers: readonly Partial<Look>[]): Partial<Look> {
  const given = <K extends keyof Look>(key: K, from = answers) => from.flatMap((a) => (a[key] === undefined ? [] : [a[key] as Look[K]]));
  const out: Record<string, unknown> = {};
  for (const [key, plain] of Object.entries(PLAIN_UNLESS) as [keyof typeof PLAIN_UNLESS, unknown][]) {
    const values = given(key);
    if (!values.length) continue;
    const [value, times] = most(values);
    if (value === plain || times * 2 > answers.length) out[key] = value;
    else if (values.includes(plain as never)) out[key] = plain;
  }
  for (const key of ['hairStyle', 'sleeves', 'trousers', 'child'] as const) {
    const values = given(key);
    if (values.length) out[key] = most(values)[0];
  }
  for (const key of COLOURS) {
    // A hat's colour only from the answers with that hat.
    const values = given(key, key === 'hatColor' ? answers.filter((a) => a.hat === out.hat) : answers);
    if (values.length && !(key === 'hatColor' && (out.hat ?? 'none') === 'none')) out[key] = middle(values);
  }
  const builds = given('build');
  if (builds.length) out.build = median(builds);
  return out as Partial<Look>;
}
