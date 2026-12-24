import { beforeEach, describe, expect, it } from 'vitest';
import { Players } from '@shared/input/players.ts';
import { Extras } from '@shared/runtime/extras.ts';
import { keepScore, points } from '../src/contest.ts';
import { RUN_SECONDS, type Inputs } from '../src/contract.ts';
import { createSim } from '../src/sim/index.ts';
import { T } from '../src/sim/tuning.ts';

const calm: Inputs = [0, 1, 2].map(() => ({ x: 0, y: 0, a: false, aPressed: false, bPressed: false })) as Inputs;
let extras: Extras;
beforeEach(() => {
  extras = new Extras(new Players({ target: new EventTarget() as Window }), { slug: 'x', kind: 'points', storage: null, search: '?contest' });
});

/** A run at `time` with `share` of the city down, one tick later. */
function at(time: number, share: number) {
  const sim = createSim(1, [true, true, false], 'day'), s = sim.state;
  const go = (t: number, part: number) => {
    s.time = t; s.destroyed = Math.max(s.destroyed, Math.ceil(s.total * part));
    keepScore(extras, s, sim.step(calm));
  };
  extras.begin();
  go(time, share);
  return { s, go };
}

describe('the points', () => {
  it('count the city that is down, up to 1000', () => {
    expect(points(createSim(1, [true, true, true], 'day').state)).toBe(0);
    expect(points(at(100, T.early / 2).s)).toBeCloseTo(500, -1);
    expect(points(at(100, T.early - 0.01).s)).toBeLessThan(1000);
    expect(points(at(RUN_SECONDS - 0.5, T.early).s)).toBe(1000);
  });
  it('are more the sooner it is down, and waiting or breaking the rest adds nothing', () => {
    const quick = at(200, T.early), before = points(quick.s);
    expect(quick.s.phase).toBe('play');
    expect(before).toBeGreaterThan(points(at(230, T.early).s));
    quick.go(T.runMin, 1);
    expect(quick.s.phase).toBe('party');
    expect(points(quick.s)).toBe(before);
    // ending early beats dawdling to the last second with everything broken
    expect(points(at(T.runMin, T.early).s)).toBeGreaterThan(points(at(RUN_SECONDS - 1, 1).s));
  });
});

describe('without a driver', () => {
  it('what falls while the autopilot drives is worth nothing', () => {
    const { s, go } = at(100, 0.4), before = points(s);
    s.present[0] = false; // the grown-up's pad died
    go(200, 1);
    expect(s.clearedAt).not.toBeNull();
    expect(points(s)).toBeLessThan(before * 1.5 + 1); // the bonus shrinks with it
    expect(s.earned).toBeLessThan(s.total * 0.41);
  });
});

describe('the top five', () => {
  it('keeps a finished run once, with its crew, and not what falls during the party', () => {
    const run = at(RUN_SECONDS, 0.5), value = points(run.s);
    expect(run.s.phase).toBe('party');
    for (let i = 0; i < 5; i++) run.go(RUN_SECONDS, 0.8);
    expect(extras.board).toEqual([{ value, crew: [true, true, false] }]);
  });
  it('does not keep a run that is left, or any with the contest off', () => {
    const left = at(100, 0.5);
    extras.hide();
    left.go(RUN_SECONDS, 0.6);
    extras.contest = false;
    at(RUN_SECONDS, 0.5);
    expect(extras.board).toEqual([]);
  });
});
