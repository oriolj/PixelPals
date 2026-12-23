import { describe, expect, it } from 'vitest';
import type { Inputs } from '../src/contract.ts';
import { createSim } from '../src/sim/index.ts';
import { ALL, bot, input, masher, play, type Player } from './simPlay.ts';

const quick = (player: Player, pace = 1.6): Player => (s, present) => player(s, present).map((i) => i && { ...i, pace }) as Inputs;

describe('a quick character (pace)', () => {
  it('runs faster, and nonsense counts as an ordinary pace', () => {
    // the fastest single tick, to either side: walls near the start cannot hide it
    const top = (pace?: number) => Math.max(...[-1, 1].map((x) => {
      const sim = createSim(1, ALL), k = sim.state.kids[0];
      let best = 0;
      for (let i = 0; i < 40; i++) { const was = k.x; sim.step([input(), input({ x, pace }), input()]); best = Math.max(best, Math.abs(k.x - was)); }
      return best;
    }));
    expect(top(1.6)).toBeGreaterThan(top() * 1.3);
    expect(top(NaN)).toBe(top());
    expect(top(99)).toBe(top(1.6));
  });
  it('finishes the game, played well or by mashing', () => {
    for (const player of [quick(bot), quick(masher(5))]) expect(play(5, player).sim.state.done).toBe(true);
  }, 60000);
});
