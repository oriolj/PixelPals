/**
 * The contract between the parts of Block House. Types and constants only: no three.js, no
 * DOM. sim/ writes GameState; view/ and audio.ts only read it.
 *
 * World: 1 unit = 1 block, y up, +x right on screen, +z TOWARDS the camera (stick y down = +z).
 * A block cell x,y,z fills x..x+1. The grass top is y = 0 (terrain blocks are at y = -1 and below).
 * Everybody plays on the YARD, a meadow in front of the building site. The site is
 * behind it (z < 0), so the house never hides a player.
 */
import type { Block, JoinSeat } from '@shared/blocks/contract.ts';

export type { Block, JoinSeat };
export const TICK = 1 / 60;
export const DAYS = 3;
/** Where feet may be. The door is at (0, YARD.minZ). */
export const YARD = { minX: -8, maxX: 8, minZ: 0.6, maxZ: 8.2 } as const;
/** The largest footprint of the castle: cells x -8..7, z -11..-2 (the front face is the plane z = -1). */
export const SITE = { minX: -8, maxX: 7, minZ: -11, maxZ: -2, maxY: 16 } as const;
/** Loads per child and day. Every load puts several cells in place. */
export const LOADS_PER_DAY = 18;
/** Loads per child for the creature. */
export const LOADS_CREATURE = 9;
export const PIECES_PER_DAY = 3;
export const CARRY_MAX = 3;
/** The creature is built here (its local origin), and stands on the grass. The yard starts at BUILD_MIN_Z then. */
export const CREATURE_AT = { x: 0, z: 3 } as const;
export const BUILD_MIN_Z = 5.4;
/** The sandy path round the castle. */
export const PATH = { x: 0, z: -6, rx: 15, rz: 11.5 } as const;
/** Where the creature may drive in the smash (its middle): never behind the castle, where nobody would see it. */
export const ARENA = { minX: -14, maxX: 14, minZ: -6, maxZ: 5.5 } as const;
/** Top speed of the creature. */
export const SMASH_SPEED = 13;
/** The beat of the last dance. */
export const PARTY_BPM = 120;

export type Seat = 0 | 1 | 2; // 0 grown-up, 1 heroA (blue), 2 heroB (orange)
export type KidIndex = 0 | 1; // seat - 1
export const KIDS: readonly KidIndex[] = [0, 1];
export type Present = [boolean, boolean, boolean];

/** One seat's input for one tick. `aPressed` is the edge (true for one tick). */
export interface SeatInput { x: number; y: number; a: boolean; aPressed: boolean; startPressed: boolean; /** 1, or more for a quick character. */ pace?: number }
/** x right +, y DOWN + (like pads). null = nobody holds the seat: the wolf or the autopilot covers. */
export type Inputs = [SeatInput | null, SeatInput | null, SeatInput | null];

export type Phase =
  | 'day'      // round 0 cabin, 1 tower, 2 castle
  | 'night'    // after round 0 and 1
  | 'morning'  // the visitors leave their presents on the house, about 6 s
  | 'choose'   // everybody picks a part of the creature
  | 'build'    // the creature is built like the house was
  | 'smash'    // the visitors climb on, and everybody drives the creature into the castle
  | 'party';   // a dance on the rubble

// ---- the building -----------------------------------------------------------
/** Who puts a cell in place: a child, one of the grown-up's big pieces, or a night visitor. */
export type Part = 'kid0' | 'kid1' | 'piece0' | 'piece1' | 'piece2' | 'gift';
export interface Cell { x: number; y: number; z: number; block: Block; day: number; part: Part }
/** `plan` never changes during a run (it comes from the seed). built[i] tells whether plan[i] stands. */
export interface Building { plan: Cell[]; built: boolean[] }

export const CREATURE_KINDS = ['dragon', 'duck', 'snail', 'bus', 'whale', 'cat'] as const;
export type CreatureKind = (typeof CREATURE_KINDS)[number];
export const UNDERS = ['wheels', 'paws', 'springs'] as const;
export type Under = (typeof UNDERS)[number];
/** The creature is a silly mix: blue picks the front, orange picks the back, the grown-up what it stands on.
 *  Cells are LOCAL: origin on the grass under its middle, facing +x (front at x > 0), about x -6..5, y 0..6, z -2..1.
 *  `day` is 0. Parts: kid0 = front half, kid1 = back half, piece0 = what it stands on, piece1 = seats and the lamp heart. */
export interface Creature extends Building {
  front: CreatureKind; back: CreatureKind; under: Under;
  locked: [boolean, boolean, boolean]; // by seat, in 'choose'
  /** Feet of the riders, local: by seat, then two more for the wolf and a visitor. */
  seats: { x: number; y: number; z: number }[];
  /** Smash and party: world position, heading (rotation.y that turns local +x to where it goes), and how fast. */
  x: number; z: number; heading: number; speed: number;
  bounce: number; // 0..1 after a honk, decays
  alive: boolean;
}

// ---- the yard ---------------------------------------------------------------
export type NodeKind = 'tree' | 'rock' | 'crate' | 'boulder';
/** Something to mine. It holds blocks for one child (the seat colour marks it), or for both (boulder).
 *  When hits reaches need it bursts, its blocks pop out, and `gone` turns true. */
export interface MineNode {
  id: number; kind: NodeKind; x: number; z: number; r: number; // r = how wide it is to walk into
  kid: KidIndex | 2;     // 2 = the boulder: both children together
  block: Block;          // what pops out
  hits: number; need: number;
  shake: number;         // 0..1, 1 right after a hit, decays
  gone: boolean;
}
/** A loose block on the grass or in the air. Only its child (or the wolf) can pick it up. */
export interface Loose { id: number; block: Block; kid: KidIndex; x: number; y: number; z: number; vx: number; vy: number; vz: number; age: number }

export type Action =
  | 'walk'     // free (also standing still: look at speed)
  | 'mine'     // a swing, actionTime runs 0..0.3 s
  | 'hop'      // a small jump, see y
  | 'bump'     // night: the belly bump that bounces a visitor
  | 'laugh'    // tickled: about 1.1 s
  | 'cheer';   // the day's building is complete
export interface Walker {
  present: boolean;    // drawn at all. The grown-up is always drawn (an autopilot drives when nobody does)
  x: number; y: number; z: number; // feet; y > 0 while hopping
  facing: number;      // rotation.y: 0 looks towards +z (the camera), PI/2 towards +x
  speed: number;       // units per second right now
  action: Action;
  actionTime: number;  // seconds in this action
}
export interface Kid extends Walker {
  carry: Block[];      // stacked on the head, at most CARRY_MAX
  delivered: number;   // loads this day (or for the creature)
  /** Where A would go next, for a soft marker: a node, a loose block, the site, a visitor. */
  hint: { x: number; z: number } | null;
}
/** By day the grown-up drives the crane cart, by night they walk with the lamp. */
export interface Grownup extends Walker {
  mode: 'cart' | 'lamp';
  vx: number; vz: number;
  /** Seconds left of the lamp's bright flash. */
  flash: number;
}
/** A big piece: waits at its depot, hangs from the crane, is dropped on the building. */
export interface Crane {
  piece: number;       // which one is next: 0..PIECES_PER_DAY (= all placed)
  ready: boolean;      // the piece lies at the depot (it comes when the children are far enough)
  depot: { x: number; z: number };
  dock: { x: number; z: number };   // drive the loaded cart here
  holding: boolean;
  aiming: boolean;     // docked: the piece swings high over its place, A drops it
  sway: number;        // -1..1 where the piece hangs (0 = exactly right). While driving: how it swings
  tolerance: number;   // a drop with |sway| <= tolerance fits. Grows with every miss
  misses: number;
}
export interface Wolf { x: number; y: number; z: number; facing: number; speed: number; carry: Block | null; carryKid: KidIndex; happy: number; // happy 0..1 decays
  here: boolean } // in the game at all: always, or with the helper switched off only while a child is missing
export interface Sheep { id: number; x: number; y: number; z: number; facing: number; speed: number; bounce: number }

export type VisitorMode =
  | 'walk' | 'dance'   // dance = stopped by the lamp's flash
  | 'fly'              // bounced: flies in an arc, spinning (see y, spin)
  | 'tickle'           // giggling next to somebody
  | 'enter'            // walking through the door (about 0.8 s), then 'guest'
  | 'guest'            // inside: the windows light up. Not drawn in the yard
  | 'home';            // went to bed, waving. Not drawn
/** A zombie in pyjamas. It only wants to join the party in the house. */
export interface Visitor {
  id: number; x: number; y: number; z: number; facing: number; speed: number;
  mode: VisitorMode; modeTime: number; spin: number; bounces: number;
  look: number;        // 0..5: which pyjamas
}
export interface Lantern { id: number; x: number; z: number; fuel: number } // 1 freshly lit .. 0 out
/** How far a full lantern reaches (radius = LANTERN_R * sqrt(fuel)), and the hand lamp. */
export const LANTERN_R = 5;
export const LAMP_R = 4;
export interface Cushion { id: number; kid: KidIndex; x: number; z: number; block: Block; squash: number } // squash 0..1 decays

/** A visitor on the creature. */
export interface Rider {
  look: number;
  /** wait = in the grass before the start, jump = on the way up to its seat, on = rides, fly = bounced off, run = after the creature. */
  mode: 'wait' | 'jump' | 'on' | 'fly' | 'run';
  seat: { x: number; y: number; z: number }; // where its feet go, local to the creature
  t: number;             // seconds in this mode
  x: number; y: number; z: number; facing: number; spin: number; // world; in mode 'on' it sits on its seat
}
/** The end: the faster the creature, the more blocks fly. */
export interface Smash {
  total: number; left: number;     // cells of the castle: at the start, and standing now
  time: number;                    // seconds they needed so far (slow motion counts less)
  power: number;                   // 0..1 how hard a hit is at this speed
  slow: number;                    // seconds left of slow motion
  butt: number; swipe: number; stomp: number; // 1 right after a press, fades to 0: blue's, orange's and the grown-up's move
  flown: [number, number, number]; // cells each seat's own move sent flying
  stars: number;                   // 1..5 when the castle is down, 0 before
  riders: Rider[];
}

export interface GameState {
  seed: number;
  time: number;
  work: number;           // seconds of building and smashing so far, for the contest. Nights, cheering and choosing are no race
  phase: Phase;
  phaseTime: number;
  round: number;          // 0..2
  /** For Sky.setTime: 0 = midnight, 0.25 sunrise, 0.5 noon, 0.75 sunset. */
  clock: number;
  complete: boolean;      // this day's building (or the creature) stands; everybody cheers for a moment
  house: Building;
  /** What the house's walls and roof are made of, for props that should match. */
  style: { wall: Block; trim: Block; roof: Block; flag: Block };
  creature: Creature;
  nodes: MineNode[];
  loose: Loose[];
  grownup: Grownup;
  kids: [Kid, Kid];
  crane: Crane;
  wolf: Wolf;
  sheep: Sheep[];
  visitors: Visitor[];
  lanterns: Lantern[];
  cushions: Cushion[];
  guests: number;         // visitors who are in the house now
  smash: Smash;
  done: boolean;          // over: go back to join
}

/** One-shot things that happened in a tick, for effects and sound. `kid` may be 'wolf' where noted. */
export type GameEvent =
  | { type: 'phase'; phase: Phase; round: number }
  | { type: 'hit'; who: KidIndex | 'wolf'; node: number; kind: NodeKind; block: Block; x: number; z: number; together: boolean }
  | { type: 'burst'; kind: NodeKind; block: Block; x: number; z: number }
  | { type: 'pickup'; kid: KidIndex; block: Block; x: number; y: number; z: number; count: number } // count = blocks on the head now
  /** A load goes to its place: indices into house.plan (or creature.plan in 'build'). They fly from x,y,z. */
  | { type: 'place'; by: KidIndex | 'grownup' | 'wolf' | 'visitor' | 'rush'; creature: boolean; cells: number[]; x: number; y: number; z: number }
  | { type: 'hop'; kid: KidIndex }
  | { type: 'honk'; seat: Seat }                       // grown-up's A with nothing near; anyone's A at the party
  | { type: 'pieceReady'; piece: number }
  | { type: 'hook' }
  | { type: 'dock' }
  | { type: 'dropMiss'; sway: number }                 // boing: it bounces back up
  | { type: 'dropFit'; piece: number }                 // comes with its 'place'
  | { type: 'complete'; round: number; creature: boolean }
  | { type: 'wolfFetch'; x: number; z: number }
  | { type: 'baa'; x: number; z: number }
  | { type: 'visitor'; x: number; z: number }          // one more comes out of the dark
  | { type: 'bounce'; kid: KidIndex | -1; x: number; z: number; cushion: boolean }
  | { type: 'cushion'; kid: KidIndex; x: number; z: number }
  | { type: 'tickle'; seat: Seat; x: number; z: number }
  | { type: 'enter'; guests: number }
  | { type: 'home'; x: number; z: number }
  | { type: 'light'; lantern: number }
  | { type: 'flash'; x: number; z: number }
  | { type: 'flick'; seat: Seat }                      // choose: another part is shown
  | { type: 'lock'; seat: Seat }                       // choose: that part is taken
  /** Cells of the castle fly: `cells` were hit, `falls` lost what held them. d = where the push goes. big = slow motion. */
  | { type: 'smash'; by: Seat | 'body' | 'crumble'; cells: number[]; falls: number[]; x: number; y: number; z: number; dx: number; dz: number; power: number; big: boolean }
  | { type: 'dash'; seat: Seat; move: boolean }        // A in the smash: a burst of speed, and that seat's move when it is ready
  | { type: 'land'; x: number; z: number }             // the stomp comes down
  | { type: 'climb'; rider: number }                   // a visitor is (back) on the creature
  | { type: 'tumble'; rider: number }                  // a visitor bounces off, laughing
  | { type: 'star'; n: number }                        // party: one more star, n = 1..5
  | { type: 'alive' };                                 // the creature wakes up

// ---- what each part exports ---------------------------------------------------
/** sim/index.ts */
export interface Sim { readonly state: GameState; step(inputs: Inputs): GameEvent[] }
/** `helper` false: the wolf stays away while both children play. */
export type CreateSim = (seed: number, present: Present, helper?: boolean) => Sim;
/** sim/bot.ts: plays any seat reasonably, for demos, captures and tests. */
export type BotInputs = (state: GameState, present: Present) => Inputs;

/** view/index.ts. Owns the canvas, the renderer and everything three.js. */
export interface View {
  renderJoin(seats: readonly JoinSeat[], go: number, dt: number): void;
  renderGame(state: GameState, events: GameEvent[], dt: number, paused: boolean): void;
  resize(width: number, height: number): void;
  setQuality(pixelRatio: number, shadows: boolean): void;
  stats(): Record<string, number>;
}
export type CreateView = (canvas: HTMLCanvasElement) => View;
/** audio.ts, on top of shared/web/audio. Silent until unlock(). */
export interface GameAudio {
  unlock(): void;
  setMuted(on: boolean): void;
  join(seat: Seat): void;
  update(state: GameState | null, events: GameEvent[], paused: boolean): void; // null = join screen
}
export type CreateAudio = () => GameAudio;
