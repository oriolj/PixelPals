/**
 * The contract between the parts of Treasure Mine. Pure types and constants: no three.js, no DOM.
 * sim/ writes GameState; view/ and audio.ts only read it.
 *
 * DIG WORLD: a 2D side-on slice, in CELLS. x grows right (0..COLS), y grows DOWN (0..ROWS).
 * Cell (c, r) fills x c..c+1, y r..r+1, and is grid[r * COLS + c]. One cell = 2x2 blocks on screen, 2 deep:
 * a kit world position is (x * CELL, -y * CELL). Bodies are x = centre, y = FEET.
 * Six small floors are stacked (`depth` 0..5), two for each of the three looks: depth d is rows d*STRIDE .. d*STRIDE + DEPTH_ROWS - 1, then one row of floor
 * (bedrock) with a 2-cell gate in the middle. Row 0 is right under the grass. One floor fills the screen exactly, so the
 * camera never moves while digging, nobody can get lost, and the children stay big: do not make floors larger.
 *
 * RIDE WORLD: unrolled. s = blocks travelled, x = -1..1 across the trough. The view bends it with segments.
 */
export const TICK = 1 / 60;
export const CELL = 2;
export const COLS = 12;
export const DEPTHS = 6;
/** Roots, mushrooms, crystals: which look a depth has. Animals, fossils and music go by look. */
export const LOOKS = 3;
export const lookOf = (depth: number): 0 | 1 | 2 => Math.max(0, Math.min(LOOKS - 1, Math.floor(depth / 2))) as 0 | 1 | 2;
export const DEPTH_ROWS = 6;
export const STRIDE = DEPTH_ROWS + 1;
export const ROWS = DEPTHS * STRIDE;
/** The gate's two columns, in the floor row of each depth. */
export const GATE_COLS = [5, 6] as const;
/** Lamps on the gate: one for each vein that is safe in the cart and each animal awake. Bones and barrels are extra: when
 * the gate opens, whatever is still hidden jumps out by itself. */
export const LAMPS = 12;
export const hasAnimals = (depth: number): boolean => depth % 2 === 0;
/** Cells around the cart that the big lamp shines through rock. */
export const LAMP_RADIUS = 2.6;

export type Seat = 0 | 1 | 2;      // 0 grown-up, 1 blue child, 2 orange child
export type KidIndex = 0 | 1;      // seat - 1
export const KIDS: readonly KidIndex[] = [0, 1];
export type Present = [boolean, boolean, boolean];

export interface SeatInput { x: number; y: number; a: boolean; aPressed: boolean; startPressed: boolean; /** 1, or more for a quick character. */ pace?: number }
/** x right +, y DOWN +. null = no device: a helper (the bot) plays it once `present` is false. */
export type Inputs = [SeatInput | null, SeatInput | null, SeatInput | null];

export type Phase =
  | 'dig'      // in depth `depth`
  | 'descend'  // the gate is open, everybody rides the lift down (DESCEND_SECONDS, no input)
  | 'ride'
  | 'room'     // the giant crown
  | 'party';
export const DESCEND_SECONDS = 3.2;
/** The party's music, and the dance on top of it. */
export const PARTY_BPM = 128;

/** Values of grid[]. Dirt and stone can be dug; bedrock never; water and open are free to move in. */
export const OPEN = 0, DIRT = 1, STONE = 2, BEDROCK = 3, WATER = 4;
export type Cell = 0 | 1 | 2 | 3 | 4;

/** Every mineral has its own shape, sound and reaction. A geode comes out as two halves, one for each child. */
export const MINERALS = ['gold', 'ruby', 'emerald', 'amber', 'diamond', 'moonstone', 'geode', 'crystal', 'rainbow'] as const;
export type GemKind = (typeof MINERALS)[number];
/** These glow: they are seen through the rock from the start, and light the dark around them. */
export const GLOWS: readonly GemKind[] = ['moonstone', 'rainbow'];
/** What each floor hides: the rarer and prettier, the deeper. */
export const VEINS: readonly (readonly GemKind[])[] = [
  ['gold', 'gold', 'gold', 'ruby', 'ruby', 'emerald', 'emerald', 'amber', 'amber', 'amber'],
  ['gold', 'gold', 'ruby', 'ruby', 'emerald', 'emerald', 'amber', 'amber', 'amber', 'geode', 'geode', 'moonstone'],
  ['gold', 'ruby', 'emerald', 'diamond', 'diamond', 'moonstone', 'moonstone', 'geode', 'geode', 'geode'],
  ['gold', 'ruby', 'emerald', 'amber', 'diamond', 'diamond', 'moonstone', 'moonstone', 'moonstone', 'geode', 'geode', 'geode'],
  ['ruby', 'diamond', 'diamond', 'moonstone', 'geode', 'geode', 'crystal', 'crystal', 'crystal', 'rainbow'],
  ['emerald', 'diamond', 'diamond', 'moonstone', 'moonstone', 'geode', 'crystal', 'crystal', 'crystal', 'crystal', 'rainbow', 'rainbow'],
];
export const veinsOn = (depth: number): number => VEINS[depth].length;

/** The six fossils, one per floor, each in four pieces. Whole = it comes alive. All our own creatures. */
export type BoneKind = 'skull' | 'ribs' | 'tail' | 'foot' | 'shell' | 'wing' | 'sail' | 'horns' | 'egg' | 'neck';
export type Creature = 'curl' | 'runner' | 'flapper' | 'sail' | 'nester' | 'longneck';
export interface FossilPlan { creature: Creature; pieces: readonly [BoneKind, BoneKind, BoneKind, BoneKind] }
export const FOSSILS: readonly FossilPlan[] = [
  { creature: 'curl', pieces: ['shell', 'skull', 'foot', 'tail'] },
  { creature: 'runner', pieces: ['skull', 'ribs', 'foot', 'tail'] },
  { creature: 'flapper', pieces: ['skull', 'wing', 'wing', 'ribs'] },
  { creature: 'sail', pieces: ['skull', 'sail', 'ribs', 'tail'] },
  { creature: 'nester', pieces: ['skull', 'horns', 'ribs', 'egg'] },
  { creature: 'longneck', pieces: ['skull', 'neck', 'ribs', 'tail'] },
];
export const PIECES = 4;

/** A blast opens every cell whose centre is this near (three by three: 6 x 6 blocks), and lights the barrels a little farther. */
export const BLAST = { radius: 1.5, chain: 3.05, body: 2.5 } as const;
export type AnimalKind = 'chicken' | 'sheep' | 'wolf';
/** By look: both children get the same kind. */
export const ANIMALS: readonly AnimalKind[] = ['chicken', 'sheep', 'wolf'];

/** Something hidden inside a dirt or stone cell. */
export interface Find {
  id: number; depth: number; c: number; r: number;
  kind: 'vein' | 'animal' | 'bone';
  gem: GemKind;          // vein only
  piece: number;         // bone only: which of its fossil's four pieces
  kid: KidIndex;         // animal only: whose it is
  lit: boolean;          // the lamp has shone on it: it sparkles through the rock from now on
  out: boolean;          // dug out
}
/**
 * A fizz barrel asleep in the rock. It is always in view. Any stroke on it lights the fuse; then it blinks, and goes off:
 * a wide hole, two pairs of gems (one of each pair per child), and every find around it jumps out. Finds are never lost.
 */
export interface Barrel {
  id: number; depth: number; c: number; r: number;
  gems: readonly [GemKind, GemKind];
  state: 'asleep' | 'lit' | 'gone';
  fuse: number; span: number; // seconds left, and how long this fuse was
  by: Seat | null;            // who lit it, or whose blast did
  chain: number;              // how many barrels went off before it in the same chain
}
/** A gem that came out of a vein or a barrel. Draw it at x, y (its centre). */
export interface Gem {
  id: number; gem: GemKind; kid: KidIndex; depth: number;
  extra: boolean;        // from a barrel: lights no lamp
  state: 'fly' | 'carried' | 'hop' | 'banked'; // to its child, on their head, into the cart, in the cart (do not draw singly)
  x: number; y: number;
}
export interface Animal {
  id: number; kind: AnimalKind; kid: KidIndex; depth: number;
  awake: boolean; wokeAt: number; // state.time
  x: number; y: number; facing: 1 | -1; speed: number; // once awake they follow their child, never through rock
}
export interface Kid {
  x: number; y: number; vx: number; vy: number;
  facing: 1 | -1;
  dir: { x: -1 | 0 | 1; y: -1 | 0 | 1 };  // where the pick points
  onGround: boolean; swimming: boolean;
  balloon: number;       // 0..1 inflated: going up, or a soft landing on a long fall
  swing: number;         // 1 right after a pick stroke, decays to 0 in about 0.25 s
  whack: number;         // 1 right after a big whack, decays in about 0.45 s
  carried: number;       // gems on the head
  tumble: number;        // 1 when a blast rolls them over, decays in about 0.9 s; they can still do everything
  soot: number;          // 1 = black all over, decays in about 4 s
}
export interface Cart {
  x: number; y: number;  // centre x, wheels y, like a body
  dir: { x: -1 | 0 | 1; y: -1 | 0 | 1 }; // rolling direction, 0,0 = standing
  facing: 1 | -1;
  speed: number;         // cells per second
  combo: number;         // rails laid on the beat in a row
  work: number;          // 1 right after laying or drilling, decays
  wheel: number;         // cells rolled in all: turns the wheels
  tumble: number; soot: number; // as the children's: the cart hops
}
export type CaveKind = 'burrow' | 'mushrooms' | 'lake' | 'crystals' | 'kingdom';
/** A natural hollow (open or water cells, closed until somebody digs in). Decorate it; `found` = light it up. */
export interface Cave { kind: CaveKind; depth: number; c: number; r: number; w: number; h: number; found: boolean; foundAt: number }

/** The friendly mole that helps when finds stay hidden. */
export interface Mole { active: boolean; x: number; y: number; t: number } // t = seconds since it popped up

export type Zone = 'burrow' | 'mushrooms' | 'lake' | 'crystals' | 'kingdom' | 'sky';
export interface RideSegment { s: number; length: number; zone: Zone; curve: number; slope: number } // radians per block (+ = right), rise per block (+ = up)
/** The cart passes `s` with x < 0 = left, else right. Until chosen, the segments after it are the left option. */
export interface RideFork { s: number; left: Zone; right: Zone; chosen: 0 | -1 | 1 }
export interface RideGem { id: number; s: number; kid: KidIndex; gem: GemKind; h: number; state: 'ahead' | 'grabbed' | 'netted'; at: number } // blue's hang on the left wall, orange's on the right, h blocks up; at = state.time
export interface RideThing { id: number; type: 'star' | 'bumper'; s: number; x: number; hit: number } // -1 or state.time; bumper = a bouncy mushroom
export interface Ride {
  length: number;
  s: number; speed: number;      // blocks, blocks per second
  x: number; vx: number;
  lean: number;                  // -1..1, the grown-up's stick, smoothed
  tilt: number;                  // -1..1, signed: riding on two wheels
  hop: number;                   // blocks above the rails after a bumper or a crest
  segments: RideSegment[]; forks: RideFork[]; gems: RideGem[]; things: RideThing[];
  reach: [number, number];       // 1 right after that child's A, decays
}

/** The crown, top row first. '.' empty, others see CROWN_BLOCK (G = a golden brick). The left half is blue's, the right half orange's, the middle column the grown-up's. */
export const CROWN = [
  '......H......',
  'M.....G.....M',
  'G....GGG....G',
  'GG...GDG...GG',
  'GGG.GGMGG.GGG',
  'GGGGGGGGGGGGG',
  'GRGEGRDRGEGRG',
  'GGGGGGGGGGGGG',
  'DAMECDHDCEMAD',
] as const;
export const CROWN_BLOCK: Record<string, GemKind> = { G: 'gold', R: 'ruby', E: 'emerald', D: 'diamond', A: 'amber', M: 'moonstone', C: 'crystal', H: 'rainbow' };
export interface CrownCell { col: number; row: number; block: GemKind; at: number } // at = state.time it was thrown (lands CROWN_FLIGHT later), -1 = not yet
export const CROWN_FLIGHT = 0.4;
export interface Room { cells: [CrownCell[], CrownCell[], CrownCell[]] } // by seat, in the order they are filled (bottom up)

export interface GameState {
  seed: number; time: number;
  present: Present;              // false = a helper plays it. main.ts sets it every frame
  helper: boolean;               // may the mole come? (the switch on the join screen)
  phase: Phase; phaseTime: number;
  depth: number;                 // 0..DEPTHS - 1
  grid: Uint8Array;              // compare with your own copy to see what changed
  damage: Uint8Array;            // strokes taken by each cell (cracks); it breaks at TOUGHNESS
  rails: Uint8Array;             // bits: 1 left, 2 right, 4 up, 8 down: where the track in this cell connects. 0 = none
  caves: Cave[]; finds: Find[]; barrels: Barrel[]; gems: Gem[]; animals: Animal[];
  bones: boolean[][];            // by depth: which of its fossil's four pieces are found (all = it comes alive)
  slow: number;                  // seconds of slow motion left after a blast: the sim moves every third tick, or on a press
  between: number;               // 0..1, how far the slow clock is towards the next move: draw bodies at x + vx * TICK * between
  kids: [Kid, Kid];
  cart: Cart;
  mole: Mole;
  banked: [number, number];      // gems in the cart per child, always from equal veins
  lamps: number;                 // lit on this depth's gate, 0..LAMPS
  gateOpen: number;              // 0..1
  ride: Ride;
  room: Room;
  stars: number;
  done: boolean;                 // the party is over: back to the join screen
}
export const TOUGHNESS: Record<number, number> = { [DIRT]: 3, [STONE]: 4 };

export type Who = Seat | 'mole' | 'blast';
export const wholeBones = (s: { bones: boolean[][] }, depth: number): boolean => s.bones[depth].every(Boolean);
export type GameEvent =
  | { type: 'hit'; who: Who; c: number; r: number; cell: Cell }          // a stroke that did not break it yet
  | { type: 'dig'; who: Who; c: number; r: number; cell: Cell }          // the cell broke
  | { type: 'clonk'; kid: KidIndex; c: number; r: number }               // bedrock: sparks, a funny sound
  | { type: 'whack'; kid: KidIndex; x: number; y: number }
  | { type: 'jump'; kid: KidIndex } | { type: 'land'; kid: KidIndex; x: number; y: number }
  | { type: 'balloon'; kid: KidIndex } | { type: 'splash'; kid: KidIndex; x: number; y: number }
  | { type: 'reveal'; id: number; x: number; y: number }                 // the lamp finds something
  | { type: 'vein'; gem: GemKind; x: number; y: number }                 // two gems jump out
  | { type: 'pickup'; kid: KidIndex; x: number; y: number }              // lands on the child's head
  | { type: 'bank'; kid: KidIndex; gem: GemKind; x: number; y: number }  // into the cart
  | { type: 'wake'; kid: KidIndex; animal: AnimalKind; x: number; y: number }
  | { type: 'bone'; depth: number; piece: number; bone: BoneKind; count: number; x: number; y: number } // count 4 = the fossil is whole
  | { type: 'fuse'; id: number; by: Seat; x: number; y: number; seconds: number; chain: number } // a barrel wakes up and blinks
  | { type: 'boom'; id: number; by: Seat; x: number; y: number; chain: number; broken: number }  // its cells follow as 'dig' by 'blast'
  | { type: 'tumble'; seat: Seat; x: number; y: number }                 // rolled over by a blast: sooty and fine
  | { type: 'cave'; kind: CaveKind; x: number; y: number }
  | { type: 'rail'; c: number; r: number; perfect: boolean; combo: number }
  | { type: 'bell' }                                                     // the grown-up's A with nothing to do
  | { type: 'cartBump' }
  | { type: 'mole'; x: number; y: number }
  | { type: 'lamp'; count: number }                                      // one more lamp on the gate
  | { type: 'gate' }
  | { type: 'phase'; phase: Phase; depth: number }
  | { type: 'reach'; kid: KidIndex }                                     // a grab at nothing
  | { type: 'grab'; kid: KidIndex; gem: GemKind; s: number }
  | { type: 'net'; kid: KidIndex; gem: GemKind; s: number }
  | { type: 'star'; s: number; x: number } | { type: 'bumper'; s: number; x: number }
  | { type: 'fork'; side: -1 | 1; zone: Zone }
  | { type: 'crest' }                                                    // wheee: over the top of a slope
  | { type: 'place'; seat: Seat; index: number; block: GemKind }         // thrown at the crown
  | { type: 'crown' }                                                    // it is complete
  | { type: 'pop'; seat: Seat };                                         // a press at the party: confetti

// ---- what each part exports ------------------------------------------------
/** sim/index.ts: createSim(seed, present, helper), startAt(seed, present, phase, depth, helper). sim/bot.ts: botInput(state, seat). */
export interface Sim {
  readonly state: GameState;
  /** Advance exactly one TICK. Returns this tick's events (a fresh array). */
  step(inputs: Inputs): GameEvent[];
}

export interface JoinSeat { joined: boolean; device: 'pad' | 'keys' | 'demo' | null; pressed: boolean }
/** view/index.ts exports createView(canvas): View. */
export interface View {
  renderJoin(seats: [JoinSeat, JoinSeat, JoinSeat], go: number, dt: number): void;
  renderGame(state: GameState, events: GameEvent[], dt: number, paused: boolean): void;
  resize(width: number, height: number): void;
  setQuality(pixelRatio: number, shadows: boolean): void;
  stats(): Record<string, number>;
}
/** audio.ts exports createAudio, createAudioOn(synth), audioCues, MUSIC_LEVEL. */
export interface GameAudio {
  unlock(): void;
  setMuted(on: boolean): void;
  join(seat: Seat): void;
  update(state: GameState | null, events: GameEvent[], paused: boolean): void; // null = join screen
}
