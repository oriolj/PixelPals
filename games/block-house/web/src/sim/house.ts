/** The seeded building: a cabin, then a tower, then a castle around them. */
import { createRng, type Rng } from '@shared/rng.ts';
import type { Block, Cell, GameState, Part } from '../contract.ts';

type Style = GameState['style'];
const pick = <T>(rng: Rng, list: readonly T[]): T => list[Math.floor(rng() * list.length)];

const WALLS: readonly Block[] = ['planks', 'brick', 'white', 'sand', 'pink'];
const TRIMS: readonly Block[] = ['wood', 'cobble', 'white', 'stone'];
const ROOFS: readonly Block[] = ['red', 'blue', 'purple', 'orange', 'green'];
const FLAGS: readonly Block[] = ['yellow', 'pink', 'white', 'orange'];
const GIFTS: readonly Block[] = ['pink', 'yellow', 'white', 'red', 'purple', 'orange', 'lamp', 'blue'];

/** Collects cells; the first block put on a spot stays. */
class Plan {
  readonly cells: Cell[] = [];
  private readonly taken = new Set<string>();
  day = 0;
  free(x: number, y: number, z: number): boolean { return !this.taken.has(`${x},${y},${z}`); }
  add(part: Part, block: Block, x: number, y: number, z: number): void {
    if (!this.free(x, y, z)) return;
    this.taken.add(`${x},${y},${z}`);
    this.cells.push({ x, y, z, block, day: this.day, part });
  }
}

export function designHouse(seed: number): { plan: Cell[]; style: Style } {
  const rng = createRng(seed ^ 0x5eed);
  const wall = pick(rng, WALLS);
  const trim = pick(rng, TRIMS.filter((b) => b !== wall));
  const roof = pick(rng, ROOFS);
  const style: Style = { wall, trim, roof, flag: pick(rng, FLAGS.filter((b) => b !== roof)) };
  const p = new Plan();
  const high = rng() < 0.5 ? 3 : 4;
  const side = rng() < 0.5 ? 1 : -1;
  const tall = 9 + Math.floor(rng() * 3);
  cabin(p, style, high, pick(rng, ['gable', 'pyramid'] as const));
  p.day = 1;
  tower(p, style, side, tall, wall, rng() < 0.5);
  p.day = 2;
  castle(p, style, -side, high, tall, pick(rng, ['cobble', 'stone', wall] as const), rng() < 0.5);
  gifts(p, high);
  // Bottom up, so a load never hangs in the air for long.
  const plan = p.cells.map((c, i) => ({ c, i })).sort((a, b) => a.c.day - b.c.day || a.c.y - b.c.y || a.i - b.i).map(({ c }) => c);
  return { plan, style };
}

const box = function* (x0: number, x1: number, z0: number, z1: number): Generator<[number, number, boolean, boolean]> {
  for (let x = x0; x <= x1; x++) for (let z = z0; z <= z1; z++) {
    const ex = x === x0 || x === x1, ez = z === z0 || z === z1;
    yield [x, z, ex || ez, ex && ez];
  }
};
/** Blue builds the left half of every part, orange the right half. */
const half = (x: number, middle: number): Part => (x < middle ? 'kid0' : 'kid1');

function cabin(p: Plan, s: Style, high: number, top: 'gable' | 'pyramid'): void {
  const [x0, x1, z0, z1] = [-4, 3, -7, -2];
  for (const [x, z, edge, corner] of box(x0, x1, z0, z1)) {
    if (!edge) continue;
    for (let y = 0; y < high; y++) {
      const front = z === z1;
      if (front && (x === -1 || x === 0) && y < 2) continue; // the door
      const frame = front && (x === -2 || x === 1) && y < 3;
      if (corner || frame) { p.add('piece0', s.trim, x, y, z); continue; }
      const window = y === 1 && ((edge && !front && z !== z0 && (z === -4 || z === -5)) || (front && (x === -3 || x === 2)) || (z === z0 && (x === -3 || x === 2)));
      p.add(half(x, 0), front && y === 2 && (x === -1 || x === 0) ? 'lamp' : window ? 'glass' : s.wall, x, y, z);
    }
    p.add('piece1', s.trim, x, high, z);
  }
  for (let i = 0; i < 3; i++) {
    const y = high + 1 + i;
    const inset = top === 'pyramid' ? i : 0;
    for (let x = x0 + inset; x <= x1 - inset; x++) for (const z of [z0 + i, z1 - i]) p.add('piece2', s.roof, x, y, z);
    for (const x of [x0 + inset, x1 - inset]) for (let z = z0 + i + 1; z < z1 - i; z++) p.add('piece2', top === 'pyramid' ? s.roof : s.wall, x, y, z);
  }
  for (let y = high + 1; y < high + 5; y++) p.add('piece2', y === high + 4 ? 'black' : 'cobble', 2, y, -6);
}

/** A 4 x 4 tower next to the cabin. */
function tower(p: Plan, s: Style, side: number, tall: number, wall: Block, pointed: boolean): void {
  const x0 = side > 0 ? 4 : -8, x1 = x0 + 3, z0 = -7, z1 = -4;
  const middle = x0 + 2, belt = Math.floor(tall / 2);
  for (const [x, z, edge, corner] of box(x0, x1, z0, z1)) {
    if (!edge) continue;
    for (let y = 0; y < tall; y++) {
      if (corner && y < belt) p.add('piece0', s.trim, x, y, z);
      else if (y === belt) p.add('piece1', s.trim, x, y, z);
      else {
        const window = !corner && (y === belt + 2 || y === 2);
        p.add(half(x, middle), window ? (y === 2 ? 'glass' : 'lamp') : wall, x, y, z);
      }
    }
  }
  if (pointed) {
    for (const [x, z, edge] of box(x0, x1, z0, z1)) if (edge) p.add('piece2', s.roof, x, tall, z);
    for (const [x, z] of box(x0 + 1, x1 - 1, z0 + 1, z1 - 1)) for (const y of [tall + 1, tall + 2]) p.add('piece2', s.roof, x, y, z);
    p.add('piece2', s.flag, x0 + 1, tall + 3, z1 - 1);
  } else {
    for (const [x, z, edge] of box(x0, x1, z0, z1)) {
      p.add('piece2', s.trim, x, tall, z);
      if (edge && (x + z) % 2 === 0) p.add('piece2', s.roof, x, tall + 1, z);
    }
    for (const y of [tall + 1, tall + 2]) p.add('piece2', y === tall + 2 ? s.flag : 'wood', x0 + 1, y, z1 - 1);
  }
}

/** A second tower on the other side, and the great hall behind the cabin. */
function castle(p: Plan, s: Style, side: number, high: number, tall: number, wall: Block, pointed: boolean): void {
  const low = tall - 2;
  tower(p, { ...s, trim: 'cobble' }, side, low, wall, pointed);
  // Its top is the second piece today, the hall's battlements are the third.
  for (const c of p.cells) if (c.day === 2 && c.part === 'piece2') c.part = 'piece1';
  const [x0, x1, z0, z1] = [-5, 4, -11, -8], hall = high + 5;
  for (const [x, z, edge, corner] of box(x0, x1, z0, z1)) {
    if (!edge) { p.add('piece2', 'cobble', x, hall, z); continue; }
    for (let y = 0; y < hall; y++) {
      const hidden = z === z1 && y <= high && x >= -4 && x <= 3; // right behind the cabin
      if (hidden) continue;
      const window = !corner && y === hall - 2 && x % 2 === 0;
      p.add(corner && y < 3 ? 'piece0' : half(x, 0), window ? 'lamp' : corner ? 'cobble' : wall, x, y, z);
    }
    p.add('piece2', 'cobble', x, hall, z);
    if ((x + z) % 2 === 0) p.add('piece2', s.roof, x, hall + 1, z);
  }
  for (let y = hall + 1; y < hall + 4; y++) p.add('piece2', y < hall + 3 ? 'gold' : 'diamond', -1, y, -10);
  p.add('piece2', 'gold', 0, hall + 1, -10);
}

/** What the night visitors leave: a flower hedge, then coloured lights along the roof. */
function gifts(p: Plan, high: number): void {
  p.day = 0;
  [-3, 2, -4, 3, -5, 4, -6, 5].forEach((x, i) => p.add('gift', i % 2 === (i >> 1) % 2 ? 'leaves' : GIFTS[i], x, 0, -1));
  p.day = 1;
  let i = 0;
  for (const c of p.cells.filter((c) => c.day === 0 && c.part === 'piece2' && c.y === high + 3 && c.z === -4)) {
    if (p.free(c.x, c.y + 1, c.z)) p.add('gift', GIFTS[i++ % GIFTS.length], c.x, c.y + 1, c.z);
  }
}
