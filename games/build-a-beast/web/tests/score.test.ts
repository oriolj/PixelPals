import { describe, expect, it, vi } from 'vitest';
import type { GameEvent, Inputs } from '../src/contract.ts';
import { MODELS } from '../src/models/index.ts';
import { CALM, PIECES, Score } from '../src/score.ts';
import { createSim } from '../src/sim/index.ts';
import { BUILD, RIDE } from '../src/sim/tuning.ts';
import { A, ALL, bot, idle, input, masher, play, type Player } from './play.ts';

vi.setConfig({ testTimeout: 60_000 }); // whole runs on a busy machine

const at = { x: 0, y: 0, z: 0 };
const burst: GameEvent = { type: 'burst', kid: 0, ...at, block: 'red', count: 5, front: true, own: true, bonus: false };
const target: GameEvent = { type: 'target', kid: 0, s: 0, x: 0, h: 0, look: 0 };
const star: GameEvent = { type: 'star', s: 0, x: 0, h: 0 };
const land: GameEvent = { type: 'craneLand', own: true, perfect: true, ...at };
const rest: Inputs = [input(), input(), input()], press: Inputs = [input(), A, input()];
const setup = () => {
  const { state } = createSim(1, ALL), score = new Score();
  /** Points of one tick, `after` seconds later. */
  const tick = (events: GameEvent[], inputs = rest, after = 1) => {
    const was = score.points;
    state.time += after;
    score.tick(state, inputs, events);
    return score.points - was;
  };
  return { state, tick };
};

describe('points', () => {
  it('come from what people did, not from what the game does alone', () => {
    const { state, tick } = setup();
    expect(tick([burst, star, target])).toBe(3);
    expect(tick([{ ...burst, own: false }, { ...burst, bonus: true }, { ...land, own: false }])).toBe(0);
    expect(tick([{ type: 'deco', seat: 1, kind: 'hat', ...at, block: 'red' }, { type: 'duet', figure: 0 }])).toBe(0);
    state.grownup = state.kids[0].present = false;
    expect(tick([star, target])).toBe(0);
  });
  it('the big pieces are worth the same in every figure, half when loose', () => {
    const { state, tick } = setup();
    for (const model of Object.values(MODELS)) {
      state.figures[0].model = model.id;
      const all = model.parts.filter((p) => p.special).map(() => land);
      expect(tick(all)).toBe(PIECES);
      expect(tick(all.map((e) => ({ ...e, perfect: false })))).toBe(PIECES / 2);
    }
  });
  it('hammering A brings nothing, a calm press does', () => {
    const { tick } = setup();
    expect(tick([target], press)).toBe(1);
    expect(tick([target], press, CALM / 2)).toBe(0);
    expect(tick([target], press)).toBe(1);
    tick([], press, 1); tick([{ type: 'grab', kid: 0 }], press, 0.1);
    expect(tick([burst])).toBe(0); // a cube picked up by hammering
    tick([{ type: 'grab', kid: 0 }], press);
    expect(tick([burst])).toBe(1);
  });
});

describe('a whole run', () => {
  const mix = (adult: Player, kids: Player): Player => (s, p) => [adult(s, p)[0], ...kids(s, p).slice(1)] as Inputs;
  // every cube, every target, every row of stars, every big piece
  const most = BUILD.cubesPerKid.reduce((a, b) => a + b) * 2 + 3 * (RIDE.targets * 2 + 45 + PIECES);
  it('playing beats hammering and doing nothing, and everybody matters', () => {
    for (const seed of [1, 98, 195]) {
      const of = (player: Player) => play(seed, player).points;
      const good = of(bot);
      expect(good).toBeLessThanOrEqual(most);
      expect(good).toBeGreaterThan(most * 0.95);
      for (const weak of [idle, masher(seed)]) expect(of(weak)).toBeLessThan(good * 0.25);
      for (const half of [mix(idle, bot), mix(bot, idle), mix(bot, masher(seed))]) {
        expect(of(half)).toBeGreaterThan(good * 0.4);
        expect(of(half)).toBeLessThan(good * 0.75);
      }
    }
  });
});

describe('a big piece is the grown-up\'s own', () => {
  const landed = (player: Player) => {
    const sim = createSim(1, ALL);
    for (let i = 0; i < 90 * 60; i++) {
      const e = sim.step(player(sim.state, ALL)).find((x) => x.type === 'craneLand');
      if (e) return e;
    }
    throw new Error('nothing landed');
  };
  it('when they turn and drop it, not when the crane or the table helps', () => {
    expect(landed(bot)).toMatchObject({ own: true, perfect: true });
    expect(landed(idle)).toMatchObject({ own: false });
    // lets the table turn by itself, then presses at the right moment
    expect(landed((s, p) => (s.crane.phase === 'hang' && s.crane.time > 8 && s.crane.fit > 0.95 ? [A, input(), input()] : idle(s, p)))).toMatchObject({ own: false });
  });
});
