/**
 * The contract between the parts of Giant Snowball. Pure types and constants:
 * no three.js, no DOM. sim/ writes GameState, view/ and audio.ts only read it.
 *
 * World: the hill is UNROLLED. `s` = metres travelled downhill (grows), `x` =
 * metres across (-HALF_WIDTH left .. +HALF_WIDTH right, as seen on screen),
 * `h` = metres above the snow. The view bends and tilts this into a mountain;
 * the simulation never knows.
 */
export const HALF_WIDTH = 11;
export const TICK = 1 / 60;
export const ROUNDS = 3;
/** Metres per round (base, belly, head). About 60 s each. */
export const ROUND_LENGTH = 680;
export const RAMP_HEIGHT = 1.3;
export const BALL_R_START = 0.9;
export const BALL_R_MIN = 0.8;
export const BALL_R_MAX = 3.4;

export type Seat = 0 | 1 | 2; // 0 grown-up, 1 blue kid, 2 orange kid
export type KidIndex = 0 | 1; // seat - 1
export const KIDS: readonly KidIndex[] = [0, 1];
/** Who is playing, by seat. */
export type Present = [boolean, boolean, boolean];
export const SEAT_COLORS = ['#e8505b', '#3d8bff', '#ff9f1c'] as const;

/** One seat's input for one tick. `aPressed` is the edge (true for one tick). */
export interface SeatInput { x: number; y: number; a: boolean; aPressed: boolean; startPressed: boolean }
/** Screen convention: x right +, y DOWN + (like pads). null = nobody in the seat. */
export type Inputs = [SeatInput | null, SeatInput | null, SeatInput | null];

/** Seconds into 'arrive' when the ball lands on the pile, and when the phase ends. */
export const ARRIVE = { stackAt: 2.8, end: 4.2 };

/** The party's music, and the dance on top of it. */
export const PARTY_BPM = 126;

export type Phase =
  | 'roll'      // playing round `round`
  | 'arrive'    // the ball rolls onto the snowman and stacks itself (about 4 s, no input)
  | 'decorate'
  | 'party';

/** The order matters: seeded hills are dealt from it. */
export const ITEM_KINDS = ['carrot', 'hat', 'scarf', 'button', 'glasses', 'banana', 'flower', 'duck', 'star', 'mitten'] as const;
export type ItemKind = (typeof ITEM_KINDS)[number];

/** Everything lying on the hill. Sorted by `s` ascending in GameState.things.
 *  A ramp's `s` is its foot; the lip is at s + length, RAMP_HEIGHT up. Items move (the magnet
 *  pulls their `x`), so read positions every frame. */
export type Thing =
  | { id: number; type: 'snow'; s: number; x: number; r: number; taken: boolean }        // fresh snow heap: ball grows
  | { id: number; type: 'item'; s: number; x: number; h: number; kind: ItemKind; kid: KidIndex; taken: boolean }
  | { id: number; type: 'tree' | 'rock'; s: number; x: number; r: number; hit: number }   // hit = state.time of last bump, -1 never
  | { id: number; type: 'wall'; s: number; x: number; halfWidth: number; broken: boolean } // ice wall
  | { id: number; type: 'ramp'; s: number; x: number; halfWidth: number; length: number; kid: KidIndex }
  | { id: number; type: 'turbo'; s: number; x: number }                                 // whoever crosses it shoots ahead
  | { id: number; type: 'gate'; s: number; rung: [boolean, boolean]; bellX: [number, number]; open: number }; // open 0..1, spans the hill

export interface Ball {
  s: number; x: number; vs: number; vx: number;
  r: number;           // radius; it sits on the snow, centre height = r
  roll: number;        // total metres rolled (view: angle = roll / r)
  heave: number;       // 0..1, 1 right after a heave, decays
  heaveCooldown: number; // seconds left
  bump: number;        // 0..1, 1 right after a bump, decays (squash)
  turbo: number;       // 0..1, 1 right after a turbo pad, decays
}
export interface Sled {
  present: boolean;    // false when nobody holds the seat; main.ts sets it true when a kid joins mid-run
  s: number; x: number; h: number; vx: number; vh: number;
  airborne: boolean;
  spin: number;        // radians of somersault while airborne (0 on the ground)
  turbo: number;       // 0..1, 1 right after a turbo pad, decays
  wobble: number;      // 0..1, 1 right after bumping something, decays
  bag: ItemKind[];     // things this kid has collected, in order
}
/** A thing stuck on the snowman. u = angle around (radians, 0 = facing the camera
 *  when turn is 0; on screen it sits at u + turn, positive to the right), v = height 0 (ground) .. 1 (top of the head). */
export interface Stuck { kind: ItemKind; kid: KidIndex; u: number; v: number; at: number }
export interface Snowman {
  radii: number[];       // finished balls, bottom first (0..3 entries)
  turn: number;          // radians, the grown-up's turning
  stuck: Stuck[];
  cursor: [{ x: number; v: number }, { x: number; v: number }]; // x -1..1 across the visible side
}

export interface GameState {
  seed: number;
  time: number;          // seconds since the run began
  phase: Phase;
  phaseTime: number;     // seconds in this phase
  round: number;         // 0..2
  things: Thing[];       // this round only; replaced on every new round
  ball: Ball;
  sleds: [Sled, Sled];
  snowman: Snowman;
  stars: number;         // shared by everyone
  heaps: number;         // fresh snow the ball swallowed
  done: boolean;         // party finished and somebody pressed: go back to join
}

/** One-shot things that happened in a tick, for effects and sound. */
export type GameEvent =
  | { type: 'snow'; s: number; x: number; r: number }                  // ball swallowed fresh snow
  | { type: 'item'; kid: KidIndex; kind: ItemKind; s: number; x: number; h: number }
  | { type: 'bump'; what: 'tree' | 'rock' | 'wall' | 'edge'; who: 'ball' | KidIndex; s: number; x: number }
  | { type: 'heave' }
  | { type: 'wallBreak'; s: number; x: number }
  | { type: 'bell'; kid: KidIndex; s: number; x: number }
  | { type: 'gateOpen'; s: number }
  | { type: 'jump'; kid: KidIndex; ramp: boolean }                     // may repeat without a 'land' (a hop caught by a ramp)
  | { type: 'land'; kid: KidIndex; s: number; x: number }
  | { type: 'turbo'; who: 'ball' | KidIndex; s: number; x: number }
  | { type: 'twinJump'; s: number }                                    // both kids airborne off ramps together
  | { type: 'phase'; phase: Phase; round: number }
  | { type: 'stack'; index: number }                                   // ball `index` lands on the snowman
  | { type: 'stick'; kid: KidIndex; kind: ItemKind }
  | { type: 'emptyBag'; kid: KidIndex }                                // A with nothing left: a friendly poof
  | { type: 'alive' };                                                 // the snowman wakes up (party)

// ---- what each part exports ------------------------------------------------
/** sim/index.ts */
export interface Sim {
  readonly state: GameState;
  /** Advance exactly one TICK. Returns this tick's events (a fresh array). */
  step(inputs: Inputs): GameEvent[];
}
export type CreateSim = (seed: number, present: Present) => Sim;
/** sim/bot.ts: plays any seat reasonably, for demos, captures and tests. */
export type BotInputs = (state: GameState, present: Present) => Inputs;

/** What the join screen shows, per seat. */
export interface JoinSeat { joined: boolean; device: 'pad' | 'keys' | 'demo' | null; pressed: boolean }
/** view/index.ts. Owns the canvas, the renderer and everything three.js. */
export interface View {
  renderJoin(seats: [JoinSeat, JoinSeat, JoinSeat], go: number, dt: number): void; // go 0..1: "start" hold progress
  renderGame(state: GameState, events: GameEvent[], dt: number, paused: boolean): void;
  resize(width: number, height: number): void;
  setQuality(pixelRatio: number, shadows: boolean): void;
  stats(): { drawCalls: number; triangles: number };
  dispose(): void;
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
