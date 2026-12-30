/** Several answers about one player made into one. Pure. */
import type { Look } from '../look.ts';
import { ageOf, shapeOf, topOf, type Answer, type Leaning } from './decide.ts';
import { labOf } from './colour.ts';
import { median } from './measure.ts';

/** What nobody should get by mistake. It must be in more than half of ALL the answers: one that was not sure counts against it. */
const PLAIN_UNLESS = { hat: 'none', glasses: false, beard: 'none', skirt: false, over: 'none' } as const;
const COLOURS = ['skin', 'hair', 'beardColor', 'neckColor', 'hatColor', 'overColor', 'top', 'bottom', 'shoes'] as const;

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

function average(all: Leaning[]): Leaning {
  const mean = (of: (l: Leaning) => number) => all.reduce((sum, l) => sum + of(l), 0) / all.length;
  const each = <K extends string>(of: (l: Leaning) => Record<K, number>) => Object.fromEntries(Object.keys(of(all[0])).map((k) => [k, mean((l) => of(l)[k as K])])) as Record<K, number>;
  return { tops: each((l) => l.tops), beard: each((l) => l.beard), neck: each((l) => l.neck), wrapped: mean((l) => l.wrapped), years: Math.exp(mean((l) => Math.log(l.years))) };
}

export function settle(answers: readonly Answer[]): Partial<Look> {
  const given = <K extends keyof Look>(key: K, from = answers) => from.flatMap((a) => (a[key] === undefined ? [] : [a[key] as Look[K]]));
  const out: Record<string, unknown> = {};
  const yes = (key: keyof Look, v: unknown) => (/beard|over/.test(key) && v !== 'none' ? 'yes' : v); // which beard, which jacket: that comes below
  for (const [key, plain] of Object.entries(PLAIN_UNLESS) as [keyof typeof PLAIN_UNLESS, unknown][]) {
    const values = given(key).map((v) => yes(key, v));
    if (!values.length) continue;
    const [value, times] = most(values);
    if (value === plain || times * 2 > answers.length) out[key] = value === 'yes' ? most(given(key).filter((v) => v !== plain))[0] : value;
    else if (values.includes(plain as never)) out[key] = plain;
  }
  for (const key of ['hairStyle', 'frames', 'sleeves', 'trousers', 'age'] as const) {
    const values = given(key);
    if (values.length) out[key] = most(values)[0];
  }
  const leaning = answers.flatMap((a) => a.leaning ?? []), opened = leaning.flatMap((l) => l.open ?? []);
  if (opened.length) out.over = opened.reduce((a, b) => a + b) > 0 ? 'jacket' : 'none';
  if (leaning.length) {
    const lean = average(leaning);
    Object.assign(out, topOf(lean, out.sleeves as Look['sleeves'], out.over as Look['over']));
    if (out.beard && out.beard !== 'none') out.beard = shapeOf(lean.beard);
    out.age = ageOf(lean.years);
  }
  const open = (a: Partial<Look>) => (a.over ?? 'none') !== 'none', alike = answers.filter((a) => open(a) === open(out));
  for (const key of COLOURS) {
    // A hat's colour only from the answers with that hat, and a t-shirt's from those that saw the same jacket over it.
    const values = given(key, key === 'hatColor' ? answers.filter((a) => a.hat === out.hat) : key === 'top' && alike.length ? alike : answers);
    if (values.length && !(key === 'hatColor' && (out.hat ?? 'none') === 'none')) out[key] = middle(values);
  }
  if (out.hairStyle === 'sides' && out.beard && out.beard !== 'none') out.hair = out.beardColor; // as in one answer: too little of it to measure
  const builds = given('build');
  if (builds.length) out.build = median(builds);
  return out as Partial<Look>;
}
