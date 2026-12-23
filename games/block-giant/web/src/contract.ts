/**
 * The contract between the parts of Block Giant: types, constants and tiny pure helpers.
 * No three.js, no DOM. sim/ writes GameState, view/ and audio.ts only read it.
 *
 * World: 1 unit = 1 block. The road runs along +z towards the camera; `s` is the distance
 * walked, so the giant stands at (x, 0, s). x is to the right ON SCREEN. The giant faces +z
 * when yaw is 0 and +x when yaw is PI/2 (some jobs are beside the road).
 * Kid 0 (blue) owns the leg, the side and the half face at x < 0, kid 1 (orange) at x > 0.
 */
export const TICK = 1 / 60;
export type Seat = 0 | 1 | 2;     // 0 grown-up, 1 blue, 2 orange
export type KidIndex = 0 | 1;     // seat - 1
export const KIDS: readonly KidIndex[] = [0, 1];
/** Who is playing, by seat. */
export type Present = [boolean, boolean, boolean];

/** One seat's input for one tick. `aPressed` is the edge (true for one tick). */
export interface SeatInput { x: number; y: number; a: boolean; aPressed: boolean; startPressed: boolean }
/** x right +, y DOWN + (like pads). null = nobody in the seat: the game plays that part. */
export type Inputs = [SeatInput | null, SeatInput | null, SeatInput | null];

export type Phase =
  | 'build'   // the workshop
  | 'stand'   // the giant opens its eyes and stands up (STAND_SECONDS, no input needed)
  | 'walk'    // on the road to the next job, or to the town
  | 'task'    // doing job `tasks[leg]`
  | 'dance'   // the town square (DANCE_SECONDS)
  | 'sleep';  // under the stars; `done` after a press or by itself

// ---- building --------------------------------------------------------------
export const STYLES = ['wood', 'stone', 'gold', 'ice', 'candy'] as const;
export type Style = (typeof STYLES)[number];
/**
 * What each kid builds, in this order: 13 chunks each, mirrored. The face goes on the head
 * wherever the head is (still on the crane is fine).
 */
export const SLOTS = [
  'foot', 'shin', 'knee', 'thigh', 'hip',
  'belly', 'ribs', 'chest', 'shoulder',
  'jaw', 'cheek', 'eye', 'brow',
] as const;
export type Slot = (typeof SLOTS)[number];
/** The grown-up's heavy pieces, in this order. */
export const PIECES = ['head', 'heart', 'armL', 'armR'] as const; // armL is at x < 0
export type Piece = (typeof PIECES)[number];
/** Where a piece belongs: its centre, seen from the front (x, y in blocks, giant standing at 0). */
export const SOCKETS: Record<Piece, { x: number; y: number }> = {
  head: { x: 0, y: 14.5 }, heart: { x: 0, y: 9.5 }, armL: { x: -5, y: 9 }, armR: { x: 5, y: 9 },
};
/** The crane: hook limits, and the cable from the hook to the piece's centre. */
export const CRANE = { minX: -10, maxX: 10, minY: 11, maxY: 21, cable: 4, startX: 0, startY: 21 };

export interface Builder {
  x: number;                 // -1..1 along the kid's own five crates (crate i at -1 + i / 2), left to right
  crate: number;             // the nearest crate 0..4 = STYLES index: what A takes
  placed: Style[];           // chunk i went to SLOTS[i]; done at SLOTS.length
  toss: number;              // 0..1, 1 right after a toss, decays in 0.3 s (the throwing pose)
}
export interface Crane {
  x: number; y: number;      // the hook
  swing: number;             // radians; the piece hangs at (x + sin(swing) * cable, y - cos(swing) * cable)
  piece: number;             // index into PIECES of what hangs now; PIECES.length = all done
  fitted: number;            // seconds since the last piece was fitted (large at first)
  /** seconds since a wrong drop, the piece bounces back up; -1 = no bounce */
  bounce: number;
}

// ---- the giant -------------------------------------------------------------
/** Hand space: aim x -1..1 (screen left..right), y -1 (near the ground) .. 1 (above the head). */
export const HAND = { x: 7, y0: 8.5, y: 7, z: 5 };
/** Where the hand is for an aim, relative to the giant's feet, before its yaw. */
export const handPoint = (x: number, y: number): { x: number; y: number; z: number } =>
  ({ x: x * HAND.x, y: HAND.y0 + y * HAND.y, z: HAND.z });

export interface Leg {
  /** 0 on the ground; runs 0..1 through one lift-and-stomp (highest at 0.5, lands at 1, then 0 again). */
  swing: number;
  nx: number; ny: number;    // the kid's stick, smoothed: where the foot points / kicks (-1..1)
  stomps: number;            // landed so far
  since: number;             // seconds since it last landed (large at first)
  auto: boolean;             // the leg moves by itself (nobody in the seat, or a long pause)
}
export interface Giant {
  s: number; x: number;      // position on the road
  yaw: number;               // eased
  speed: number;             // forward units per second right now
  lean: number;              // -1..1 sideways, + = to the right on screen; |1| = sits down
  hop: number;               // height above the ground (both legs together)
  sit: number;               // seconds left on its bottom, 0 = standing. SIT_SECONDS at the bump
  legs: [Leg, Leg];
  aim: { x: number; y: number }; // where the hands point, eased; the hand on that side reaches
  grip: number;              // 0..1, 1 right after the grown-up's A, decays in 0.25 s (hand closes)
  groove: number;            // 0..1: how nicely the two legs alternate; the music grows with it
}

// ---- the road --------------------------------------------------------------
export const TASK_COUNT = 4;
export const SEGMENT = 60;
/** Station i of TASK_COUNT; index TASK_COUNT = the town square. */
export const stationS = (i: number): number => SEGMENT * (i + 1);
export const ROAD_END = stationS(TASK_COUNT);
/** The road's gentle curve; flat (0) around every station. The giant walks at roadX(s) + a nudge of up to NUDGE. */
export const NUDGE = 3;
export function roadX(s: number): number {
  const k = Math.max(0, Math.min(1, ((((s % SEGMENT) + SEGMENT) % SEGMENT) - 24) / 28));
  return s < 0 || s > ROAD_END ? 0 : Math.sin(k * Math.PI * 2) * 2.5 * (Math.floor(s / SEGMENT) % 2 ? -1 : 1);
}
/** Flowers that open under a kid's stomps: PADS per kid per segment, the same for both. */
export const PADS = 5;
export interface Pad { id: number; kid: KidIndex; s: number; x: number; open: number } // open = state.time it bloomed, -1 = closed
/** Lamps for the grown-up's hands, LAMPS per segment. Reach with the aim near (ax, ay) and press A. */
export const LAMPS = 3;
/** In reach while the giant's s is within [lamp.s - LAMP_REACH, lamp.s]. World place: handPoint(ax, ay) at s = lamp.s, on roadX(lamp.s). */
export const LAMP_REACH = 8;
export interface Lamp { id: number; s: number; ax: number; ay: number; lit: number } // lit = state.time it was touched (or passed), -1 = waiting
export interface Puddle { id: number; s: number; x: number; r: number }

// ---- jobs ------------------------------------------------------------------
export const TASKS = ['bridge', 'sun', 'whale', 'volcano', 'forest', 'catch'] as const;
export type Task = (typeof TASKS)[number];
export type HandKind = 'grab' | 'put' | 'pat' | 'catch';
export interface HandTarget { kind: HandKind; x: number; y: number; sway?: number } // sway: it drifts this far in x
/** One part of a job. It ends when everything it asks for is done (or `secs` have passed). */
export interface Step {
  id: string;
  /** Stomps wanted from each kid. */
  legs?: readonly [number, number];
  /** One after the other, for the grown-up. Hands and legs work at the same time. */
  hands?: readonly HandTarget[];
  /** Walk this far (the ordinary walking, balance included). */
  walk?: number;
  /** Just watch for this long; presses still wiggle the giant. */
  secs?: number;
  yaw?: number;              // which way the giant turns for it (default 0)
}
const SIDE = Math.PI / 2;
/** The ball flies for this long; a press within CATCH_WINDOW of the end, aimed near the target, catches it. */
export const FLIGHT = 2.6;
export const CATCH_WINDOW = 0.5;
export const JOBS: Record<Task, readonly Step[]> = {
  bridge: [ // kneel over the river (from s + 5 to s + 12), the block people cross over the giant's back
    { id: 'kneel', legs: [4, 4], hands: [{ kind: 'put', x: -0.6, y: -0.75 }, { kind: 'put', x: 0.6, y: -0.75 }] },
    { id: 'cross', secs: 9 },
    { id: 'rise', legs: [3, 3] },
    { id: 'wade', walk: 16 },
  ],
  sun: [ // the sun fell into a bush; it is dark until it is back up
    { id: 'find', legs: [4, 4], hands: [{ kind: 'grab', x: 0.55, y: -0.7 }] },
    { id: 'lift', legs: [6, 6], hands: [{ kind: 'put', x: 0, y: 0.95, sway: 0.5 }] },
    { id: 'shine', secs: 4 },
  ],
  whale: [ // a small whale in a pond that is far too small; the sea is beside the road, 18 further on
    { id: 'hug', legs: [4, 4], hands: [{ kind: 'grab', x: -0.45, y: -0.7 }, { kind: 'grab', x: 0.45, y: -0.7 }] },
    { id: 'carry', walk: 18 },
    { id: 'splash', legs: [3, 3], hands: [{ kind: 'put', x: 0, y: -0.6, sway: 0.4 }], yaw: SIDE },
    { id: 'leap', secs: 5, yaw: SIDE },
  ],
  volcano: [ // a baby volcano that cannot sleep, beside the road
    { id: 'rock', legs: [6, 6], hands: [{ kind: 'pat', x: -0.35, y: -0.4 }, { kind: 'pat', x: 0.35, y: -0.4 }, { kind: 'pat', x: 0, y: -0.3 }], yaw: SIDE },
    { id: 'tuck', legs: [4, 4], hands: [{ kind: 'grab', x: 0.7, y: 0.75, sway: 0.2 }, { kind: 'put', x: 0, y: -0.25 }], yaw: SIDE },
    { id: 'snooze', secs: 4.5, yaw: SIDE },
  ],
  forest: [ // thirsty trees: a rain cloud over them, and each kid stomps their own side tall
    { id: 'cloud', legs: [4, 4], hands: [{ kind: 'grab', x: -0.6, y: 0.8, sway: 0.25 }] },
    { id: 'rain', legs: [7, 7], hands: [{ kind: 'put', x: -0.75, y: 0.4 }, { kind: 'put', x: 0.75, y: 0.4 }] },
    { id: 'bloom', secs: 4 },
  ],
  catch: [ // another giant, beside the road at x + 24, throws a ball; the kids kick it back in turns
    { id: 'throw', hands: [{ kind: 'catch', x: -0.4, y: 0.2 }], yaw: SIDE }, { id: 'kick', legs: [1, 0], yaw: SIDE },
    { id: 'throw', hands: [{ kind: 'catch', x: 0.4, y: 0.6 }], yaw: SIDE }, { id: 'kick', legs: [0, 1], yaw: SIDE },
    { id: 'throw', hands: [{ kind: 'catch', x: -0.3, y: 0.9 }], yaw: SIDE }, { id: 'kick', legs: [1, 0], yaw: SIDE },
    { id: 'throw', hands: [{ kind: 'catch', x: 0.3, y: 0 }], yaw: SIDE }, { id: 'kick', legs: [0, 1], yaw: SIDE },
    { id: 'wave', secs: 4, yaw: SIDE },
  ],
};

/** Where the current job is. Meaningful in phase 'task' (otherwise the last values). */
export interface Job {
  step: number;              // index into JOBS[task]
  t: number;                 // seconds in this step
  legs: [number, number];    // stomps that counted in this step, capped at what it asks
  hand: number;              // hand targets done in this step
  /** Where the hand should go now, drift included; null = nothing to reach. */
  target: HandTarget | null;
  handAt: number;            // seconds since the last target was done (large at first)
  startS: number;            // giant.s when the step began (for 'walk')
  caught: boolean;           // the last 'throw' ended in the hands (else it bonked off the head, just as good)
}

// ---- timings ---------------------------------------------------------------
export const STAND_SECONDS = 6;
export const SIT_SECONDS = 2.8;
export const STOMP_SECONDS = 0.36;
export const DANCE_SECONDS = 28;
export const DANCE_BPM = 120;
export const WALK_BPM = 112;     // about one step per beat
/** Seconds of 'sleep' before a press may end the run, and when it ends by itself. */
export const SLEEP = { free: 9, end: 40 };

export interface GameState {
  seed: number;
  time: number;              // seconds since the run began
  phase: Phase;
  phaseTime: number;
  present: Present;          // from the inputs, every tick
  tasks: Task[];             // TASK_COUNT different ones, in order
  leg: number;               // which segment / station: 0..TASK_COUNT (= the town)
  builders: [Builder, Builder];
  crane: Crane;
  giant: Giant;
  pads: Pad[]; lamps: Lamp[]; puddles: Puddle[]; // the whole road, sorted by s
  job: Job;
  stars: [number, number];   // stars each kid put in the night sky (phase 'sleep'), at most 12
  done: boolean;             // back to the join screen
}

/** One-shot things that happened in a tick, for effects and sound. */
export type GameEvent =
  | { type: 'phase'; phase: Phase; leg: number }
  // building
  | { type: 'toss'; kid: KidIndex; slot: number; style: Style }     // a chunk flies to SLOTS[slot] (about 0.45 s)
  | { type: 'extra'; kid: KidIndex; style: Style }                  // A when the half is finished: confetti
  | { type: 'halfDone'; kid: KidIndex }
  | { type: 'fit'; piece: Piece }
  | { type: 'miss' }                                                // the piece bounces back, or a hand closes on air
  // the giant
  | { type: 'lift'; kid: KidIndex }                                 // the leg goes up (the same tick as the press)
  | { type: 'tap'; kid: KidIndex }                                  // a press while it is already up: a little clack
  | { type: 'stomp'; kid: KidIndex; stride: 'long' | 'short'; x: number; s: number }
  | { type: 'jump' } | { type: 'jumpLand'; x: number; s: number }   // both legs at once
  | { type: 'sit'; x: number; s: number } | { type: 'getUp' }
  | { type: 'bloom'; kid: KidIndex; x: number; s: number }
  | { type: 'lamp'; x: number; y: number; s: number; missed: boolean } // missed: it lit by itself as we passed
  | { type: 'splash'; kid: KidIndex; x: number; s: number }
  // jobs
  | { type: 'count'; kid: KidIndex; n: number; of: number }         // a stomp that helped the job
  | { type: 'hand'; kind: HandKind; task: Task; index: number }     // a hand target done
  | { type: 'throw' } | { type: 'caught' } | { type: 'bonk' } | { type: 'kick'; kid: KidIndex }
  | { type: 'step'; task: Task; step: number }                      // a new part begins
  | { type: 'taskDone'; task: Task }
  // the end
  | { type: 'star'; kid: KidIndex; n: number }
  | { type: 'hum' };                                                // the grown-up's A while it sleeps

// ---- what each part exports ------------------------------------------------
/** sim/index.ts: createSim, and startAt for the demo screens. */
export interface Sim {
  readonly state: GameState;
  /** Advance exactly one TICK. Returns this tick's events (a fresh array). */
  step(inputs: Inputs): GameEvent[];
}
export type CreateSim = (seed: number, present: Present) => Sim;
/** Demo screens: a phase, or a job (then that job is the first one and the giant stands at its station). */
export type Screen = Phase | Task;
export type StartAt = (seed: number, present: Present, screen: Screen) => Sim;
/** sim/bot.ts: plays any seat reasonably; null for an empty seat. */
export type BotInputs = (state: GameState, present: Present) => Inputs;

/** What the join screen shows, per seat. */
export interface JoinSeat { joined: boolean; device: 'pad' | 'keys' | 'demo' | null; pressed: boolean }
/** view/index.ts. Owns the canvas, the renderer and everything three.js. */
export interface View {
  renderJoin(seats: [JoinSeat, JoinSeat, JoinSeat], go: number, dt: number): void;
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
  update(state: GameState | null, events: GameEvent[], paused: boolean): void; // null = the join screen
}
export type CreateAudio = () => GameAudio;
