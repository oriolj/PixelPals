import { TICK, type GameEvent, type GameState, type Inputs, type Present, type SeatInput, type Sim } from '../src/contract.ts';
import { botInputs } from '../src/sim/bot.ts';
import { createSim } from '../src/sim/index.ts';
import { Score } from '../src/score.ts';
import { NEUTRAL } from '../src/sim/world.ts';
import { createRng } from '@shared/rng.ts';

export type Player = (state: GameState, present: Present) => Inputs;
export const ALL: Present = [true, true, true];
export const CREWS: Present[] = Array.from({ length: 8 }, (_, i) => [!!(i & 1), !!(i & 2), !!(i & 4)]);
export const input = (over: Partial<SeatInput> = {}): SeatInput => ({ ...NEUTRAL, ...over });
export const A = input({ a: true, aPressed: true });

export const idle: Player = (_, present) => present.map((p) => (p ? input() : null)) as Inputs;
export const bot: Player = botInputs;
/** Random directions held for a while, hammering A. */
export function masher(seed: number): Player {
  const rng = createRng(seed);
  const held = [0, 1, 2].map(() => ({ x: 0, y: 0, left: 0, down: false }));
  return (_, present) => held.map((h, seat) => {
    if (--h.left <= 0) Object.assign(h, { x: Math.round(rng() * 2 - 1), y: Math.round(rng() * 2 - 1), left: 5 + rng() * 70 });
    const was = h.down;
    if (rng() < 0.2) h.down = !h.down;
    return present[seat] ? input({ x: h.x, y: h.y, a: h.down, aPressed: h.down && !was }) : null;
  }) as Inputs;
}
/** One button and no stick: the third keyboard block. */
export const buttonOnly: Player = (s, present) =>
  present.map((p, seat) => (p ? (Math.round(s.time * 60) % 40 === seat * 9 ? A : input()) : null)) as Inputs;

export interface Run { sim: Sim; events: GameEvent[]; minutes: number; points: number }
export function play(seed: number, player: Player, present: Present = ALL, check?: (s: GameState, e: GameEvent[]) => void): Run {
  const sim = createSim(seed, present), events: GameEvent[] = [], score = new Score();
  for (let i = 0; i < (12 * 60) / TICK && !sim.state.done; i++) {
    const inputs = player(sim.state, present), now = sim.step(inputs);
    score.tick(sim.state, inputs, now);
    events.push(...now);
    check?.(sim.state, now);
  }
  return { sim, events, minutes: sim.state.time / 60, points: score.points };
}
