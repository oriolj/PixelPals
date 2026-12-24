import {
  ARRIVE, ROUNDS, ROUND_LENGTH, TICK,
  type CreateSim, type Inputs, type Phase, type Present, type SeatInput, type Sim, type Thing,
} from '../contract.ts';
import { collectWithBall } from './bag.ts';
import { stepBall } from './ball.ts';
import { botInputs } from './bot.ts';
import { fillBags, stepDecorate } from './decorate.ts';
import { buildHill } from './hill.ts';
import { stepGates } from './obstacles.ts';
import { steerBall } from './pilot.ts';
import { stepSleds } from './sleds.ts';
import { COAST, PARTY_MIN, PILE } from './tuning.ts';
import { approach, clamp, ease } from './util.ts';
import { NEUTRAL, newBall, noKids, newMemory, newSled, type World } from './world.ts';

export const createSim: CreateSim = (seed, present) => {
  const w = createWorld(seed, present);
  startRound(w, 0);
  return simOf(w);
};

/**
 * A run that has just reached `phase` (of `round`, for roll and arrive), played by
 * the bot so that sizes, bags and decorations are real ones. The first step
 * announces the phase, exactly as in a normal run.
 */
export function startAt(seed: number, present: Present, phase: Phase, round: number): Sim {
  const w = createWorld(seed, present);
  startRound(w, 0);
  const sim = simOf(w);
  const wanted = phase === 'roll' || phase === 'arrive' ? clamp(Math.trunc(round) || 0, 0, ROUNDS - 1) : ROUNDS - 1;
  const limit = Math.round((20 * 60) / TICK);
  for (let i = 0; i < limit && !(w.state.phase === phase && w.state.round === wanted); i++) {
    sim.step(botInputs(w.state, present));
  }
  w.events = [{ type: 'phase', phase: w.state.phase, round: w.state.round }];
  return sim;
}

function createWorld(seed: number, present: Present): World {
  return {
    state: {
      seed, time: 0, phase: 'roll', phaseTime: 0, round: 0, things: [],
      ball: newBall(), sleds: [newSled(present[1], 0), newSled(present[2], 1)],
      snowman: { radii: [], turn: 0, stuck: [], cursor: [{ x: -0.4, v: 0.6 }, { x: 0.4, v: 0.6 }] },
      stars: 0, heaps: 0, done: false,
    },
    events: [], waiting: [], welcomed: [false, false],
    stickQueue: [{ wait: 0, asked: false }, { wait: 0, asked: false }], sleds: [newMemory(), newMemory()], contact: new Map(),
    lean: 0, gateWait: 0, edgeBump: -9, twinDone: false, turnSpeed: 0, emptyFor: 0, idleFor: 0, stacked: false,
  };
}

/** `w.events` collects between steps too, so the very first step can announce the phase. */
function simOf(w: World): Sim {
  return {
    state: w.state,
    step(raw) {
      if (!w.state.done) advance(w, raw.map(tidy) as Inputs);
      const events = w.events;
      w.events = [];
      return events;
    },
  };
}

const axis = (n: number) => (Number.isFinite(n) ? clamp(n, -1, 1) : 0);
const tidy = (i: SeatInput | null): SeatInput | null => i && { ...i, x: axis(i.x), y: axis(i.y) };

function advance(w: World, inputs: Inputs): void {
  const { state } = w;
  state.time += TICK;
  state.phaseTime += TICK;
  switch (state.phase) {
    case 'roll': return roll(w, inputs);
    case 'arrive': return arrive(w);
    case 'decorate':
      if (stepDecorate(w, inputs, TICK)) {
        enter(w, 'party');
        w.events.push({ type: 'alive' });
      }
      return;
    case 'party':
      if (state.phaseTime >= PARTY_MIN && inputs.some((i) => i?.aPressed)) state.done = true;
  }
}

function enter(w: World, phase: Phase): void {
  w.state.phase = phase;
  w.state.phaseTime = 0;
  w.events.push({ type: 'phase', phase, round: w.state.round });
}

function startRound(w: World, round: number): void {
  const { state } = w;
  state.round = round;
  state.things = buildHill(state.seed, round);
  w.waiting = [];
  if (!noKids(state)) {
    // An absent kid's things would only tease the one who is playing.
    const waits = (t: Thing) => t.type === 'item' && !state.sleds[t.kid].present;
    w.waiting = state.things.filter(waits);
    state.things = state.things.filter((t) => !waits(t));
  }
  state.ball = newBall();
  state.sleds = [0, 1].map((kid) => ({ ...newSled(state.sleds[kid].present, kid), bag: state.sleds[kid].bag })) as typeof state.sleds;
  w.sleds = [newMemory(), newMemory()];
  w.contact.clear();
  w.lean = w.gateWait = 0;
  w.stacked = false;
  enter(w, 'roll');
}

function roll(w: World, inputs: Inputs): void {
  const { state } = w;
  welcomeLatecomers(w);
  stepBall(w, inputs[0] ?? { ...NEUTRAL, x: steerBall(state) }, TICK);
  stepSleds(w, [inputs[1] ?? NEUTRAL, inputs[2] ?? NEUTRAL], TICK);
  stepGates(w, TICK);
  if (noKids(state)) collectWithBall(w);
  if (state.ball.s >= ROUND_LENGTH) enter(w, 'arrive');
}

/** A kid who joins mid-round finds their things on the rest of the hill. */
function welcomeLatecomers(w: World): void {
  const { state } = w;
  const joins = (t: Thing) => t.type === 'item' && state.sleds[t.kid].present;
  if (!w.waiting.some(joins)) return;
  const fresh = w.waiting.filter((t) => joins(t) && t.s > state.ball.s + 30);
  w.waiting = w.waiting.filter((t) => !joins(t));
  state.things = [...state.things, ...fresh].sort((a, b) => a.s - b.s);
}

/** The ball rolls to the middle by itself and hops onto the pile. */
function arrive(w: World): void {
  const { state } = w;
  const { ball, phaseTime } = state;
  const stop = ROUND_LENGTH + COAST;
  ball.vs = approach(ball.vs, clamp((stop - ball.s) * 1.6, 0, 12), 20 * TICK);
  ball.vx = 0;
  ball.x -= ball.x * ease(2, TICK);
  ball.s += ball.vs * TICK;
  ball.roll += ball.vs * TICK;
  ball.heave = Math.max(0, ball.heave - TICK * 2);
  ball.bump = Math.max(0, ball.bump - TICK * 2);
  stepSleds(w, [NEUTRAL, NEUTRAL], TICK);
  if (!w.stacked && phaseTime >= ARRIVE.stackAt) {
    w.stacked = true;
    state.snowman.radii.push(pileRadius(ball.r, state.snowman.radii.at(-1)));
    w.events.push({ type: 'stack', index: state.round });
  }
  if (phaseTime < ARRIVE.end) return;
  if (state.round + 1 < ROUNDS) startRound(w, state.round + 1);
  else startDecorating(w);
}

function pileRadius(r: number, below: number | undefined): number {
  return below === undefined ? Math.max(r, PILE.baseMin) : clamp(r, below * PILE.min, below * PILE.max);
}

function startDecorating(w: World): void {
  for (const sled of w.state.sleds) {
    sled.h = sled.vh = sled.vx = sled.spin = 0;
    sled.airborne = false;
  }
  fillBags(w);
  enter(w, 'decorate');
}
