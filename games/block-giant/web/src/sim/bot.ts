import {
  FLIGHT, SLEEP, SLOTS, STAND_SECONDS, STYLES, TICK, WALK_BPM,
  type BotInputs, type GameState, type KidIndex, type SeatInput,
} from '../contract.ts';
import { craneStick, lampInReach, missBy } from './pilot.ts';
import { clamp } from './util.ts';
import { NEUTRAL, isWalking, stepOf } from './world.ts';

const press = (x: number, y: number, a: boolean): SeatInput => ({ ...NEUTRAL, x, y, a, aPressed: a });
/** True for one tick every `period` seconds. */
const beat = (state: GameState, period: number, offset = 0) =>
  (Math.round(state.phaseTime / TICK) + Math.round(offset / TICK)) % Math.round(period / TICK) === 0;

/** Stateless: everything comes from the state, so demos and captures repeat exactly. */
export const botInputs: BotInputs = (state, present) => [
  present[0] ? grownup(state) : null,
  present[1] ? kid(state, 0) : null,
  present[2] ? kid(state, 1) : null,
];

const LEAVE = SLEEP.end - 5; // long enough to see the stars

function grownup(state: GameState): SeatInput {
  const { phase, crane, giant, job } = state;
  if (phase === 'build') {
    const { x, y } = craneStick(crane);
    const took = Math.min(state.phaseTime, crane.fitted);
    return press(x, y, crane.piece < 4 && took > 11.5 && missBy(crane) < 0.7 && beat(state, 0.5));
  }
  if (phase === 'sleep') return press(0, 0, state.phaseTime < 8 ? beat(state, 3, 1) : state.phaseTime > LEAVE && beat(state, 1));
  if (isWalking(state)) {
    const lamp = lampInReach(state);
    // A lamp is worth a wobble, but not a bump.
    if (lamp && Math.abs(giant.lean) < 0.6) {
      const near = Math.hypot(giant.aim.x - lamp.ax, giant.aim.y - lamp.ay) < 0.2;
      return press(lamp.ax, -lamp.ay, near && beat(state, 0.4));
    }
    return press(clamp(-giant.lean * 1.8, -1, 1), 0, false);
  }
  const { target } = job;
  if (!target) return phase === 'dance' ? press(Math.sin(state.phaseTime * 3), Math.cos(state.phaseTime * 1.5), false) : NEUTRAL;
  const dx = target.x - giant.aim.x, dy = target.y - giant.aim.y;
  const near = Math.hypot(dx, dy) < 0.2;
  // Now and then the ball is too quick.
  const asleep = target.kind === 'catch' && (state.seed + job.step + state.leg) % 7 === 0;
  const now = target.kind === 'catch' ? !asleep && job.t > FLIGHT - 0.15 : Math.min(job.t, job.handAt) > 2.5;
  return press(clamp(dx * 3, -1, 1), clamp(-dy * 3, -1, 1), near && now && beat(state, 0.3));
}

function kid(state: GameState, index: KidIndex): SeatInput {
  const { phase, phaseTime } = state;
  if (phase === 'build') return building(state, index);
  if (phase === 'stand') return press(0, 0, phaseTime > STAND_SECONDS - 2 && beat(state, 2, index));
  if (phase === 'sleep') return press(0, 0, phaseTime < 8 ? beat(state, 1.7, index * 0.8) : phaseTime > LEAVE && beat(state, 1));
  const step = stepOf(state);
  const sway = isWalking(state) ? 0.5 * Math.sin(state.time * 0.6 + index * 1.5) : 0;
  const x = Math.abs(sway) < 0.2 ? 0 : sway;
  // While there is only something to look at, a wiggle now and then.
  if (step && (step.secs || !step.legs) && !step.walk) return press(0, 0, beat(state, 3, index * 1.5));
  if (step?.legs && !step.legs[index]) return NEUTRAL;
  const period = 120 / (phase === 'dance' ? 120 : WALK_BPM);
  return press(x, 0, beat(state, period, (index * period) / 2));
}

function building(state: GameState, index: KidIndex): SeatInput {
  const b = state.builders[index];
  if (b.placed.length >= SLOTS.length) return press(0, 0, beat(state, 4, index * 2));
  const crate = (b.placed.length * (index ? 3 : 2) + state.seed + index) % STYLES.length;
  const dx = crate / 2 - 1 - b.x;
  return press(Math.abs(dx) < 0.1 ? 0 : clamp(dx * 4, -1, 1), 0, Math.abs(dx) < 0.15 && beat(state, 2.6, index * 1.3));
}
