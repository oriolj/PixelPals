import {
  CRANE, DANCE_SECONDS, PIECES, ROAD_END, SLOTS, STAND_SECONDS, STYLES, TASKS, TASK_COUNT, TICK, stationS,
  type Builder, type CreateSim, type GameState, type Inputs, type Leg, type Present, type Seat, type SeatInput,
  type Sim, type StartAt, type Style, type Task,
} from '../contract.ts';
import { createRng, shuffled } from '@shared/rng.ts';
import { stepBalance } from './balance.ts';
import { stepBuild } from './build.ts';
import { stepHands } from './hands.ts';
import { startTask, stepJob, turnGiant } from './jobs.ts';
import { moveGiant, stepLegs } from './legs.ts';
import { stepNight } from './night.ts';
import { buildRoad } from './road.ts';
import { clamp } from './util.ts';
import { enter, isWalking, newWorld, walkLimit, type World } from './world.ts';

export const createSim: CreateSim = (seed, present) => {
  const w = createWorld(seed, present);
  enter(w, 'build');
  return simOf(w);
};

/** A demo screen: the giant is built from mixed blocks, and what was passed is open and lit. */
export const startAt: StartAt = (seed, present, screen) => {
  if (screen === 'build') return createSim(seed, present);
  const w = createWorld(seed, present), s = w.state;
  for (const b of s.builders) b.placed = SLOTS.map((): Style => STYLES[Math.floor(w.rng() * STYLES.length)]);
  s.crane.piece = PIECES.length;
  const task = (TASKS as readonly string[]).includes(screen) ? (screen as Task) : s.tasks[0];
  if (screen === 'dance' || screen === 'sleep') { s.leg = TASK_COUNT; s.giant.s = ROAD_END; }
  else if (screen !== 'stand' && screen !== 'walk') {
    s.tasks = [task, ...s.tasks.filter((t) => t !== task)].slice(0, TASK_COUNT);
    s.giant.s = stationS(0);
  }
  for (const p of s.pads) if (p.s < s.giant.s) p.open = 0;
  for (const l of s.lamps) if (l.s < s.giant.s) l.lit = 0;
  if (screen === 'stand' || screen === 'walk' || screen === 'dance' || screen === 'sleep') enter(w, screen);
  else startTask(w);
  return simOf(w);
};

function createWorld(seed: number, present: Present): World {
  const rng = createRng(seed);
  const builder = (x: number): Builder => ({ x, crate: (x + 1) * 2, placed: [], toss: 0 });
  const leg = (): Leg => ({ swing: 0, nx: 0, ny: 0, stomps: 0, since: 9, auto: false });
  const state: GameState = {
    seed, time: 0, phase: 'build', phaseTime: 0, present: [...present],
    tasks: shuffled(TASKS, rng).slice(0, TASK_COUNT), leg: 0,
    builders: [builder(-0.5), builder(0.5)],
    crane: { x: CRANE.startX, y: CRANE.startY, swing: 0, piece: 0, fitted: 9, bounce: -1 },
    giant: { s: 0, x: 0, yaw: 0, speed: 0, lean: 0, hop: 0, sit: 0, legs: [leg(), leg()], aim: { x: 0, y: 0 }, grip: 0, groove: 0 },
    ...buildRoad(rng),
    job: { step: 0, t: 0, legs: [0, 0], hand: 0, target: null, handAt: 9, startS: 0, caught: false },
    stars: [0, 0], done: false,
  };
  return newWorld(state, rng);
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
const tidy = (i: SeatInput | null | undefined): SeatInput | null =>
  (i ? { x: axis(i.x), y: axis(i.y), a: !!i.a, aPressed: !!i.aPressed, startPressed: !!i.startPressed } : null);

function advance(w: World, inputs: Inputs): void {
  const s = w.state;
  s.time += TICK;
  s.phaseTime += TICK;
  for (const seat of [0, 1, 2] as Seat[]) s.present[seat] = inputs[seat] !== null;
  if (s.phase === 'build') {
    if (stepBuild(w, inputs, TICK)) standUp(w);
    return;
  }
  if (s.phase === 'sleep') {
    turnGiant(w, TICK);
    return stepNight(w, inputs, TICK);
  }
  stepLegs(w, inputs, TICK);
  stepBalance(w, inputs[0], TICK);
  moveGiant(w, inputs, TICK);
  stepHands(w, inputs[0], TICK);
  turnGiant(w, TICK);
  if (s.phase === 'stand' && s.phaseTime >= STAND_SECONDS) {
    w.upSince = s.time;
    enter(w, 'walk');
  } else if (s.phase === 'walk' && isWalking(s) && s.giant.sit <= 0 && s.giant.s >= walkLimit(s)) {
    if (s.leg < TASK_COUNT) startTask(w);
    else enter(w, 'dance');
  } else if (s.phase === 'task') stepJob(w, TICK);
  else if (s.phase === 'dance' && s.phaseTime >= DANCE_SECONDS) enter(w, 'sleep');
}

/** Building habits do not carry over: everybody gets a fresh chance to walk by themselves. */
function standUp(w: World): void {
  for (const m of w.kids) { m.idle = 0; m.asleep = false; }
  Object.assign(w.hands, { quiet: 0, idle: 0, asleep: false });
  enter(w, 'stand');
}
