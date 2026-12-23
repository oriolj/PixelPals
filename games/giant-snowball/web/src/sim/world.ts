import { BALL_R_START, type Ball, type GameEvent, type GameState, type SeatInput, type Sled, type Thing } from '../contract.ts';
import { SLED } from './tuning.ts';

/** What the simulation remembers besides GameState. The view never needs it. */
export interface SledMemory {
  buffer: number; coyote: number; idle: number;
  spinTarget: number;
  ramp: number;             // id of the ramp under the sled, -1 none
  offRamp: boolean;         // this flight began on a ramp
  shift: number;            // the kid's ahead (+) / behind (-) wish, metres
  lastBump: number;
}
export interface World {
  state: GameState;
  events: GameEvent[];      // this tick's
  /** Things of kids who are not playing. They appear if the kid joins mid-run. */
  waiting: Thing[];
  stickQueue: [{ wait: number; asked: boolean }, { wait: number; asked: boolean }];
  welcomed: [boolean, boolean]; // got their guaranteed things for decorating
  sleds: [SledMemory, SledMemory];
  contact: Map<number, number>; // obstacle id -> time the ball first touched it
  lean: number;             // seconds leaning on the current wall
  gateWait: number;
  edgeBump: number;         // time of the last edge bump
  twinDone: boolean;        // this shared flight already counted
  turnSpeed: number;
  emptyFor: number;
  idleFor: number;
  stacked: boolean;
}

export const NEUTRAL: SeatInput = { x: 0, y: 0, a: false, aPressed: false, startPressed: false };

export const newBall = (): Ball => ({
  s: 0, x: 0, vs: 0, vx: 0, r: BALL_R_START, roll: 0, heave: 0, heaveCooldown: 0, bump: 0, turbo: 0,
});
export const newSled = (present: boolean, kid: number): Sled => ({
  present, s: SLED.beside, x: kid === 0 ? -4 : 4, h: 0, vx: 0, vh: 0, airborne: false, spin: 0, turbo: 0, wobble: 0, bag: [],
});
export const newMemory = (): SledMemory => ({
  buffer: 0, coyote: 0, idle: 0, spinTarget: 0, ramp: -1, offRamp: false, shift: 0, lastBump: -9,
});

/** Presence lives on the sleds: a friend may join in the middle of a run. */
export const noKids = (state: GameState) => !state.sleds[0].present && !state.sleds[1].present;

/** Things with from <= s <= to. `things` is sorted by s. */
export function* thingsBetween(things: Thing[], from: number, to: number): Generator<Thing> {
  let lo = 0, hi = things.length;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if (things[mid].s < from) lo = mid + 1; else hi = mid;
  }
  for (; lo < things.length && things[lo].s <= to; lo++) yield things[lo];
}
