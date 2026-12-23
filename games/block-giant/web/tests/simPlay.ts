import {
  TICK,
  type GameEvent, type GameState, type Inputs, type Present, type SeatInput, type Sim,
} from '../src/contract.ts';
import { botInputs } from '../src/sim/bot.ts';
import { createSim } from '../src/sim/index.ts';
import { NEUTRAL } from '../src/sim/world.ts';
import { createRng } from '@shared/rng.ts';

export type Player = (state: GameState, present: Present) => Inputs;
export const ALL: Present = [true, true, true];
export const CREWS: Present[] = Array.from({ length: 8 }, (_, i) => [!!(i & 1), !!(i & 2), !!(i & 4)]);

export const input = (over: Partial<SeatInput> = {}): SeatInput => ({ ...NEUTRAL, ...over });
export const A = input({ a: true, aPressed: true });
/** Seats taken, nobody touches anything. */
export const idle: Player = (_, present) => present.map((p) => (p ? input() : null)) as Inputs;
export const bot: Player = botInputs;

/** Holds a random direction for a while and hammers A. */
export function masher(seed: number): Player {
  const rng = createRng(seed);
  const held = [0, 1, 2].map(() => ({ x: 0, y: 0, left: 0, down: false }));
  return (_, present) => held.map((h, seat) => {
    if (--h.left <= 0) {
      h.x = Math.round(rng() * 2 - 1);
      h.y = Math.round(rng() * 2 - 1);
      h.left = 5 + rng() * 70;
    }
    const was = h.down;
    if (rng() < 0.2) h.down = !h.down;
    return present[seat] ? input({ x: h.x, y: h.y, a: h.down, aPressed: h.down && !was }) : null;
  }) as Inputs;
}

export interface Run { sim: Sim; state: GameState; events: GameEvent[]; time: number; phases: Record<string, number>; sits: number[] }
export type Check = (s: GameState, events: GameEvent[], inputs: Inputs) => void;

/** Plays until the end (or `until`), at most 12 minutes. */
export function run(sim: Sim, player: Player, present: Present = ALL, check?: Check, until?: (s: GameState) => boolean): Run {
  const s = sim.state;
  const out: Run = { sim, state: s, events: [], time: 0, phases: {}, sits: [] };
  for (let i = 0; i < (12 * 60) / TICK && !s.done && !until?.(s); i++) {
    const phase = s.phase, inputs = player(s, present);
    const events = sim.step(inputs);
    out.phases[phase] = (out.phases[phase] ?? 0) + TICK;
    if (events.some((e) => e.type === 'sit')) out.sits.push(s.time);
    out.events.push(...events);
    check?.(s, events, inputs);
  }
  out.time = s.time;
  return out;
}
export const play = (seed: number, player: Player, present: Present = ALL, check?: Check): Run =>
  run(createSim(seed, present), player, present, check);
