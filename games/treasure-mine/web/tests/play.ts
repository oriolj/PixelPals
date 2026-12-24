import { TICK, type GameEvent, type GameState, type Inputs, type Present, type SeatInput, type Sim } from '../src/contract.ts';
import { botInputs } from '../src/sim/bot.ts';
import { createSim } from '../src/sim/index.ts';
import { createRng } from '@shared/rng.ts';

export type Player = (state: GameState, present: Present) => Inputs;
export const ALL: Present = [true, true, true];
export const CREWS: Present[] = Array.from({ length: 8 }, (_, i) => [!!(i & 1), !!(i & 2), !!(i & 4)]);
export const input = (over: Partial<SeatInput> = {}): SeatInput => ({ x: 0, y: 0, a: false, aPressed: false, startPressed: false, ...over });
export const seats = (a: SeatInput | null, b: SeatInput | null, c: SeatInput | null): Inputs => [a, b, c];

export const bot: Player = botInputs;
export const idle: Player = (_, present) => present.map((p) => (p ? input() : null)) as Inputs;
/** Holds a random direction for a while and hammers A. */
export function masher(seed: number): Player {
  const rng = createRng(seed);
  const held = [0, 1, 2].map(() => ({ x: 0, y: 0, left: 0, down: false }));
  return (_, present) => held.map((h, seat) => {
    if (--h.left <= 0) { h.x = Math.round(rng() * 2 - 1); h.y = Math.round(rng() * 2 - 1); h.left = 5 + rng() * 70; }
    const was = h.down;
    if (rng() < 0.2) h.down = !h.down;
    return present[seat] ? input({ x: h.x, y: h.y, a: h.down, aPressed: h.down && !was }) : null;
  }) as Inputs;
}

export interface Run { sim: Sim; events: GameEvent[]; time: number; phases: string[] }
export function play(seed: number, player: Player, present: Present = ALL, check?: (s: GameState, e: GameEvent[]) => void, helper = true): Run {
  const sim = createSim(seed, present, helper), s = sim.state;
  const events: GameEvent[] = [], phases: string[] = [];
  let last = '', since = 0;
  for (let i = 0; i < (13 * 60) / TICK && !s.done; i++) {
    const now = s.phase + (s.phase === 'dig' ? s.depth : '');
    if (now !== last) { if (last) phases.push(`${last} ${(s.time - since).toFixed(0)}s`); last = now; since = s.time; }
    const e = sim.step(player(s, present));
    events.push(...e);
    check?.(s, e);
  }
  phases.push(`${last} ${(s.time - since).toFixed(0)}s`);
  return { sim, events, time: s.time, phases };
}
export const count = (events: readonly GameEvent[], type: GameEvent['type'], kid?: number): number =>
  events.filter((e) => e.type === type && (kid === undefined || ('kid' in e && e.kid === kid))).length;
