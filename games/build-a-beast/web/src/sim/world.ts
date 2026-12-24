import { safePace } from '@shared/blocks/pace.ts';
import type { Block } from '@shared/blocks/contract.ts';
import { shuffled, type Rng } from '@shared/rng.ts';
import {
  DECO_KINDS, FIGURES, MODEL_IDS, TABLE_H,
  type Crane, type Cube, type Cursor, type DecoKind, type Figure, type GameEvent, type GameState, type Inputs, type Kid,
  type KidIndex, type Model, type ModelId, type Phase, type Present, type Ride, type SeatInput, type Voxel,
} from '../contract.ts';
import { MODELS } from '../models/index.ts';

export const NEUTRAL: SeatInput = { x: 0, y: 0, a: false, aPressed: false, startPressed: false };

/** The state everybody sees plus what only the rules need. */
export interface World {
  state: GameState;
  rng: Rng;
  events: GameEvent[];
  lineup: ModelId[];
  inputs: [SeatInput, SeatInput, SeatInput];
  /** Who takes part, by seat: copied from the state every tick. */
  here: Present;
  /** Seconds since the seat last did something. */
  quiet: [number, number, number];
  nextId: number;
  // building
  queue: [Omit<Cube, 'id' | 'x' | 'y' | 'z' | 'state' | 'wiggle'>[], Omit<Cube, 'id' | 'x' | 'y' | 'z' | 'state' | 'wiggle'>[]];
  spawnIn: [number, number];
  patience: [number, number];
  near: [number, number];
  /** Cubes in a row that had to jump by themselves. */
  alone: [number, number];
  hopV: [number, number];
  fall: Map<number, { v: number; hop?: { x0: number; z0: number; x1: number; z1: number; t: number } }>;
  stripes: number;
  pieces: { part: number; yaw: number }[];
  /** The crane or the turntable did part of the grown-up's work on this piece. */
  helped: boolean;
  // decorating
  bags: [DecoKind[], DecoKind[]];
  cooldown: [number, number, number];
  // riding
  lastTrick: [number, number];
  duetRest: number;
}

export const modelOf = (w: World): Model => MODELS[w.state.figures[w.state.index].model];
export const figureOf = (w: World): Figure => w.state.figures[w.state.index];

/** Where a voxel's centre is in the workshop. */
export function voxelAt(v: Voxel, turn: number): { x: number; y: number; z: number } {
  const c = Math.cos(turn), s = Math.sin(turn);
  return { x: v.x * c + v.z * s, y: TABLE_H + v.y + 0.5, z: -v.x * s + v.z * c };
}

export const newFigure = (model: ModelId): Figure => ({
  model, cells: MODELS[model].voxels.map(() => 0), colors: MODELS[model].voxels.map((v): Block => v.block), decos: [],
});
export const newCrane = (): Crane => ({ part: -1, phase: 'idle', time: 0, yaw: 0, sway: 0, lift: 0, fit: 0, tries: 0 });
export const newRide = (): Ride => ({
  s: 0, speed: 0, length: 0, x: 0, vx: 0, h: 0, vh: 0, wobble: 0, aim: [0, 0], trick: [0, 0, 0], things: [],
});
const newKid = (k: KidIndex, present: boolean): Kid => ({
  present, x: k ? 10 : -10, z: 7, vx: 0, vz: 0, facing: 0, hop: 0, carrying: -1, target: -1, cheer: 0, left: 0,
});
const newCursor = (k: KidIndex, next: DecoKind): Cursor => ({ x: k ? 0.4 : -0.4, y: 0.6, voxel: 0, nx: 0, ny: 0, nz: 1, next });

export function createWorld(seed: number, present: Present, rng: Rng): World {
  // One figure of each size, small to large.
  const lineup = Array.from({ length: FIGURES }, (_, size) => shuffled(MODEL_IDS.filter((id) => MODELS[id].size === size), rng)[0]);
  const bag = shuffled(DECO_KINDS, rng);
  return {
    state: {
      seed, time: 0, phase: 'build', phaseTime: 0, index: 0, figures: [newFigure(lineup[0])], turn: 0, spin: 0,
      cubes: [], flights: [], grownup: present[0], kids: [newKid(0, present[1]), newKid(1, present[2])], crane: newCrane(),
      cursors: [newCursor(0, bag[0]), newCursor(1, bag[0])], ride: newRide(), stars: 0, done: false,
    },
    rng, events: [], lineup, inputs: [NEUTRAL, NEUTRAL, NEUTRAL], here: [...present], quiet: [0, 0, 0], nextId: 1,
    queue: [[], []], spawnIn: [0, 0], patience: [0, 0], near: [0, 0], alone: [0, 0], hopV: [0, 0], fall: new Map(), stripes: 0, pieces: [], helped: false,
    bags: [[...bag], [...bag]], cooldown: [0, 0, 0], lastTrick: [-9, -9], duetRest: 0,
  };
}

export function enter(w: World, phase: Phase, index = w.state.index): void {
  Object.assign(w.state, { phase, phaseTime: 0, index });
  w.quiet = [0, 0, 0];
  w.events.push({ type: 'phase', phase, index });
}

const num = (v: number): number => (Number.isFinite(v) ? Math.max(-1, Math.min(1, v)) : 0);
/** Cleans the inputs. A seat whose pad just died is still present, and simply quiet. */
export function readInputs(w: World, inputs: Inputs, dt: number): void {
  w.here = [w.state.grownup, w.state.kids[0].present, w.state.kids[1].present];
  inputs.forEach((raw, seat) => {
    w.inputs[seat] = raw
      ? { x: num(raw.x), y: num(raw.y), a: !!raw.a, aPressed: !!raw.aPressed, startPressed: !!raw.startPressed, pace: safePace(raw.pace) }
      : NEUTRAL;
    const i = w.inputs[seat];
    const busy = i.aPressed || i.startPressed || Math.hypot(i.x, i.y) > 0.3;
    w.quiet[seat] = busy ? 0 : w.quiet[seat] + dt;
  });
}
