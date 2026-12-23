/**
 * The block kit: what every block game shares. Types only; the games code against this
 * file, ./index.ts implements it. One block = 1 unit. y is up, blocks sit at integer corners
 * (block x,y,z fills x..x+1). Everything is Three.js, seeded, and free of game rules.
 */
import type * as THREE from 'three';

export const BLOCKS = [
  'grass', 'dirt', 'stone', 'sand', 'snow', 'wood', 'leaves', 'planks', 'brick', 'cobble', 'glass', 'water',
  'ice', 'coal', 'gold', 'diamond', 'ruby', 'emerald', 'lamp', 'cloud',
  'white', 'red', 'orange', 'yellow', 'green', 'blue', 'purple', 'pink', 'black',
] as const;
export type Block = (typeof BLOCKS)[number];

/** Static-ish blocks (terrain, buildings) meshed per chunk: hidden faces dropped, corners shaded. */
export interface BlockWorld {
  readonly object: THREE.Object3D;
  get(x: number, y: number, z: number): Block | null;
  /** Any number of edits per frame; meshes rebuild on the next update(), never more than needed. */
  set(x: number, y: number, z: number, block: Block | null): void;
  /** Swap many at once (a new level). */
  fill(blocks: Iterable<readonly [number, number, number, Block]>): void;
  clear(): void;
  update(dt: number): void;
  dispose(): void;
}

/** Loose blocks that fly, spin, bounce or wait in a cart. One draw call for all of them. */
export interface BlockSwarm {
  readonly object: THREE.Object3D;
  /** Call begin(), add() each one, end(), every frame. */
  begin(): void;
  add(block: Block, x: number, y: number, z: number, scale?: number, rotX?: number, rotY?: number, rotZ?: number, glow?: number): void;
  end(): void;
  dispose(): void;
}

/**
 * grownup, heroA and heroB are the players of seats 0, 1 and 2: each shows the character that player chose on the join
 * screen (by default Marlow, Tilda and Bolt) and changes by itself when they choose again. The rest are always themselves.
 */
export type ActorId = 'heroA' | 'heroB' | 'grownup' | 'zombie' | 'wolf' | 'sheep' | 'chicken' | 'pig';
export type Pose =
  | 'idle' | 'walk' | 'run' | 'mine' | 'carry' | 'place' | 'push' | 'cheer' | 'dance' | 'sit' | 'ride' | 'fall'
  | 'sleep' | 'wave' | 'laugh';
export type Tool = 'none' | 'pick' | 'hammer' | 'lamp';

export interface Actor {
  readonly id: ActorId;
  /** Feet at the origin, facing +z. Set position and rotation.y yourself. */
  readonly object: THREE.Object3D;
  /** Belongs to the role, not to the character: the grown-up is the tallest whoever they are. Never changes. */
  readonly height: number;
  pose: Pose;
  /** Walking speed in units per second: drives the legs. */
  speed: number;
  /** Beats since the music started: poses that dance follow it. */
  beat: number;
  setTool(tool: Tool): void;
  /** The seat's colour (scarf, ring on the ground), so each child finds their own character. */
  setSeatColor(color: string | null): void;
  update(dt: number): void;
  dispose(): void;
}

/** Who plays the roles. Only our own original characters exist. */
export type Cast = 'own';

export interface Blast { x: number; y: number; z: number; block?: Block; color?: string; count?: number; speed?: number }
/** Block crumbs, sparkles and confetti: little cubes, one draw call. */
export interface Crumbs { readonly object: THREE.Object3D; burst(b: Blast): void; confetti(x: number, y: number, z: number, count: number): void; update(dt: number): void; dispose(): void }

/** Sky, sun, moon, stars, puffy clouds, fog and shadows. time: 0 = midnight, 0.25 = sunrise, 0.5 = noon, 0.75 = sunset. */
export interface Sky {
  readonly object: THREE.Object3D;
  setTime(time: number): void;
  /** Cave mode: 0 = open air, 1 = deep underground (dark, warm lamps). */
  setCave(amount: number): void;
  /** Where the shadows must be sharp, and how wide an area. */
  focus(x: number, y: number, z: number, radius: number): void;
  update(dt: number): void;
}

/** Renderer + scene + camera + sky, ready for run()'s GameView. */
export interface BlockStage {
  readonly scene: THREE.Scene;
  readonly camera: THREE.PerspectiveCamera;
  readonly renderer: THREE.WebGLRenderer;
  readonly sky: Sky;
  /** Eased camera that keeps every point in view. Call once per frame before render(). */
  frame(points: readonly { x: number; y: number; z: number }[], opts: CameraOptions, dt: number): void;
  render(): void;
  resize(width: number, height: number): void;
  setQuality(pixelRatio: number, shadows: boolean): void;
  stats(): Record<string, number>;
}
export interface CameraOptions {
  yaw: number; pitch: number;          // radians; pitch down is positive
  minDistance: number; maxDistance: number;
  margin?: number;                     // units around the points, default 2
  snap?: boolean;                      // no easing (a new screen)
}

/** Seat-coloured silhouette through whatever hides an actor, so no child ever loses theirs. */
export interface XRay { add(actor: Actor, color: string): void; remove(actor: Actor): void }

/**
 * The join screen every block game shares: three pedestals, devices, hold A to go,
 * left/right to choose a character, up/down to swap places. ../runtime/lobby.ts owns the rules; this only draws them.
 */
export interface JoinSeat { joined: boolean; device: 'pad' | 'keys' | 'demo' | null; pressed: boolean }
export interface JoinScene { readonly object: THREE.Object3D; show(seats: readonly JoinSeat[], go: number, dt: number): void; dispose(): void }

export interface Kit {
  createStage(canvas: HTMLCanvasElement): BlockStage;
  createWorld(): BlockWorld;
  createSwarm(max: number): BlockSwarm;
  createActor(id: ActorId, cast: Cast): Actor;
  createCrumbs(max?: number): Crumbs;
  createXRay(stage: BlockStage): XRay;
  createJoinScene(stage: BlockStage, cast: Cast): JoinScene;
  /** Always 'own': kept so every game asks in one place. */
  castFromUrl(search?: string): Cast;
}
/** Seat order: 0 grown-up, 1 heroA, 2 heroB. The same colours in every game: they tell the players apart, whoever they play. */
export const SEAT_COLORS = ['#ffd84a', '#3fa7ff', '#ff9a3c'] as const;
