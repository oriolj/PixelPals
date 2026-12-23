import { describe, expect, it, vi } from 'vitest';
import {
  CARRY_MAX, CREATURE_KINDS, LOADS_CREATURE, LOADS_PER_DAY, SITE, TICK, UNDERS, YARD,
  type GameEvent, type GameState, type Inputs, type Present,
} from '../src/contract.ts';
import { designCreature } from '../src/sim/creatures.ts';
import { designHouse } from '../src/sim/house.ts';
import { createSim, startAt } from '../src/sim/index.ts';
import { hanging } from '../src/sim/smash.ts';
import { ALL, bot, CREWS, idle, input, masher, onlyA, play, type Player } from './simPlay.ts';

vi.setConfig({ testTimeout: 60_000 }); // whole runs, and the machine may be busy

const seeds = (n: number) => Array.from({ length: n }, (_, i) => i * 97 + 1);
const A = input({ a: true, aPressed: true });
const ORDER = ['day0', 'night0', 'morning0', 'day1', 'night1', 'morning1', 'day2', 'choose2', 'build2', 'smash2', 'party2'];

/** Fails on anything a player would see as broken. */
function healthy(s: GameState): void {
  const things = [s.grownup, ...s.kids, s.wolf, ...s.sheep, ...s.visitors];
  const numbers = [s.time, s.clock, s.smash.power, s.crane.sway, s.creature.heading, ...things.flatMap((t) => [t.x, t.y, t.z, t.facing, t.speed]), ...s.loose.flatMap((l) => [l.x, l.y, l.z])];
  if (!numbers.every(Number.isFinite)) throw new Error(`not finite at ${s.time} in ${s.phase}`);
  if (s.phase === 'smash' || s.phase === 'party') return;
  for (const t of [s.grownup, ...s.kids, s.wolf, ...s.sheep, ...s.loose]) {
    if (t.x < YARD.minX - 0.01 || t.x > YARD.maxX + 0.01 || t.z < YARD.minZ - 0.01 || t.z > YARD.maxZ + 0.01) throw new Error(`out of the yard at ${s.time} in ${s.phase}`);
  }
  for (const k of s.kids) if (k.carry.length > CARRY_MAX || k.y < 0 || k.y > 1) throw new Error(`odd child at ${s.time}`);
}
function finished(run: ReturnType<typeof play>): void {
  const s = run.sim.state;
  expect(s.done).toBe(true);
  expect(run.phases.slice(1).map((p) => p.phase + p.round).join()).toBe(ORDER.join());
  expect(s.house.built.some(Boolean)).toBe(false); // built (every cell, below), and smashed (every cell, too)
  expect(s.creature.built.every(Boolean)).toBe(true);
  const flown = run.events.flatMap((e) => (e.type === 'smash' ? [...e.cells, ...e.falls] : []));
  expect(flown.length).toBe(s.house.plan.length);
  expect(new Set(flown).size).toBe(flown.length);
  expect(run.time).toBeGreaterThan(180);
  expect(run.time).toBeLessThan(660); // nobody plays: every part takes its longest
  // Every cell was placed once, with an event.
  for (const creature of [false, true]) {
    const cells = run.events.flatMap((e) => (e.type === 'place' && e.creature === creature ? e.cells : []));
    expect(cells.length).toBe((creature ? s.creature : s.house).plan.length);
    expect(new Set(cells).size).toBe(cells.length);
  }
}
const placed = (events: GameEvent[], by: 0 | 1) => events.filter((e) => e.type === 'place' && e.by === by).length;

describe('a whole run', () => {
  it('is identical for the same seed and inputs', () => {
    const a = play(5, masher(9)), b = play(5, masher(9));
    expect(a.sim.state).toEqual(b.sim.state);
    expect(a.events).toEqual(b.events);
  });
  it('finishes when nobody touches anything', () => { for (const seed of seeds(6)) finished(play(seed, idle, ALL, healthy)); });
  it('survives button mashing', () => { for (const seed of seeds(20)) finished(play(seed, masher(seed), ALL, healthy)); });
  it('works with every combination of empty seats', () => {
    for (const crew of CREWS) for (const player of [bot, idle, masher(3)] as Player[]) finished(play(11, player, crew, healthy));
  });
  it('with the bot lasts 4 to 8 minutes, and both children do the same', () => {
    for (const seed of seeds(12)) {
      const run = play(seed, bot, ALL, healthy);
      finished(run);
      expect(run.time).toBeGreaterThan(240);
      expect(run.time).toBeLessThan(480);
      expect(placed(run.events, 0)).toBeGreaterThan(0.9 * (3 * LOADS_PER_DAY + LOADS_CREATURE));
      expect(Math.abs(placed(run.events, 0) - placed(run.events, 1))).toBeLessThanOrEqual(2);
      expect(run.events.filter((e) => e.type === 'dropFit').length).toBe(11);
      expect(run.events.some((e) => e.type === 'hit' && e.together)).toBe(true);
      expect(run.events.filter((e) => e.type === 'bounce').length).toBeGreaterThan(8);
    }
  });
  it('can be played with one button and no stick', () => {
    const run = play(3, onlyA, ALL, healthy);
    finished(run);
    expect(placed(run.events, 0)).toBeGreaterThan(40);
    expect(placed(run.events, 1)).toBeGreaterThan(40);
  });
  it('ignores nonsense from a broken pad', () => {
    const bad = input({ x: NaN, y: Infinity });
    finished(play(1, () => [bad, bad, bad], ALL, healthy));
  });
});

describe('the building', () => {
  it('differs by seed, stays on the site, and halves are equal', () => {
    const looks = new Set<string>();
    for (const seed of seeds(40)) {
      const { plan, style } = designHouse(seed);
      looks.add(JSON.stringify([style, plan.length]));
      expect(new Set(plan.map((c) => `${c.x},${c.y},${c.z}`)).size).toBe(plan.length);
      for (const c of plan) {
        expect(c.x >= SITE.minX && c.x <= SITE.maxX && c.z >= SITE.minZ && c.z <= SITE.maxZ + 1 && c.y >= 0 && c.y < SITE.maxY, JSON.stringify(c)).toBe(true);
      }
      for (const day of [0, 1, 2]) {
        const n = (part: string) => plan.filter((c) => c.day === day && c.part === part).length;
        expect(n('kid0')).toBeGreaterThanOrEqual(LOADS_PER_DAY);
        expect(Math.abs(n('kid0') - n('kid1')) / n('kid0')).toBeLessThan(0.1);
        for (const piece of ['piece0', 'piece1', 'piece2']) expect(n(piece)).toBeGreaterThan(3);
        if (day < 2) expect(n('gift')).toBeGreaterThanOrEqual(4);
      }
    }
    expect(looks.size).toBeGreaterThan(25);
  });
  it('every creature has enough for both children, and nothing hides the riders', () => {
    for (const f of CREATURE_KINDS) for (const b of CREATURE_KINDS) for (const u of UNDERS) {
      const plan = designCreature(f, b, u);
      for (const part of ['kid0', 'kid1']) expect(plan.filter((c) => c.part === part).length).toBeGreaterThan(30);
      expect(plan.some((c) => c.y >= 4 && c.x >= -2 && c.x <= 2 && c.z >= -2 && c.z <= 1)).toBe(false);
    }
  });
  it('gives both children the same things at the same distance', () => {
    for (const seed of seeds(10)) for (const round of [0, 1, 2]) {
      const { nodes } = startAt(seed, ALL, 'day', round).state;
      const of = (kid: number) => nodes.filter((n) => n.kid === kid).map((n) => [Math.abs(n.x), n.z, n.kind, n.need, n.block]);
      expect(of(0)).toEqual(of(1));
      expect(of(0).length).toBe(5);
    }
  });
});

describe('controls', () => {
  it('answer at once', () => {
    const sim = createSim(1, ALL);
    for (let i = 0; i < 30; i++) sim.step([input(), input(), input()]);
    const x = sim.state.kids[0].x;
    const events = sim.step([A, A, A]);
    expect(events.filter((e) => e.type === 'hop' || e.type === 'hit' || e.type === 'honk').length).toBe(3);
    for (let i = 0; i < 12; i++) sim.step([input(), input({ x: -1 }), input()]);
    expect(sim.state.kids[0].x).toBeLessThan(x - 0.4);
  });

  it('a drop beside its place bounces, and gets easier', () => {
    const sim = createSim(2, ALL), s = sim.state;
    const player = (): Inputs => {
      const boss = bot(s, ALL)[0]!;
      const press = s.crane.aiming && Math.abs(s.crane.sway) > 0.9;
      return [s.crane.aiming ? input({ a: press, aPressed: press && Math.round(s.time * 60) % 10 === 0 }) : boss, input(), input()];
    };
    const events: GameEvent[] = [];
    for (let i = 0; i < 40 / TICK && !events.some((e) => e.type === 'dropFit'); i++) events.push(...sim.step(player()));
    const misses = events.filter((e) => e.type === 'dropMiss').length;
    expect(misses).toBeGreaterThanOrEqual(3);
    expect(misses).toBeLessThanOrEqual(7);
    expect(events.some((e) => e.type === 'dropFit')).toBe(true);
  });

  it('the lamp slows visitors down and cushions bounce them', () => {
    const arrive = (light: boolean): number => {
      const sim = startAt(4, ALL, 'night', 0);
      for (let i = 0; i < 45 / TICK; i++) {
        for (const l of sim.state.lanterns) l.fuel = light ? 1 : 0;
        Object.assign(sim.state.grownup, { x: 11.9, z: 8.9 });
        if (sim.step([input(), input(), input()]).some((e) => e.type === 'enter')) return i * TICK;
      }
      return 99;
    };
    expect(arrive(true)).toBeGreaterThan(arrive(false) + 3);
    const sim = startAt(4, ALL, 'night', 0);
    const laid = [...Array(40)].flatMap((_, i) => sim.step([input(), input({ x: 1, a: i === 30, aPressed: i === 30 }), input()]));
    expect(laid.filter((e) => e.type === 'cushion').length).toBe(1);
  });

  it('someone can join, or leave, in the middle', () => {
    const present: Present = [false, true, false];
    const sim = createSim(4, present), s = sim.state;
    for (let i = 0; i < 1200; i++) sim.step(bot(s, present));
    present[2] = s.kids[1].present = true;
    for (let i = 0; i < 6000 && s.round === 0; i++) sim.step(bot(s, present));
    s.kids[0].carry = ['wood', 'wood'];
    present[1] = s.kids[0].present = false;
    for (let i = 0; i < 30000 && !s.done; i++) { sim.step(bot(s, present)); healthy(s); }
    expect(s.done).toBe(true);
    expect(s.house.built.some(Boolean)).toBe(false);
  });
});

describe('the smash', () => {
  const smash = (seed: number, player: Player, present: Present = ALL) => {
    const sim = startAt(seed, present, 'smash', 2), s = sim.state, events: GameEvent[] = [];
    let ticks = 0, still = 0, longest = 0;
    for (; s.phase === 'smash' && ticks < 130 / TICK; ticks++) {
      const { x, z, heading } = s.creature;
      events.push(...sim.step(player(s, present)));
      still = s.phaseTime < 3 || s.smash.left <= 0 || Math.hypot(s.creature.x - x, s.creature.z - z) > 0.002 || Math.abs(s.creature.heading - heading) > 0.002 ? 0 : still + TICK;
      longest = Math.max(longest, still);
    }
    return { s, events, seconds: ticks * TICK, longest };
  };
  const mash: Player = (s, present) => bot(s, present).map((i, seat) => i && { ...i, aPressed: Math.round(s.time * 60) % (9 + seat) === 0 }) as Inputs;

  it('ends for every crew, whatever they do, and never gets stuck', () => {
    for (const crew of CREWS) for (const player of [bot, idle, mash, masher(3), onlyA]) {
      const run = smash(11, player, crew);
      expect(run.s.phase).toBe('party');
      expect(run.s.smash.left).toBe(0);
      expect(run.s.smash.stars).toBeGreaterThanOrEqual(1);
      expect(run.seconds).toBeLessThan(112);
      expect(run.longest).toBeLessThan(2);
    }
  });
  it('is quicker for those who play: 35 to 90 seconds', () => {
    for (const seed of seeds(5)) {
      const [slow, normal, fast] = [idle, bot, mash].map((p) => smash(seed, p));
      expect(slow.seconds).toBeGreaterThan(normal.seconds + 10);
      expect(normal.seconds).toBeGreaterThan(fast.seconds);
      expect(normal.seconds).toBeLessThan(90);
      expect(fast.seconds).toBeGreaterThan(30);
      expect(fast.s.smash.stars).toBeGreaterThan(slow.s.smash.stars);
    }
  });
  it('gives both children the same power', () => {
    const hits = [0, 0];
    for (const seed of seeds(6)) {
      const { events, s } = smash(seed, bot);
      for (const kid of [0, 1] as const) {
        expect(s.smash.flown[kid + 1]).toBeGreaterThan(20);
        hits[kid] += events.filter((e) => e.type === 'smash' && e.by === kid + 1).reduce((n, e) => n + (e.type === 'smash' ? e.cells.length : 0), 0);
      }
    }
    expect(Math.abs(hits[0] - hits[1]) / hits[0]).toBeLessThan(0.15);
  });
  it('moves more blocks at speed', () => {
    const hits = smash(1, mash).events.flatMap((e) => (e.type === 'smash' && e.by === 'body' ? [e] : []));
    const mean = (list: typeof hits) => list.reduce((n, e) => n + e.cells.length, 0) / list.length;
    expect(mean(hits.filter((e) => e.power > 0.6))).toBeGreaterThan(1.5 * mean(hits.filter((e) => e.power < 0.2)));
  });
  it('can be steered by a child, alone or against a quiet grown-up', () => {
    for (const crew of [ALL, [false, true, false], [false, false, true]] as Present[]) for (const kid of [1, 2]) {
      if (!crew[kid]) continue;
      const sim = startAt(2, crew, 'smash', 2), c = sim.state.creature;
      for (let i = 0; i < 4.5 / TICK; i++) sim.step(crew.map((on, seat) => (on ? input({ x: seat === kid ? 1 : 0 }) : null)) as Inputs);
      expect(c.x).toBeGreaterThan(4);
    }
  });
  it('visitors climb on, tumble off and come back', () => {
    const { events } = smash(3, bot), count = (type: string) => events.filter((e) => e.type === type).length;
    expect(count('tumble')).toBeGreaterThan(3);
    expect(count('climb')).toBeGreaterThan(6 + count('tumble') - 4);
  });
  it('nothing of the castle hangs in the air at the start', () => {
    for (const seed of seeds(40)) { const { plan } = designHouse(seed); expect(hanging(plan, plan.map(() => true))).toEqual([]); }
  });
});
