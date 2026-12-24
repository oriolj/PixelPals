import { describe, expect, it } from 'vitest';
import { Players } from '@shared/input/players.ts';
import { Extras } from '@shared/runtime/extras.ts';
import type { GameEvent, GameState, Inputs, Present } from '../src/contract.ts';
import { BEDROCK, COLS, STRIDE } from '../src/contract.ts';
import { createScore, keepScore, worth } from '../src/score.ts';
import { createSim, startAt } from '../src/sim/index.ts';
import { T } from '../src/sim/tuning.ts';
import { at, cellOf, flood, free, pathTo } from '../src/sim/util.ts';
import { ALL, bot, count, CREWS, idle, input, masher, play, seats, type Player } from './play.ts';

/** Only this seat does anything; the others sit there. */
const only = (seat: number): Player => (s, present) => bot(s, present).map((i, n) => i && (n === seat ? i : input())) as Inputs;
/** A grown-up who goes for the nearest find and holds A towards the rock in the way. */
const driller: Player = (s, present) => {
  if (s.phase !== 'dig') return only(0)(s, present);
  const { dist, prev } = flood(cellOf(s.cart), (cell, i) => (cell === BEDROCK || Math.floor(i / COLS / STRIDE) !== s.depth ? Infinity : free(cell) ? 1 : 3), s.grid);
  const here = cellOf(s.cart), { dir } = s.cart;
  const goal = s.finds.filter((f) => f.depth === s.depth && !f.out && f.kind !== 'bone').map((f) => at(f.c, f.r)).sort((a, b) => dist[a] - dist[b])[0];
  const step = goal === undefined ? undefined : pathTo(prev, goal)[0];
  if (step === undefined) return seats(input(), input(), input());
  const tap = Math.round(s.time * 60) % 12 === 0;
  const want = { x: (step % COLS) - (here % COLS), y: Math.floor(step / COLS) - Math.floor(here / COLS) };
  // It does not turn round between two cells.
  const to = want.x * dir.x + want.y * dir.y < 0 ? dir : want;
  return seats(input({ ...to, a: !free(s.grid[step]), aPressed: tap }), input(), input());
};
const SEEDS = [1, 2, 3, 4, 5, 6];

describe('with the mole switched off', () => {
  it('it never comes, and an active crew of any size still finds everything', () => {
    for (const crew of CREWS) for (const seed of SEEDS.slice(0, 3)) {
      const { sim, events } = play(seed, bot, crew, undefined, false);
      expect(sim.state.done, `${crew} ${seed}`).toBe(true);
      expect(sim.state.finds.every((f) => f.out)).toBe(true);
      expect(count(events, 'mole')).toBe(0);
    }
  }, 120_000);
  it('one person alone can open every gate, whichever seat, while the others only sit there', () => {
    for (const player of [driller, only(1), only(2)]) for (const seed of SEEDS) {
      const { sim, events, phases } = play(seed, player, ALL, undefined, false);
      expect(sim.state.done, `${player.name} ${seed} ${phases}`).toBe(true);
      expect(count(events, 'mole')).toBe(0);
    }
  }, 240_000);
  it('an idle crew waits, and the closest find still sparkles', () => {
    const run = (helper: boolean) => {
      const sim = createSim(1, ALL, helper), events: GameEvent[] = [];
      for (let i = 0; i < 90 * 60; i++) events.push(...sim.step(idle(sim.state, ALL)));
      return { events, state: sim.state };
    };
    const off = run(false);
    expect(count(off.events, 'mole') + count(off.events, 'dig')).toBe(0);
    expect(off.state.depth).toBe(0);
    expect(off.state.finds.some((f) => f.depth === 0 && f.lit)).toBe(true);
    expect(count(run(true).events, 'mole')).toBeGreaterThan(0);
  });
});

describe('the score', () => {
  const scored = (seed: number, player: Player, present: Present = ALL, helper = true): number => {
    const score = createScore();
    play(seed, player, present, (s, e) => score.add(s, e), helper);
    return score.value;
  };
  it('is high for a good crew, middling for mashers and next to nothing for an idle crew', () => {
    for (const seed of SEEDS.slice(0, 3)) {
      const good = scored(seed, bot);
      expect(scored(seed, masher(seed))).toBeLessThan(good * 0.7);
      expect(scored(seed, idle)).toBeLessThan(good * 0.05);
    }
  }, 60_000);
  it('leaves out what the helpers on empty seats do', () => {
    expect(scored(1, bot, [false, false, false])).toBe(0);
    expect(scored(1, idle, [true, false, false])).toBeLessThan(50);
  }, 60_000);

  const s = (over: Partial<GameState> = {}): GameState => Object.assign(startAt(1, ALL, 'dig', 0).state, over);
  const add = (state: GameState, ...events: GameEvent[]): number => { const score = createScore(); score.add(state, events); return score.value; };
  const dig = (who: 0 | 1 | 2 | 'mole' | 'blast'): GameEvent => ({ type: 'dig', who, c: 1, r: 1, cell: 1 });
  const vein: GameEvent = { type: 'vein', gem: 'gold', x: 1.5, y: 1.5 };
  it('pays a treasure less the later it is found, and never nothing', () => {
    expect([0, 16, T.mole.from, 500].map(worth)).toEqual([10, 5, 1, 1]);
    expect(add(s(), dig(1), vein)).toBe(10);
    expect(add(s({ phaseTime: 100 }), dig(1), vein)).toBe(1);
  });
  it('goes to whoever dug: not the mole, not an empty seat, and a blast belongs to who lit it', () => {
    const boom: GameEvent = { type: 'boom', id: 0, by: 2, x: 1, y: 1, chain: 0, broken: 1 };
    expect(add(s(), dig('mole'), vein)).toBe(0);
    expect(add(s(), boom, dig('blast'), vein)).toBe(20);
    expect(add(s({ present: [true, true, false] }), boom, dig('blast'), vein)).toBe(0);
  });
  it('pays a gem in the ride only when it was aimed at', () => {
    const grab: GameEvent = { type: 'grab', kid: 0, gem: 'gold', s: 1 }, reach: GameEvent = { type: 'reach', kid: 0 };
    expect(add(s(), grab, grab)).toBe(4);
    expect(add(s(), reach, grab, grab)).toBe(2);
    expect(add(s(), reach, grab, reach, grab)).toBe(0);
  });
});

describe('the contest', () => {
  const setUp = (contest: boolean) => {
    const kept = new Map<string, string>();
    const storage = { getItem: (k: string) => kept.get(k) ?? null, setItem: (k: string, v: string) => { kept.set(k, v); } };
    const extras = new Extras(new Players(), { slug: 'treasure-mine', kind: 'points', storage, search: '' });
    extras.contest = contest;
    const run = (whole: boolean, present: Present = ALL): number => {
      const score = createScore();
      extras.begin();
      play(1, bot, present, (s, e) => { if (whole || s.phase === 'dig') keepScore(extras, score, s, e); });
      extras.hide();
      return score.value;
    };
    return { extras, kept, run };
  };
  it('remembers a run once, with its crew, and forgets one that was left', () => {
    const { extras, kept, run } = setUp(true);
    run(false);
    expect(extras.board).toEqual([]);
    const value = run(true, [true, true, false]);
    expect(value).toBeGreaterThan(0);
    expect(extras.board).toEqual([{ value, crew: [true, true, false] }]);
    expect(JSON.parse(kept.get('treasure-mine.extras')!).board).toHaveLength(1);
  }, 60_000);
  it('does nothing while it is off', () => {
    const { extras, kept, run } = setUp(false);
    run(true);
    expect(extras.board).toEqual([]);
    expect(kept.size).toBe(0);
  }, 60_000);
});
