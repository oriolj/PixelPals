import { describe, expect, it, vi } from 'vitest';
import { FLOOR, KIDS, TABLE_R, TICK, type GameEvent, type GameState, type Inputs, type KidIndex, type Phase } from '../src/contract.ts';
import { MODELS } from '../src/models/index.ts';
import { createSim, startAt } from '../src/sim/index.ts';
import { BUILD, RIDE } from '../src/sim/tuning.ts';
import { A, ALL, bot, buttonOnly, CREWS, idle, input, masher, play } from './play.ts';

vi.setConfig({ testTimeout: 60_000 }); // whole runs on a busy machine

const seeds = (n: number) => Array.from({ length: n }, (_, i) => i * 97 + 1);
const of = <T extends GameEvent['type']>(events: GameEvent[], type: T) => events.filter((e): e is Extract<GameEvent, { type: T }> => e.type === type);
const PHASES = ['build0', 'wake0', 'ride0', 'build1', 'wake1', 'ride1', 'build2', 'decorate2', 'wake2', 'ride2', 'parade2'];

/** Every number in the state is a number, and everybody is where they can be seen. */
function healthy(s: GameState): void {
  JSON.stringify(s, (key, v) => { if (typeof v === 'number' && !Number.isFinite(v)) throw new Error(`${key} is ${v} at ${s.time}`); return v; });
  for (const k of s.kids) {
    if (k.x < FLOOR.minX || k.x > FLOOR.maxX || k.z < FLOOR.minZ || k.z > FLOOR.maxZ || Math.hypot(k.x, k.z) < TABLE_R - 0.5) throw new Error('child lost');
  }
}
function wholeRun(events: GameEvent[]): void {
  expect(of(events, 'phase').map((e) => e.phase + e.index)).toEqual(PHASES);
  expect(of(events, 'complete').map((e) => e.index)).toEqual([0, 1, 2]);
  expect(of(events, 'alive')).toHaveLength(3);
  // Both children: the same number of cubes, whatever anybody did.
  for (const kid of KIDS) expect(of(events, 'burst').filter((e) => e.kid === kid && e.count !== 0).length).toBeGreaterThanOrEqual(BUILD.cubesPerKid[0]);
}
const until = (sim: ReturnType<typeof createSim>, stop: (s: GameState) => boolean, player = bot, limit = 200) => {
  const events: GameEvent[] = [];
  for (let i = 0; i < limit / TICK && !stop(sim.state); i++) events.push(...sim.step(player(sim.state, ALL)));
  expect(stop(sim.state)).toBe(true);
  return events;
};

describe('a whole run', () => {
  it('is the same for the same seed and inputs', () => {
    const a = play(5, masher(9)), b = play(5, masher(9));
    expect(a.sim.state).toEqual(b.sim.state);
    expect(a.events).toEqual(b.events);
  });

  for (const [name, player] of [['bot', () => bot], ['idle', () => idle], ['one button', () => buttonOnly], ['mashing', masher]] as const) {
    it(`${name}: finishes in 3 to 10 minutes`, () => {
      const times: number[] = [];
      for (const seed of seeds(8)) {
        let tick = 0;
        const run = play(seed, player(seed), ALL, (s) => { if (tick++ % 20 === 0) healthy(s); });
        expect(run.sim.state.done).toBe(true);
        wholeRun(run.events);
        times.push(run.minutes);
      }
      console.log(name, times.map((t) => t.toFixed(1)).join(' '));
      expect(Math.min(...times)).toBeGreaterThan(3);
      expect(Math.max(...times)).toBeLessThan(10);
    });
  }

  it('works with every combination of empty seats', () => {
    for (const crew of CREWS) for (const player of [bot, idle, masher(3)]) {
      const run = play(11, player, crew);
      expect(run.sim.state.done).toBe(true);
      expect(run.minutes).toBeGreaterThan(3);
      expect(run.minutes).toBeLessThan(10);
      wholeRun(run.events);
    }
  });

  it('goes on when seats empty and fill again', () => {
    const sim = createSim(7, ALL), s = sim.state;
    for (let i = 0; i < (10 * 60) / TICK && !s.done; i++) {
      const at = Math.floor(s.time / 13);
      s.grownup = at % 2 === 0;
      s.kids[0].present = at % 3 !== 1;
      s.kids[1].present = at % 3 !== 2;
      sim.step(bot(s, [s.grownup, s.kids[0].present, s.kids[1].present]));
      if (i % 20 === 0) healthy(s);
    }
    expect(s.done).toBe(true);
  });

  it('survives broken input', () => {
    const bad = input({ x: NaN, y: Infinity, a: true, aPressed: true });
    for (const phase of ['build', 'decorate', 'wake', 'ride', 'parade'] as Phase[]) {
      const sim = startAt(3, ALL, phase, 0);
      for (let i = 0; i < 600; i++) sim.step([bad, bad, bad]);
      healthy(sim.state);
    }
  });

  it('shows one figure of each size, and every figure in some run', () => {
    const seen = new Set<string>();
    for (let seed = 0; seed < 80; seed++) {
      const { figures } = startAt(seed, ALL, 'parade', 2).state;
      expect(figures.map((f) => MODELS[f.model].size)).toEqual([0, 1, 2]);
      figures.forEach((f) => seen.add(f.model));
    }
    expect(seen.size).toBe(12);
  });
});

describe('fair', () => {
  it('deals both children the same cubes, blocks and targets', () => {
    for (const seed of seeds(12)) for (const index of [0, 1, 2]) {
      const sim = startAt(seed, ALL, 'build', index);
      expect(sim.state.kids.map((k) => k.left)).toEqual([BUILD.cubesPerKid[index], BUILD.cubesPerKid[index]]);
      const events = until(sim, (s) => s.phase !== 'build');
      const blocks = KIDS.map((kid) => of(events, 'click').filter((e) => e.kid === kid && e.finish !== 'sparkle').length);
      expect(Math.abs(blocks[0] - blocks[1]), `${sim.state.figures[index].model} ${blocks}`).toBeLessThanOrEqual(1);
      const { things } = startAt(seed, ALL, 'ride', index).state.ride;
      for (const kid of KIDS) expect(things.filter((t) => t.type === 'target' && t.kid === kid)).toHaveLength(RIDE.targets);
    }
  });
});

describe('building', () => {
  it('fills every place, and the figure keeps its looks', () => {
    for (const seed of seeds(12)) for (const index of [0, 1, 2]) {
      const sim = startAt(seed, ALL, 'build', index);
      until(sim, (s) => s.phase !== 'build', masher(seed));
      const f = sim.state.figures[index], { voxels } = MODELS[f.model];
      expect(f.cells.every((c) => c === 2)).toBe(true);
      expect(f.colors.filter((c, i) => c !== voxels[i].block).length).toBeLessThanOrEqual(voxels.length * BUILD.stripeShare + 1);
    }
  });

  it('answers every press of a child', () => {
    const sim = createSim(4, ALL);
    until(sim, (s) => s.time > 4, idle);
    for (let i = 0; i < 40; i++) {
      const events = sim.step([null, A, A]);
      for (const kid of KIDS) expect(events.some((e) => 'kid' in e && e.kid === kid && ['grab', 'call', 'hop', 'burst'].includes(e.type))).toBe(true);
      for (let j = 0; j < 12; j++) sim.step([null, input(), input()]);
    }
  });

  it('A grabs, and the cube opens at the turntable', () => {
    const sim = createSim(2, ALL), s = sim.state;
    until(sim, () => s.cubes.some((c) => c.kid === 0 && c.state === 'rest'), idle);
    const c = s.cubes.find((o) => o.kid === 0 && o.state === 'rest')!;
    Object.assign(s.kids[0], { x: c.x + 1, z: c.z });
    expect(of(sim.step([null, A, null]), 'grab')).toHaveLength(1);
    expect(s.kids[0].carrying).toBe(c.id);
    const walk = (): Inputs => {
      const k = s.kids[0], r = Math.hypot(k.x, k.z);
      return [null, input({ x: -k.x / r, y: -k.z / r }), null];
    };
    const events: GameEvent[] = [];
    for (let i = 0; i < 120 && s.kids[0].carrying >= 0; i++) events.push(...sim.step(walk()));
    expect(of(events, 'burst').filter((e) => e.kid === 0 && e.own)).toHaveLength(1);
  });

  it('the turned table decides which side fills', () => {
    const filledSide = (turn: number) => {
      const sim = startAt(6, ALL, 'build', 2), s = sim.state;
      until(sim, () => s.phaseTime > 14, (st, p) => { st.turn = turn; st.spin = 0; return [input(), ...bot(st, p).slice(1)] as Inputs; });
      const f = s.figures[2], { voxels } = MODELS[f.model];
      let z = 0;
      f.cells.forEach((c, i) => { if (c === 2) z += voxels[i].z; });
      return z;
    };
    expect(filledSide(0)).toBeGreaterThan(filledSide(Math.PI));
  });
});

describe('the crane', () => {
  const hang = () => {
    const sim = startAt(8, ALL, 'build', 1);
    until(sim, (s) => s.crane.phase === 'hang');
    return sim;
  };
  it('a good drop is perfect, a bad one bounces and is helped in the end', () => {
    const good = hang();
    good.state.turn = good.state.crane.yaw; good.state.spin = 0; good.state.crane.time = 0;
    const land = of(Array.from({ length: 40 }, (_, i) => good.step([i ? input() : A, input(), input()])).flat(), 'craneLand');
    expect(land[0]?.perfect).toBe(true);

    const bad = hang(), events: GameEvent[] = [];
    for (let i = 0; i < 20 / TICK && !of(events, 'craneLand').length; i++) {
      bad.state.turn = bad.state.crane.part >= 0 ? bad.state.crane.yaw + 2 : 0;
      events.push(...bad.step([bad.state.crane.phase === 'hang' ? A : input(), input(), input()]));
    }
    expect(of(events, 'craneBounce')).toHaveLength(2);
    expect(of(events, 'craneLand')).toHaveLength(1);
  });
});

describe('riding', () => {
  it('a trick pops the thing in the child\'s own colour only', () => {
    const sim = startAt(1, ALL, 'ride', 0), s = sim.state;
    until(sim, () => s.ride.s > 30, idle);
    const hits = (kid: KidIndex) => s.ride.things.filter((t) => t.type === 'target' && t.kid === kid && t.hit >= 0).length;
    const events = sim.step([input(), A, input()]);
    expect(of(events, 'trick')).toHaveLength(1);
    expect([hits(0), hits(1)]).toEqual([1, 0]);
    expect(of(sim.step([input(), input(), A]), 'duet')).toHaveLength(1);
  });
  it('the bot pops nearly everything and takes most stars', () => {
    const sim = startAt(1, ALL, 'ride', 1);
    const events = until(sim, (s) => s.phase !== 'ride');
    expect(of(events, 'target').length).toBeGreaterThanOrEqual(20);
    expect(of(events, 'star').length).toBeGreaterThan(20);
  });
});

describe('decorating', () => {
  it('everything sticks, equally for both, and Start ends it', () => {
    const sim = startAt(1, ALL, 'decorate', 2), s = sim.state;
    until(sim, () => s.phaseTime > 3, idle);
    const events: GameEvent[] = [];
    for (let i = 0; i < 100; i++) events.push(...sim.step([input(), ...(i % 10 ? [input(), input()] : [A, A])] as Inputs));
    const kinds = [1, 2].map((seat) => of(events, 'deco').filter((e) => e.seat === seat).map((e) => e.kind));
    expect(kinds[0]).toHaveLength(10);
    expect(kinds[1]).toEqual(kinds[0]);
    expect(new Set(s.figures[2].decos.map((d) => d.voxel)).size).toBe(s.figures[2].decos.length);
    sim.step([input({ startPressed: true }), input(), input()]);
    expect(s.phase).toBe('wake');
  });
});
