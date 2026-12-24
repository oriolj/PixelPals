/**
 * The contract between the parts of Mecha Rex. Pure types and constants: no three.js, no DOM.
 * sim/ writes GameState, view/ and audio.ts only read it.
 *
 * World: a voxel grid, x across (right on screen), z towards the camera, y up. One voxel = 1 unit.
 * The ground's top is at y = 0; voxel (x,y,z) fills x..x+1. The river is lower (WATER_Y).
 * The camera looks towards -z and never turns, so stick directions are world directions.
 */
export const W = 224, H = 44, D = 256;
export const TICK = 1 / 60;
export const RIVER = { z0: 174, z1: 190 };
export const WATER_Y = -1.2;
export const MECHA_SCALE = 1.25;
/** The dam across the north, and the water it holds back (north of it). Its flood runs south between x0 and x1. */
export const DAM = { x0: 80, x1: 132, z: 30, height: 15, lake: 4 };
/** Both children's supers remove at most this much. */
export const SUPER_MAX = 1800;
export const RUN_SECONDS = 300;
export const PARTY_SECONDS = 24;
export const STARS = [0.2, 0.45, 0.7] as const;

export type Seat = 0 | 1 | 2; // 0 grown-up (drives), 1 missiles, 2 laser
export type Present = [boolean, boolean, boolean];
export const SEAT_COLORS = ['#ffd84a', '#3fa7ff', '#ff9a3c'] as const;
/** One seat's input for one tick. Screen convention: x right +, y DOWN + (= world +z). */
export interface SeatInput { x: number; y: number; a: boolean; aPressed: boolean; bPressed: boolean }
export type Inputs = [SeatInput | null, SeatInput | null, SeatInput | null];

export const SETTINGS = ['sunset', 'midnight', 'morning', 'day'] as const;
export type Setting = (typeof SETTINGS)[number];

/** Voxel materials. 0 = air. The view owns the colours. */
export const MAT = {
  air: 0, white: 1, cream: 2, pink: 3, sky: 4, mint: 5, brick: 6, stone: 7, dark: 8, red: 9, wood: 10, roof: 11,
  leaves: 12, blossom: 13, window: 14, neonPink: 15, neonBlue: 16, neonGreen: 17, gold: 18, core: 19, yellow: 20,
  orange: 21, purple: 22, asphalt: 23, tank: 24,
} as const;

/** block = plain building (breaks at thin floors), deck = bridge or railway (spans collapse), tank = goes bang. */
/** The landmarks that break in their own way. */
export type Special = 'dam' | 'rocket' | 'wheel' | 'water' | 'gas' | 'fireworks' | 'power';
export type StructureKind = 'block' | 'deck' | 'tank' | 'tree' | Special;
export interface Landmark { kind: Special; x: number; y: number; z: number; parts: number[]; done: boolean }
/** A thing in motion that is not rubble: the runaway rocket, the rolling wheel. Voxels are x, y, z, material from its middle. */
export interface Runaway { x: number; y: number; z: number; angle: number; t: number; voxels: Float32Array }
export interface Structure {
  kind: StructureKind;
  x0: number; y0: number; z0: number; x1: number; y1: number; z1: number; // inclusive bounds
  alive: number; total: number;
}
/** A deck (bridge, railway) for the view's cars and trains: runs along `axis` at height y. */
export interface Deck { axis: 'x' | 'z'; from: number; to: number; at: number; y: number; train: boolean }

/** A falling piece of building: voxels relative to the pivot, rotated by `angle` about the horizontal axis (ax, 0, az). */
export interface Body {
  px: number; py: number; pz: number; vx: number; vy: number; vz: number;
  ax: number; az: number; angle: number; spin: number; age: number;
  /** x, y, z, material per voxel, relative to the pivot. */
  voxels: Float32Array;
  hinge: boolean; // turns about its pivot without falling (a bridge half)
}

/** Loose pieces. Active ones move; settled ones are a ring buffer that never moves again. */
export interface Debris {
  max: number; count: number;
  pos: Float32Array; vel: Float32Array; rot: Float32Array; // 3 per piece (rot: two angles and a spin speed)
  mat: Uint8Array; age: Float32Array;
}
export interface Rubble {
  max: number; count: number; next: number; version: number;
  pos: Float32Array; rot: Float32Array; mat: Uint8Array;
}

export interface Mecha {
  x: number; z: number; heading: number; // radians, 0 = facing +z (the camera)
  speed: number; walk: number;           // walk = distance walked, drives the legs
  stomp: number; swipe: number; charge: number; // seconds left of each move
  face: number;                          // where the body is turned: heading, a shoulder to us, the swipe
  tail: Float32Array;                    // x, z of TAIL_NODES points, from the hip to the tip
}
export const TAIL_NODES = 6;
export interface Weapon {
  present: boolean;
  /** The child's cursor, and where it snapped to (what gets hit). */
  cx: number; cz: number; tx: number; ty: number; tz: number; locked: boolean;
  cooldown: number; beam: number; idle: number; // beam = seconds of laser left
  destroyed: number; shots: number;
  power: number; full: number;           // the super's charge 0..1, and seconds it has been full
  mega: number; supers: number; superDestroyed: number; // mega = seconds of mega laser left
}
export interface Missile { x: number; y: number; z: number; sx: number; sy: number; sz: number; tx: number; ty: number; tz: number; t: number; dur: number; owner: 0 | 1; big: boolean }

export interface GameState {
  phase: 'play' | 'party';
  time: number; partyTime: number; done: boolean;
  present: Present;
  setting: Setting;
  vox: Uint8Array;                 // index = x + W * (z + D * y)
  owner: Uint16Array;              // structure index + 1, 0 = none
  structures: Structure[];
  decks: Deck[];
  /** Bumped when a 32x32 column of voxels changes; CHUNKS = (W/32) * (D/32). */
  versions: Uint32Array;
  bodies: Body[];
  debris: Debris;
  rubble: Rubble;
  mecha: Mecha;
  weapons: [Weapon, Weapon];       // missiles (seat 1), laser (seat 2)
  missiles: Missile[];
  total: number; destroyed: number; stars: number;
  clearedAt: number | null;        // the time when the city was down (T.early), null = still standing
  earned: number;                  // of `destroyed`: what fell until then while a grown-up drove, not the autopilot
  slow: number;                    // seconds of slow motion left
  landmarks: Landmark[];
  rocket: Runaway | null;
  wheel: Runaway | null;
  flood: { t: number; front: number } | null; // front = how far south the water has come (z)
  geyser: { x: number; y: number; z: number; t: number } | null;
  show: { x: number; y: number; z: number; t: number } | null;   // the fireworks factory going off
  fuse: { x: number; y: number; z: number; t: number } | null;   // the gasholder swelling
  blackout: { x: number; z: number; r: number; t: number } | null; // lights out inside radius r, for a while
}

export type GameEvent =
  | { type: 'boom'; x: number; y: number; z: number; size: number }
  | { type: 'crumble'; x: number; y: number; z: number; size: number; mat: number }
  | { type: 'collapse'; x: number; y: number; z: number; size: number }
  | { type: 'splash'; x: number; z: number; size: number }
  | { type: 'missile'; owner: 0 | 1 }
  | { type: 'laser'; on: boolean }
  | { type: 'ready'; owner: 0 | 1 }
  | { type: 'super'; owner: 0 | 1; x: number; y: number; z: number }
  | { type: 'special'; kind: Special; x: number; y: number; z: number }
  | { type: 'stomp'; x: number; z: number }
  | { type: 'swipe' } | { type: 'charge' } | { type: 'step' }
  | { type: 'star'; n: number }
  | { type: 'slow' }
  | { type: 'party' }
  | { type: 'firework'; x: number; y: number; z: number; color: number };

export interface Sim { state: GameState; step(inputs: Inputs): GameEvent[] }

export interface GameAudio {
  unlock(): void;
  setMuted(on: boolean): void;
  join(seat: Seat): void;
  update(state: GameState | null, events: readonly GameEvent[], quiet: boolean): void;
}
export interface JoinSeatView { joined: boolean; device: 'pad' | 'keys' | 'demo' | null; pressed: boolean }
