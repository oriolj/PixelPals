import { ROUNDS, TICK, type GameEvent, type GameState, type Inputs, type Present, type SeatInput, type Sim } from '../src/contract.ts';
import { botInputs } from '../src/sim/bot.ts';
import { createSim } from '../src/sim/index.ts';
import { NEUTRAL } from '../src/sim/world.ts';
import { createRng } from '@shared/rng.ts';

export type Player = (state: GameState, present: Present) => Inputs;
export const ALL: Present = [true, true, true];
export const CREWS: Present[] = Array.from({ length: 8 }, (_, i) => [!!(i & 1), !!(i & 2), !!(i & 4)]);

export const input = (over: Partial<SeatInput> = {}): SeatInput => ({ ...NEUTRAL, ...over });
const still = (press: boolean) => input({ a: press, aPressed: press });
/** Sits still, and presses only to leave the party. */
export const idle: Player = (state, present) =>
  present.map((p) => (p ? still(state.phase === 'party') : null)) as Inputs;
export const bot: Player = botInputs;

/** Holds a random direction for a while and hammers A. */
export function masher(seed: number): Player {
  const rng = createRng(seed);
  const held = [0, 1, 2].map(() => ({ x: 0, y: 0, left: 0, down: false }));
  return (_, present) => held.map((h, seat) => {
    if (--h.left <= 0) {
      h.x = Math.round(rng() * 2 - 1);
      h.y = rng() < 0.3 ? Math.round(rng() * 2 - 1) : 0;
      h.left = 5 + rng() * 70;
    }
    const was = h.down;
    if (rng() < 0.2) h.down = !h.down;
    return present[seat] ? input({ x: h.x, y: h.y, a: h.down, aPressed: h.down && !was }) : null;
  }) as Inputs;
}

export interface Run {
  sim: Sim; events: GameEvent[]; time: number; roundTimes: number[]; radii: number[];
  items: [number, number]; offered: [number, number]; bags: [number, number]; decorateTime: number;
  snow: number; snowOffered: number;
}

export function play(seed: number, player: Player, present: Present = ALL, check?: (s: GameState, e: GameEvent[]) => void): Run {
  const sim = createSim(seed, present), s = sim.state;
  const run: Run = {
    sim, events: [], time: 0, roundTimes: [], radii: [], items: [0, 0], offered: [0, 0], bags: [0, 0], decorateTime: 0, snow: 0, snowOffered: 0,
  };
  const limit = (12 * 60) / TICK;
  for (let i = 0; i < limit && !s.done; i++) {
    const phase = s.phase, phaseTime = s.phaseTime;
    const events = sim.step(player(s, present));
    run.events.push(...events);
    if (phase === 'roll' && s.phase === 'arrive') {
      run.roundTimes.push(phaseTime);
      run.radii.push(s.ball.r);
      for (const t of s.things) {
        if (t.type === 'item') { run.offered[t.kid]++; if (t.taken) run.items[t.kid]++; }
        if (t.type === 'snow') { run.snowOffered++; if (t.taken) run.snow++; }
      }
    }
    if (phase === 'arrive' && s.phase === 'decorate') run.bags = [s.sleds[0].bag.length, s.sleds[1].bag.length];
    if (phase === 'decorate' && s.phase === 'party') run.decorateTime = phaseTime;
    check?.(s, events);
  }
  run.time = s.time;
  return run;
}
export const rounds = Array.from({ length: ROUNDS }, (_, i) => i);
