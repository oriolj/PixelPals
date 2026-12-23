import {
  JOBS, STOMP_SECONDS, stationS,
  type GameEvent, type GameState, type KidIndex, type Phase, type SeatInput, type Step,
} from '../contract.ts';
import type { Rng } from '@shared/rng.ts';

export const NEUTRAL: SeatInput = { x: 0, y: 0, a: false, aPressed: false, startPressed: false };

/** What the simulation remembers about a kid beyond what the view needs. */
export interface KidMemory {
  // building
  gap: number;               // seconds since the last toss
  queued: boolean;           // one press waits for its turn
  helped: boolean;           // the last chunk went by itself although the kid was moving
  goal: number;              // the crate an automatic toss is heading for
  // the leg
  buffered: boolean;         // one press during the stomp
  rate: number;              // swing per second
  long: boolean;             // the step now in the air
  travel: number;            // what that step added
  canJump: boolean;          // lifted by a fresh press
  lifted: number;            // state.time of the last lift
  beat: number;              // seconds between this kid's last two lifts
  answerAt: number;          // state.time at which an automatic leg answers, Infinity = nothing to answer
  // both
  idle: number;              // seconds without a press while one was wanted
  asleep: boolean;           // idle for long: the game helps until the next press
  starIn: number;
}

export interface World {
  state: GameState;
  events: GameEvent[];
  rng: Rng;
  kids: [KidMemory, KidMemory];
  hook: { vx: number; vy: number; spin: number; time: number }; // time: on this piece
  built: number;             // seconds since everything was complete
  hands: { quiet: number; idle: number; asleep: boolean; targetTime: number };
  pending: number;           // distance still to walk
  jumpEnds: number;          // state.time when a jump comes down, 0 = no jump
  lastLeg: KidIndex | null;  // who lifted last
  landing: { kid: KidIndex | null; at: number; gap: number };
  leanSpeed: number;
  upSince: number;           // state.time of the last getUp
  nudge: number;
  finished: number;          // seconds since the step had everything it asked for
}

const newKid = (): KidMemory => ({
  gap: 1, queued: false, helped: false, goal: -1, buffered: false, rate: 1 / STOMP_SECONDS, long: true, travel: 0, canJump: false,
  lifted: -9, beat: 1, answerAt: Infinity, idle: 0, asleep: false, starIn: 1,
});

export const newWorld = (state: GameState, rng: Rng): World => ({
  state, rng, events: [], kids: [newKid(), newKid()],
  hook: { vx: 0, vy: 0, spin: 0, time: 0 }, built: 0,
  hands: { quiet: 0, idle: 0, asleep: false, targetTime: 0 },
  pending: 0, jumpEnds: 0, lastLeg: null, landing: { kid: null, at: -9, gap: 0 },
  leanSpeed: 0, upSince: 0, nudge: 0, finished: 0,
});

export const taskOf = (s: GameState) => s.tasks[Math.min(s.leg, s.tasks.length - 1)];
export const stepOf = (s: GameState): Step | null => (s.phase === 'task' ? JOBS[taskOf(s)][s.job.step] : null);
/** On the road, or in a part of a job that walks. */
export const isWalking = (s: GameState) => s.phase === 'walk' || stepOf(s)?.walk !== undefined;
/** The giant never goes past this. */
export const walkLimit = (s: GameState) => (s.phase === 'walk' ? stationS(s.leg) : s.job.startS + (stepOf(s)?.walk ?? 0));

export function enter(w: World, phase: Phase): void {
  w.state.phase = phase;
  w.state.phaseTime = 0;
  w.events.push({ type: 'phase', phase, leg: w.state.leg });
}
