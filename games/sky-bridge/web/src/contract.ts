/**
 * The contract between the parts of Sky Bridge. Types, constants and three tiny pure helpers:
 * no three.js, no DOM. sim/ writes GameState; view/ and audio.ts only read it.
 *
 * World: one block = 1 unit. x = along the trip (grows, to the right on screen), z = across
 * (+z towards the camera, down on screen), y = up. Column (x, z) covers x..x+1, z..z+1.
 * `top` is always the height of the surface people walk on; its block fills top-1..top.
 */
import type { Block } from '@shared/blocks/contract.ts';

export type { Block };
export const TICK = 1 / 60;
export type Seat = 0 | 1 | 2;       // 0 grown-up with the cart, 1 blue child, 2 orange child
export type KidIndex = 0 | 1;       // seat - 1
export const KIDS: readonly KidIndex[] = [0, 1];
export type Present = [boolean, boolean, boolean];

/** One seat's input for one tick. `aPressed` is the edge. x right +, y DOWN + (like pads). */
export interface SeatInput { x: number; y: number; a: boolean; aPressed: boolean; startPressed: boolean; /** 1, or more for a quick character. */ pace?: number }
export type Inputs = [SeatInput | null, SeatInput | null, SeatInput | null];
export interface Vec { x: number; y: number; z: number }

// ---- the world: fixed for a run, made from the seed ------------------------
/** Island 0..7. The last one is the big cloud where the rainbow ends. */
export const THEMES = ['meadow', 'sheep', 'waterfall', 'snow', 'grove', 'cloud', 'castle', 'party'] as const;
export type Theme = (typeof THEMES)[number];
/** Leg k goes from island k to island k + 1. */
export const LEG_KINDS = ['plain', 'bend', 'branch', 'ice', 'dragon', 'spring'] as const;
export type LegKind = (typeof LEG_KINDS)[number];
export const LEGS = LEG_KINDS.length;
export const CASTLE = 6;
export const PARTY = 7;

export type PropKind = 'tree' | 'pine' | 'bush' | 'rock' | 'flower' | 'lamp' | 'mushroom' | 'puff' | 'fence';
/** Scenery. r = 0: walk through it. Tall things only stand at the back (z < 0). size 0.8..1.3. */
export interface Prop { kind: PropKind; x: number; z: number; r: number; size: number }
/** A pile of blocks to mine. It never runs out. (x, z) = its middle; it is about 2 x 2 x 2. */
export interface Heap { id: number; x: number; z: number; top: number; blocks: readonly Block[]; hit: number } // hit = state.time of the last hit, -99 never
/** Things that answer. spring / geyser / mushroom throw up whoever steps on them; bell and snowman answer A. */
export type ToyKind = 'spring' | 'geyser' | 'mushroom' | 'bell' | 'snowman';
export interface Toy { id: number; kind: ToyKind; x: number; z: number; top: number; hit: number }
export interface Island {
  index: number; theme: Theme;
  x0: number; x1: number;            // first column, and one past the last column (at z = 0)
  cx: number; cz: number; top: number;
  columns: readonly { x: number; z: number; edge: number }[]; // edge 0..1: 0 = rim, 1 = middle (how deep the rock hangs)
  heaps: Heap[]; toys: Toy[]; props: readonly Prop[];
}
export interface Cell { x: number; z: number; top: number; block: Block | null; at: number; coming: boolean } // at = time it snapped in, -1 = hole
export interface Row {
  x: number; z0: number; width: number; top: number;
  bump: boolean;                     // a crooked row: the cart hops when it goes too fast. Draw it a little uneven
  dragon: boolean;                   // part of the sleeping dragon's back (moves with breath()); its fixed cells have at = 0.
                                     // Once the dragon wakes these rows are gone: they fly away with it
  spring: boolean;                   // the big spring at the end of the last leg
  cells: Cell[];
}
/** One way across. Rows run in +x, one per unit. */
export interface Route { rows: Row[]; done: boolean }
export interface Bridge { leg: number; kind: LegKind; routes: Route[]; done: boolean } // done = at least one route is
export interface Layout { islands: Island[]; bridges: Bridge[]; slide: { from: Vec; to: Vec } }

/** The dragon's back rises and falls. Add it to `top` of a dragon row (0 once it is awake). */
export const breath = (time: number, x: number): number => 0.22 * Math.sin(time * 1.5 - x * 0.22);
/** Middle of the rainbow at t 0..1, and how far riders may lean to each side (7 stripes). */
export const RAINBOW_HALF = 3.5;
export function slidePoint(slide: Layout['slide'], t: number): Vec {
  const { from, to } = slide, s = t * t * (3 - 2 * t);
  return { x: from.x + (to.x - from.x) * t, y: from.y + (to.y - from.y) * s + 5 * Math.sin(Math.PI * t) * (1 - t), z: from.z + (to.z - from.z) * t + 5 * Math.sin(2 * Math.PI * t) };
}

// ---- the players -----------------------------------------------------------
/** walk: on the ground (or hopping, air = true). fall: dropping towards a cloud. cloud: carried back up.
 *  fly: thrown by the big spring. slide: on the rainbow. */
export type Mode = 'walk' | 'fall' | 'cloud' | 'fly' | 'slide';
export type Act = 'mine' | 'place' | 'play' | 'hop';
/** What A would do now. near = within reach: mark it there. Otherwise point the way to it. */
export interface Hint extends Vec { act: 'mine' | 'place' | 'play' | 'go'; near: boolean }
export const STACK_MAX = 6;
export interface Kid extends Vec {
  present: boolean;
  vx: number; vy: number; vz: number;
  face: number;                      // rotation.y: 0 looks at +z, PI/2 at +x
  mode: Mode; modeTime: number;
  air: boolean;                      // off the ground (hop, spring)
  act: Act | null; actTime: number;  // last thing A did, and seconds since
  stack: Block[];                    // carried on the head, bottom first
  hint: Hint | null;
  gems: number;
}
/** The cart and the grown-up behind it are one body. */
export interface Cart extends Vec {
  vx: number; vy: number; vz: number;
  heading: number;                   // rotation.y as above; about PI/2 (it always looks along the trip)
  roll: number;                      // metres rolled, for the wheels
  tilt: number;                      // -1..1, leaning towards +z; at the rim it teeters
  hop: number;                       // 0..1, 1 right after a bump, decays
  brake: boolean;
  mode: Mode; modeTime: number;
  grownup: Vec & { face: number };   // who pushes, on the ground behind the cart
  /** How much the helper pushes along, 0..1 (nobody steers, or it is stuck). */
  help: number;
}
export type AnimalMode = 'graze' | 'follow' | 'hop' | 'dance';
export interface Animal extends Vec { face: number; mode: AnimalMode; speed: number; hop: number } // sheep. hop 0..1 like Cart.hop
/** One gem per spot; the child of that colour picks it up. Both always end with the same number. */
export interface Gem extends Vec { id: number; kid: KidIndex; leg: number; taken: boolean }
/** Shared stars: anyone, cart too. They land in the cart. */
export interface Star extends Vec { id: number; leg: number; taken: boolean }
/** A block in the air. Position now = x, y, z; t 0..1. */
export interface Flight extends Vec { id: number; block: Block; t: number; by: KidIndex | 'helper'; gold: boolean }
/** The little round bird that lends a wing when building is slow or a seat is empty. here = false: switched off, not on screen. */
export interface Helper extends Vec { here: boolean; active: boolean; face: number; block: Block | null }
/** Wind across the bridge. dir -1 / +1 along z. warn: leaves and streaks start. blow: it pushes. */
export interface Gust { phase: 'calm' | 'warn' | 'blow'; dir: number; strength: number; time: number }
/** asleep on leg 4 as the bridge; awake: stretches, then flies next to the team; party: curled at the last cloud. */
export type DragonMode = 'asleep' | 'waking' | 'flying' | 'party';
export interface Dragon { mode: DragonMode; modeTime: number; tickle: number } // tickle 0..1, 1 right after a block lands on it

export type Phase =
  | 'travel'     // building and crossing leg `leg`
  | 'treasure'   // the chest opens in front of the castle; A = a firework
  | 'slide'      // down the rainbow; lean across the stripes, A = twirl
  | 'party';     // dance on the big cloud until somebody presses Start, or PARTY_END
/** Seconds into 'treasure' when the lid opens, and phase lengths. */
export const TREASURE = { openAt: 1.6, end: 17 };
export const SLIDE_SECONDS = 15;
export const PARTY_MIN = 4;          // seconds before Start may end the party
export const PARTY_END = 40;         // it ends by itself
export const PARTY_BPM = 124;

export interface GameState {
  seed: number; time: number; phase: Phase; phaseTime: number;
  leg: number;                       // 0..5; stays 5 from the castle on
  legTime: number;                   // seconds since the cart arrived on island `leg`
  layout: Layout;
  cart: Cart; kids: [Kid, Kid];
  animals: Animal[]; gems: Gem[]; stars: Star[]; flights: Flight[];
  helper: Helper; gust: Gust; dragon: Dragon;
  treasure: number;                  // stars in the cart
  /** The crew's result: seconds until the castle, and HELPER_COSTS more for every block the bird laid. Stands still from 'treasure' on. */
  clock: number;
  slide: { t: number; lean: [number, number, number]; twirl: [number, number, number] }; // per seat; lean -1..1, twirl 1 -> 0
  done: boolean;
}

export type Stripe = 0 | 1 | 2 | 3 | 4 | 5 | 6;
export type GameEvent =
  | ({ type: 'mine'; kid: KidIndex; block: Block; count: number } & Vec)          // count = blocks now on the stack
  | { type: 'full'; kid: KidIndex }                                             // mining with a full stack and nobody to pass to
  | { type: 'pass'; from: KidIndex; to: KidIndex }                              // a mined block flies to the friend
  | { type: 'catch'; kid: KidIndex; count: number }
  | { type: 'throw'; by: KidIndex | 'helper' }
  | ({ type: 'snap'; by: KidIndex | 'helper'; block: Block; gold: boolean; progress: number } & Vec) // block landed; progress 0..1 of its route
  | ({ type: 'combo' } & Vec)                                                    // both children placed together: gold blocks come free
  | { type: 'bridge'; leg: number; route: number }                              // a route is finished
  | ({ type: 'hop'; kid: KidIndex } & Vec)
  | ({ type: 'land'; kid: KidIndex } & Vec)
  | ({ type: 'toy'; kid: KidIndex; kind: ToyKind } & Vec)
  | ({ type: 'sheep'; kid: KidIndex } & Vec)
  | ({ type: 'gem'; kid: KidIndex; count: number } & Vec)
  | ({ type: 'star' } & Vec)
  | ({ type: 'bump'; hard: number } & Vec)                                       // the cart over a crooked row or a step, 0..1
  | ({ type: 'shake' } & Vec)                                                   // the cart rams a heap: blocks jump to the children
  | { type: 'brake' }                                                           // squeak (moving) ...
  | { type: 'ding' }                                                            // ... or the cart's bell (standing)
  | { type: 'gust'; phase: 'warn' | 'blow'; dir: number }
  | ({ type: 'fall'; seat: Seat } & Vec)
  | ({ type: 'boing'; seat: Seat } & Vec)                                        // on the bouncy cloud
  | { type: 'back'; seat: Seat }                                                // set down again
  | { type: 'arrive'; island: number }                                          // the cart rolls onto island `island`
  | { type: 'launch' }                                                          // the big spring
  | { type: 'dragon'; mode: DragonMode }
  | { type: 'phase'; phase: Phase }
  | { type: 'open' }                                                            // the treasure chest
  | ({ type: 'firework'; seat: Seat; big: boolean } & Vec)
  | { type: 'note'; seat: Seat; stripe: Stripe }                                // a rider crosses into a stripe
  | { type: 'twirl'; seat: Seat }
  | { type: 'dance'; seat: Seat };                                              // A in the party

// ---- what each part exports ------------------------------------------------
export interface Sim { readonly state: GameState; step(inputs: Inputs): GameEvent[] }
/** `helper` false: the bird only comes while no child is present. */
export type CreateSim = (seed: number, present: Present, helper?: boolean) => Sim;
export type BotInputs = (state: GameState, present: Present) => Inputs;

export interface JoinSeat { joined: boolean; device: 'pad' | 'keys' | 'demo' | null; pressed: boolean }
export interface View {
  renderJoin(seats: [JoinSeat, JoinSeat, JoinSeat], go: number, dt: number): void;
  renderGame(state: GameState, events: GameEvent[], dt: number, paused: boolean): void;
  resize(width: number, height: number): void;
  setQuality(pixelRatio: number, shadows: boolean): void;
  stats(): Record<string, number>;
}
export type CreateView = (canvas: HTMLCanvasElement) => View;
export interface GameAudio {
  unlock(): void;
  setMuted(on: boolean): void;
  join(seat: Seat): void;
  update(state: GameState | null, events: GameEvent[], paused: boolean): void; // null = join screen
}
export type CreateAudio = () => GameAudio;
