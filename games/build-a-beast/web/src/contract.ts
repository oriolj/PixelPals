/**
 * The contract between the parts of Build a Beast. Types and constants only: no three.js, no DOM.
 * sim/ writes GameState; view/ and audio.ts only read it. models/ is pure data for both.
 *
 * WORKSHOP (build, decorate, wake). 1 unit = 1 block. y up, x right on screen, z towards the camera,
 * which looks from the front (+z) and a little above. The turntable is at the origin, radius TABLE_R,
 * its top at y = TABLE_H; the figure stands on it. Children run on the floor (y = 0) inside FLOOR,
 * never on the turntable. The crane's tower stands at CRANE_AT, its boom reaches over the figure.
 *
 * MODEL SPACE. A voxel (x, y, z) is the unit cube whose CENTRE is (x, y + 0.5, z), y >= 0. The figure looks
 * to +z. In the world, with the turntable at `turn` (three.js rotation.y = turn):
 *   wx = x cos + z sin,  wy = TABLE_H + y + 0.5,  wz = -x sin + z cos.
 *
 * ROAD (ride, parade). `s` = units travelled (grows, away from the camera), `x` across (-ROAD_HALF
 * left .. +ROAD_HALF right on screen), `h` = height above the road. The view may bend it.
 */
import type { Block } from '@shared/blocks/contract.ts';

export const TICK = 1 / 60;
export const FIGURES = 3;
export const TABLE_R = 7.5;
export const TABLE_H = 1;
export const FLOOR = { minX: -15, maxX: 15, minZ: -3, maxZ: 13 } as const;
export const CRANE_AT = { x: -12, z: -8 } as const;
export const ROAD_HALF = 9;
/** Seconds of 'wake': the finished figure shudders, jumps down and roars at ALIVE_AT, then everybody hops on. */
export const WAKE = { aliveAt: 1.8, mountAt: 3.6, end: 6 } as const;
export const PARADE_BPM = 124;

export type Seat = 0 | 1 | 2; // 0 grown-up, 1 blue child (heroA), 2 orange child (heroB)
export type KidIndex = 0 | 1; // seat - 1
export const KIDS: readonly KidIndex[] = [0, 1];
export type Present = [boolean, boolean, boolean];

/** One seat's input for one tick. aPressed / startPressed are edges. x right +, y DOWN + (like pads). */
export interface SeatInput { x: number; y: number; a: boolean; aPressed: boolean; startPressed: boolean; /** 1, or more for a quick character. */ pace?: number }
export type Inputs = [SeatInput | null, SeatInput | null, SeatInput | null];

// ---- the figures ------------------------------------------------------------

export const MODEL_IDS = [
  'cat', 'snail', 'duck', 'penguin',             // size 0: 60-100 voxels
  'whale', 'rocket', 'digger', 'elephant',       // size 1: 100-165
  'dragon', 'dinosaur', 'octopus', 'giraffe',    // size 2: 165-250
] as const;
export type ModelId = (typeof MODEL_IDS)[number];
export type Vec3 = readonly [number, number, number];

/** How a part moves once the figure is alive (rotation about its pivot, or as noted). */
export type Motion =
  | 'none' | 'head'            // head: nods and looks around
  | 'tail'                     // wags sideways
  | 'legA' | 'legB'            // swing in opposite phase about x
  | 'wingL' | 'wingR'          // flap about z (L is at -x)
  | 'armL' | 'armR'            // wave
  | 'spin'                     // turns about x like a wheel
  | 'scoop'                    // digger arm: up and down about x
  | 'flame';                   // flickers in scale from its pivot
/** Special parts are the big pieces the crane brings: head, wings, engine... Never the first thing at the bottom. */
export interface Part { name: string; motion: Motion; pivot: Vec3; special: boolean }
export interface Voxel { x: number; y: number; z: number; block: Block; part: number }
/** walk: legs. hop: bounces along. fly: soars. float: bobs in the air. slide: glides stretching. roll: wheels. */
export type Gait = 'walk' | 'hop' | 'fly' | 'float' | 'slide' | 'roll';
export type TrickKind = 'confetti' | 'fire' | 'water' | 'bubbles' | 'stars' | 'snow' | 'mud' | 'hearts';
export interface Model {
  id: ModelId;
  size: 0 | 1 | 2;
  gait: Gait;
  trick: TrickKind;
  voxels: readonly Voxel[];    // no two in the same cell; |x| <= 6, |z| <= 7, y 0..12; every voxel touches another
  parts: readonly Part[];      // part 0 = the body; 2 or 3 special parts, each 5-30 voxels, the rest plain
  /** Where the trick comes out (model space, just in front of the mouth, trunk, chimney...). */
  mouth: Vec3;
  /** Feet of the riders sitting on top: grown-up, blue child (x < 0 or behind), orange child. >= 1.6 apart, nothing above them. */
  riders: readonly [Vec3, Vec3, Vec3];
}

/** 0 empty (ghost), 1 a block is flying there, 2 filled. */
export type Cell = 0 | 1 | 2;
export const DECO_KINDS = ['hat', 'eyes', 'bow', 'flower', 'star', 'paint', 'crown', 'heart', 'glasses', 'banana'] as const;
export type DecoKind = (typeof DECO_KINDS)[number];
/** A thing stuck on a voxel's face; (nx, ny, nz) is the face, in model space. 'paint' has already recoloured `colors`: draw no object. */
export interface Deco { kind: DecoKind; seat: Seat; voxel: number; nx: number; ny: number; nz: number; at: number }

export interface Figure {
  model: ModelId;
  cells: Cell[];               // per voxel of the model
  /** What is shown there (a stripe or paint may differ from the model's own block). */
  colors: Block[];
  decos: Deco[];
}

// ---- building ----------------------------------------------------------------

/** A big coloured cube lying around the workshop. It belongs to one child (seat-coloured ring) and holds
 *  `count` blocks, which fly out one by one. bonus = its child has finished: it only makes sparkles. */
export interface Cube {
  id: number; kid: KidIndex; block: Block; count: number; bonus: boolean;
  x: number; y: number; z: number;             // centre of its bottom face; moving while falling or hopping
  state: 'falling' | 'rest' | 'hop' | 'held';  // held: the child carries it over the head
  wiggle: number;                              // 0..1, grows just before an impatient cube jumps by itself
}
/** A block on its way to its cell, along an arc. progress 0..1. finish = what happens on landing. */
export interface Flight {
  id: number; kid: KidIndex; block: Block; voxel: number;   // voxel -1: a sparkle that bursts on the figure
  fromX: number; fromY: number; fromZ: number; delay: number; progress: number; arc: number;
  finish: 'match' | 'stripe' | 'repaint' | 'sparkle';
  note: number;                                              // 0.. within its cube: a rising tune
}
export interface Kid {
  present: boolean;            // false: nobody in the seat (the view hides them); cubes then jump by themselves
  x: number; z: number; vx: number; vz: number; facing: number; // rotation.y, 0 = towards +z
  hop: number;                 // height of a little hop, 0 on the ground
  carrying: number;            // cube id, -1 none
  target: number;              // cube A would grab now, -1 none: highlight it
  cheer: number;               // 1 right after something good, decays
  left: number;                // cubes still to deliver for this figure (both start equal)
}
/** The big piece on the hook. It fits when the turntable is near `yaw` and `sway` is near 0. */
export interface Crane {
  part: number;                // index in model.parts, -1 = empty hook
  phase: 'idle' | 'bring' | 'hang' | 'drop' | 'bounce';
  time: number;                // seconds in this phase
  yaw: number;                 // the piece hangs turned this way: draw it at the figure's own place for turn = yaw...
  sway: number;                // ...shifted this much along world x...
  lift: number;                // ...and up. 0 = in place
  fit: number;                 // 0..1 how good a drop would be now (1 = perfect): colour of the socket
  tries: number;
}
export interface Cursor { x: number; y: number; voxel: number; nx: number; ny: number; nz: number; next: DecoKind }

// ---- riding ------------------------------------------------------------------

/** Targets belong to a child (seat colour) and pop when that child's trick reaches them. Equal numbers. */
export type RideThing =
  | { id: number; type: 'target'; kid: KidIndex; s: number; x: number; h: number; look: 0 | 1 | 2 | 3; hit: number } // hit = state.time, -1 not yet
  | { id: number; type: 'star'; s: number; x: number; h: number; taken: boolean }
  | { id: number; type: 'puddle'; s: number; x: number; r: number; hit: number };
export interface Ride {
  s: number; speed: number; length: number;
  x: number; vx: number; h: number; vh: number;
  wobble: number;              // 1 after a puddle, decays
  aim: [number, number];       // each child's lean, -1..1
  trick: [number, number, number]; // per seat: 1 right after a trick (or the grown-up's jump), decays
  things: RideThing[];         // sorted by s
}

export type Phase = 'build' | 'decorate' | 'wake' | 'ride' | 'parade';
export interface GameState {
  seed: number;
  time: number;
  phase: Phase;
  phaseTime: number;
  index: number;               // which figure, 0..2
  figures: Figure[];           // 0..index; figures[index] is the one on the turntable. In the parade all three walk:
                               // figure i carries only seat i, side by side at PARADE_X[i]
  turn: number;                // turntable, radians
  spin: number;                // its speed, radians per second
  cubes: Cube[];
  flights: Flight[];
  grownup: boolean;            // main.ts keeps this and kids[].present up to date: seats go away and come back
  kids: [Kid, Kid];
  crane: Crane;
  cursors: [Cursor, Cursor];   // decorating
  ride: Ride;                  // also used by the parade (s, speed, trick; no things)
  stars: number;               // shared
  done: boolean;               // parade over: back to the join screen
}
export const PARADE_X = [0, -7.5, 7.5] as const;

/** One-shot things that happened in a tick. Positions are world (workshop) or road (s, x, h). */
export type GameEvent =
  | { type: 'phase'; phase: Phase; index: number }
  | { type: 'cubeLand'; kid: KidIndex; x: number; z: number; block: Block }
  | { type: 'grab'; kid: KidIndex }
  | { type: 'call'; kid: KidIndex; id: number }                       // A far away: the cube hops towards the child
  | { type: 'hop'; kid: KidIndex }                                    // A with nothing to do: a happy hop
  | { type: 'burst'; kid: KidIndex; x: number; y: number; z: number; block: Block; count: number; front: boolean; own: boolean; bonus: boolean } // cube opens; front = the empty side faced the child; own = the child did it (not an impatient cube); bonus = only sparkles
  | { type: 'click'; kid: KidIndex; note: number; last: boolean; x: number; y: number; z: number; block: Block; finish: Flight['finish'] }
  | { type: 'craneBring'; part: number }
  | { type: 'craneDrop' }
  | { type: 'craneBounce' }                                           // missed: boing, back up
  | { type: 'craneLand'; perfect: boolean; own: boolean; x: number; y: number; z: number } // own = the grown-up turned the table and dropped it, without help
  | { type: 'horn' }                                                  // grown-up's A with an empty hook
  | { type: 'complete'; index: number }
  | { type: 'deco'; seat: Seat; kind: DecoKind; x: number; y: number; z: number; block: Block }
  | { type: 'alive'; model: ModelId }
  | { type: 'cheer'; seat: Seat }                                     // A while there is nothing else to do
  | { type: 'trick'; seat: Seat; figure: number; kind: TrickKind; model: ModelId }
  | { type: 'duet'; figure: number }                                  // both children at once: a giant trick
  | { type: 'target'; kid: KidIndex; s: number; x: number; h: number; look: number }
  | { type: 'star'; s: number; x: number; h: number }
  | { type: 'puddle'; s: number; x: number }
  | { type: 'jump' } | { type: 'land' };

// ---- what each part exports ----------------------------------------------------
/** models/index.ts: `export const MODELS: Record<ModelId, Model>` */
/** sim/index.ts */
export interface Sim { readonly state: GameState; step(inputs: Inputs): GameEvent[] }
export type CreateSim = (seed: number, present: Present) => Sim;
export type BotInputs = (state: GameState, present: Present) => Inputs;

export interface JoinSeat { joined: boolean; device: 'pad' | 'keys' | 'demo' | null; pressed: boolean }
/** view/index.ts: `export const createView: CreateView`. Owns the canvas and everything three.js. */
export interface View {
  renderJoin(seats: [JoinSeat, JoinSeat, JoinSeat], go: number, dt: number): void;
  renderGame(state: GameState, events: GameEvent[], dt: number, paused: boolean): void; // state may jump (a new run, a demo)
  resize(width: number, height: number): void;
  setQuality(pixelRatio: number, shadows: boolean): void;
  stats(): Record<string, number>;
}
export type CreateView = (canvas: HTMLCanvasElement) => View;
/** audio.ts: `createAudio: CreateAudio`, plus createAudioOn(synth), audioCues(), MUSIC_LEVEL. Silent until unlock(). */
export interface GameAudio {
  unlock(): void;
  setMuted(on: boolean): void;
  join(seat: Seat): void;
  update(state: GameState | null, events: GameEvent[], paused: boolean): void; // null = join screen
}
export type CreateAudio = () => GameAudio;
