import { beforeEach, describe, expect, it } from 'vitest';
import { Players } from '@shared/input/players.ts';
import { Extras } from '@shared/runtime/extras.ts';
import { crewScore, trackContest } from '../src/contest.ts';
import type { Inputs } from '../src/contract.ts';
import { startAt } from '../src/sim/index.ts';
import { ALL, bot, idle, input, masher, play, type Player } from './simPlay.ts';

let saved: Map<string, string>;
const make = (contest: boolean) => {
  const extras = new Extras(new Players({ target: new EventTarget() as Window }), {
    slug: 'x', kind: 'points', search: '',
    storage: { getItem: (k) => saved.get(k) ?? null, setItem: (k, v) => { saved.set(k, v); } },
  });
  extras.contest = contest;
  return extras;
};
beforeEach(() => { saved = new Map(); });

const scoreOf = (seed: number, player: Player) => crewScore(play(seed, player).sim.state);

describe('the score', () => {
  it('is the stars and every heap of snow, once each', () => {
    const run = play(5, bot), s = run.sim.state;
    expect(s.heaps).toBe(run.snow);
    expect(s.heaps).toBe(run.events.filter((e) => e.type === 'snow').length);
    expect(crewScore(s)).toBe(s.stars + run.snow);
  });

  it('rewards playing well, not doing nothing or mashing', () => {
    for (const seed of [1, 98]) {
      const good = scoreOf(seed, bot);
      expect(scoreOf(seed, idle)).toBeLessThan(good / 2);
      expect(scoreOf(seed, masher(seed))).toBeLessThan(good / 2);
    }
  });

  it('rewards the grown-up too: good sleds with a wild ball get less', () => {
    const wild = masher(2);
    const crew: Player = (s, p) => [s.phase === 'roll' ? wild(s, p)[0] : bot(s, p)[0], ...bot(s, p).slice(1)] as Inputs;
    expect(scoreOf(1, crew)).toBeLessThan(scoreOf(1, bot) * 0.8);
  });
});

describe('a run in the top five', () => {
  /** The last bit of a run, tracked as main.ts does: a frame of decorating, then the party. */
  const finish = (extras: Extras) => {
    const sim = startAt(3, ALL, 'decorate', 2);
    for (let i = 0; i < 90; i++) { sim.step([input(), input(), input()]); trackContest(extras, sim.state, ALL); }
    expect(extras.board).toEqual([]);
    sim.step([input({ startPressed: true }), input(), input()]);
    expect(sim.state.phase).toBe('party');
    for (let i = 0; i < 60; i++) { sim.step([input(), input(), input()]); trackContest(extras, sim.state, ALL); }
    return crewScore(sim.state);
  };

  it('is recorded once, when the snowman wakes up', () => {
    const extras = make(true);
    extras.begin();
    expect(finish(extras)).toBeGreaterThan(0);
    expect(extras.board).toEqual([{ value: crewScore(startAt(3, ALL, 'party', 2).state), crew: ALL }]);
  });

  it('is not recorded when it was left, nor with the contest off', () => {
    const left = make(true), off = make(false);
    left.begin();
    left.hide();
    finish(left);
    off.begin();
    finish(off);
    expect(saved.size).toBe(0);
  });
});
