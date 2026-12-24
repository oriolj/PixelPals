import { createRng } from '@shared/rng.ts';
import { TICK, type GameEvent, type GameState, type Inputs, type Present, type SeatInput, type Sim } from '../src/contract.ts';
import { botInputs } from '../src/sim/bot.ts';
import { createSim } from '../src/sim/index.ts';
import { NEUTRAL } from '../src/sim/world.ts';

export type Player = (state: GameState, present: Present) => Inputs;
export const ALL: Present = [true, true, true];
export const CREWS: Present[] = Array.from({ length: 8 }, (_, i) => [!!(i & 1), !!(i & 2), !!(i & 4)]);
export const input = (over: Partial<SeatInput> = {}): SeatInput => ({ ...NEUTRAL, ...over });
export const idle: Player = (_, present) => present.map((p) => (p ? input() : null)) as Inputs;
export const bot: Player = botInputs;
/** The children only ever press A, as a keyboard's third block does. */
export const onlyA: Player = (s, present) => {
  const n = Math.round(s.time * 60) % 24;
  return present.map((p, i) => (p ? (i === 0 ? botInputs(s, present)[0] : input({ a: n < 4, aPressed: n === 0 })) : null)) as Inputs;
};
/** Holds a random direction for a while and hammers A. */
export function masher(seed: number): Player {
  const rng = createRng(seed), held = [0, 1, 2].map(() => ({ x: 0, y: 0, left: 0, down: false }));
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
export interface Run { sim: Sim; events: GameEvent[]; time: number; legs: number[]; built: number[] }
export function play(seed: number, player: Player, present: Present = ALL, check?: (s: GameState, e: GameEvent[]) => void, helper = true): Run {
  const sim = createSim(seed, present, helper), s = sim.state, run: Run = { sim, events: [], time: 0, legs: [], built: [] };
  for (let i = 0; i < (14 * 60) / TICK && !s.done; i++) {
    const events = sim.step(player(s, present));
    for (const e of events) {
      run.events.push(e);
      if (e.type === 'arrive') run.legs.push(s.time);
      if (e.type === 'bridge') run.built.push(s.time);
    }
    check?.(s, events);
  }
  run.time = s.time;
  return run;
}
export const count = (events: GameEvent[], type: GameEvent['type']): number => events.filter((e) => e.type === type).length;
