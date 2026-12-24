import { describe, expect, it } from 'vitest';
import { STACK_MAX, TICK, type GameEvent, type GameState, type Inputs, type KidIndex, type Present } from '../src/contract.ts';
import { createSim, MOMENTS, startAt } from '../src/sim/index.ts';
import { ALL, bot, count, CREWS, idle, input, masher, onlyA, play, type Player, type Run } from './simPlay.ts';

const seeds = (n: number, from = 1) => Array.from({ length: n }, (_, i) => from + i * 97);
const MINUTE = 60;

/** Fails on anything a player would see as broken. */
function healthy() {
  let away = [0, 0, 0];
  return (s: GameState): void => {
    const c = s.cart, bodies = [c, c.grownup, ...s.kids, ...s.animals, s.helper, ...s.flights];
    for (const b of bodies) if (![b.x, b.y, b.z].every(Number.isFinite)) throw new Error(`not finite at ${s.time}`);
    if (![c.vx, c.vz, c.tilt, c.heading, s.treasure].every(Number.isFinite)) throw new Error(`cart at ${s.time}`);
    for (const k of s.kids) if (k.stack.length > STACK_MAX) throw new Error('stack too high');
    // Nobody is ever gone for more than a few seconds.
    away = [c, ...s.kids].map((b, i) => (b.mode === 'fall' || b.mode === 'cloud' ? away[i] + TICK : 0));
    if (Math.max(...away) > 5) throw new Error(`somebody is lost at ${s.time}`);
    if (s.phase === 'travel') for (const k of s.kids) {
      if (k.present && k.mode === 'walk' && Math.abs(k.x - c.x) > 48) throw new Error(`too far apart: ${k.x - c.x} at ${s.time}`);
    }
  };
}
/** The whole story, once each, in order. */
function complete(run: Run, name: string): void {
  const { state: s } = run.sim;
  expect(s.done, `${name} finishes (stopped at leg ${s.leg} ${s.phase})`).toBe(true);
  expect(run.events.flatMap((e) => (e.type === 'phase' ? [e.phase] : [])), name).toEqual(['travel', 'treasure', 'slide', 'party']);
  expect(run.events.flatMap((e) => (e.type === 'arrive' ? [e.island] : [])), name).toEqual([0, 1, 2, 3, 4, 5, 6]);
  expect(run.events.flatMap((e) => (e.type === 'dragon' ? [e.mode] : [])), name).toEqual(['waking', 'flying', 'party']);
  expect(count(run.events, 'open')).toBe(1);
  expect(count(run.events, 'launch')).toBe(1);
  expect(run.time, name).toBeGreaterThan(3 * MINUTE);
  expect(run.time, name).toBeLessThan(10 * MINUTE);
  expect(s.kids[0].gems, name).toBe(18);
  expect(s.kids[1].gems, name).toBe(18);
}

describe('a whole run', () => {
  it('is identical for the same seed and inputs', () => {
    const a = play(5, masher(9)), b = play(5, masher(9));
    expect(a.sim.state).toEqual(b.sim.state);
    expect(a.events).toEqual(b.events);
  });
  it('with the bot takes 4 to 7 minutes and goes well', () => {
    for (const seed of seeds(20)) {
      const run = play(seed, bot, ALL, healthy());
      complete(run, `bot ${seed}`);
      expect(run.time).toBeGreaterThan(4 * MINUTE);
      expect(run.time).toBeLessThan(7 * MINUTE);
      expect(count(run.events, 'combo')).toBeGreaterThan(2);
      const by = (kid: KidIndex) => run.events.filter((e) => e.type === 'snap' && e.by === kid).length;
      expect(Math.min(by(0), by(1)) / Math.max(by(0), by(1)), 'the same work for both').toBeGreaterThan(0.75);
    }
  }, 30000);
  it('finishes by itself when nobody touches anything', () => {
    for (const seed of seeds(6)) complete(play(seed, idle, ALL, healthy()), `idle ${seed}`);
  }, 30000);
  it('survives button mashing', () => {
    for (const seed of seeds(24)) complete(play(seed, masher(seed), ALL, healthy()), `mash ${seed}`);
  }, 30000);
  it('works for children who only press A', () => {
    for (const seed of seeds(6)) {
      const run = play(seed, onlyA, ALL, healthy());
      complete(run, `A ${seed}`);
      expect(run.events.filter((e) => e.type === 'snap' && e.by !== 'helper').length).toBeGreaterThan(100);
    }
  }, 30000);
  it('works with every combination of empty seats', () => {
    for (const crew of CREWS) for (const [name, player] of [['bot', bot], ['idle', idle], ['mash', masher(3)]] as [string, Player][]) {
      const run = play(11, player, crew, healthy());
      complete(run, `${name} ${crew.map(Number).join('')}`);
      for (const kid of [0, 1] as const) {
        if (!crew[kid + 1]) expect(run.events.some((e) => (e.type === 'mine' || e.type === 'hop') && e.kid === kid)).toBe(false);
      }
    }
  }, 30000);
  it('ignores broken input', () => {
    const bad: Player = () => [0, 1, 2].map((i) => input({ x: NaN, y: i ? Infinity : NaN, a: true, aPressed: true })) as Inputs;
    complete(play(4, bad, ALL, healthy()), 'NaN');
    const sim = createSim(NaN, ALL);
    expect(() => { for (let i = 0; i < 300; i++) sim.step([] as unknown as Inputs); }).not.toThrow();
  });
});

describe('fair and forgiving', () => {
  const run = (sim: ReturnType<typeof createSim>, seconds: number, inputs: (s: GameState) => Inputs): GameEvent[] => {
    const events: GameEvent[] = [];
    for (let i = 0; i < seconds / TICK; i++) events.push(...sim.step(inputs(sim.state)));
    return events;
  };
  const still = (): Inputs => [input(), input(), input()];

  it('gives both children the same number of gems and heaps on every island', () => {
    for (const seed of seeds(8)) {
      const { gems, layout } = createSim(seed, ALL).state;
      for (let leg = 0; leg < 6; leg++) {
        const of = (kid: KidIndex) => gems.filter((g) => g.leg === leg && g.kid === kid).length;
        expect(of(0)).toBe(3);
        expect(of(1)).toBe(3);
        expect(layout.islands[leg].heaps.length).toBe(2);
      }
    }
  });
  it('answers every press at once', () => {
    for (const kid of [0, 1] as const) {
      const sim = createSim(1, ALL);
      run(sim, 0.5, still);
      for (let n = 0; n < 12; n++) {
        const pressed = still();
        pressed[kid + 1] = input({ a: true, aPressed: true });
        expect(sim.step(pressed).some((e) => 'kid' in e && e.kid === kid || 'by' in e && e.by === kid)).toBe(true);
        run(sim, 0.15, still);
      }
    }
  });
  it('the rim holds a child for a moment, then a cloud brings them back', () => {
    const sim = createSim(1, ALL), k = sim.state.kids[0];
    const events = run(sim, 9, () => [input(), input({ y: -1 }), input()]);
    const kinds = events.filter((e) => 'seat' in e && e.seat === 1).map((e) => e.type);
    expect(kinds.slice(0, 3)).toEqual(['fall', 'boing', 'back']);
    run(sim, 3, still);
    expect(k.mode).toBe('walk');
    expect(k.y).toBeCloseTo(0, 1);
  });
  it('the cart that runs past the end comes back and loses nothing', () => {
    const sim = createSim(1, ALL);
    const events = run(sim, 7, () => [input({ x: 1 }), input(), input()]);
    expect(events.filter((e) => e.type === 'fall' && e.seat === 0).length).toBeGreaterThan(0);
    const before = sim.state.treasure;
    run(sim, 4, still);
    expect(sim.state.treasure).toBeGreaterThanOrEqual(before);
    expect(sim.state.cart.mode).toBe('walk');
  });
  it('a full miner feeds the friend', () => {
    const sim = createSim(1, ALL), [a, b] = sim.state.kids, heap = sim.state.layout.islands[0].heaps[0];
    a.x = heap.x + 0.5; a.z = heap.z + 1.8;
    a.stack = Array(STACK_MAX).fill('red');
    let n = 0;
    const events = run(sim, 4, () => [input(), input({ a: n % 20 < 3, aPressed: n++ % 20 === 0 }), input()]);
    expect(events.some((e) => e.type === 'pass' && e.from === 0 && e.to === 1)).toBe(true);
    expect(b.stack.length).toBeGreaterThan(3);
  });
  it('ramming a heap shakes blocks to both children', () => {
    const sim = createSim(1, ALL), c = sim.state.cart, heap = sim.state.layout.islands[0].heaps[1];
    c.x = heap.x; c.z = heap.z - 3.6; c.vz = 4;
    run(sim, 3, () => [input({ y: 1 }), input(), input()]);
    expect(sim.state.kids.map((k) => k.stack.length)).toEqual([1, 1]);
  });
  it('lets a late child join', () => {
    const crew: Present = [true, true, false], sim = createSim(2, crew);
    run(sim, 5, (s) => bot(s, crew));
    sim.seat(ALL);
    run(sim, 3, (s) => bot(s, ALL));
    expect(sim.state.kids[1]).toMatchObject({ present: true, mode: 'walk' });
  });
  it('lets anybody leave and come back at any moment', () => {
    for (const m of MOMENTS) for (const gone of [0, 1, 2]) {
      const sim = startAt(3, ALL, m), crew: Present = [gone !== 0, gone !== 1, gone !== 2], check = healthy();
      for (const now of [crew, ALL, [false, false, false] as Present, ALL]) {
        sim.seat(now);
        for (let i = 0; i < 240 && !sim.state.done; i++) { sim.step(bot(sim.state, now)); check(sim.state); }
      }
      expect(sim.state.kids.every((k) => k.present), `${m} ${gone}`).toBe(true);
      expect(sim.state.kids.map((k) => k.mode), `${m} ${gone}`).not.toContain('fall');
    }
  }, 30000);
  it('reaches every demo moment', () => {
    for (const m of MOMENTS) expect(startAt(1, ALL, m).state.done, m).toBe(false);
  });
  it('the party waits for Start, or ends by itself', () => {
    const sim = startAt(1, ALL, 'party');
    run(sim, 6, () => [input({ aPressed: true }), input({ aPressed: true }), input()]);
    expect(sim.state.done).toBe(false);
    sim.step([input(), input({ startPressed: true }), input()]);
    expect(sim.state.done).toBe(true);
  });
});
