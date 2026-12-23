/** Carves a new mountain from a seed: rock, caves, and finds spread fairly over both halves. */
import { createRng, shuffled, type Rng } from '@shared/rng.ts';
import {
  BEDROCK, BLAST, COLS, DEPTH_ROWS, DEPTHS, DIRT, GLOWS, hasAnimals, lookOf, OPEN, PIECES, ROWS, STONE, STRIDE, VEINS, WATER,
  type Barrel, type Cave, type CaveKind, type Find,
} from '../contract.ts';
import { at, flood, free } from './util.ts';

export interface Mountain { grid: Uint8Array; caves: Cave[]; finds: Find[]; barrels: Barrel[] }

/** Where a crew arrives in a depth: columns 3..8 of its first row are open. The children stand as far from the middle. */
export const ENTRY = { from: 3, to: 8, cart: 5, kids: [3, 8] } as const;
/** Fizz barrels in each half of a floor. Two are neighbours, so that one sets off the other. */
export const barrelsPerHalf = (depth: number): number => [1, 2, 1, 2, 2, 2][depth];
const STONES = [0.16, 0.45, 0.62]; // share of hard rock per look
const CAVES: readonly (readonly [CaveKind, number, number])[] = [
  ['burrow', 4, 2], ['burrow', 5, 2], ['mushrooms', 5, 3], ['lake', 5, 3], ['crystals', 4, 3], ['kingdom', 5, 3],
];

export function createMountain(seed: number): Mountain {
  const rng = createRng(seed ^ 0x6d1e);
  const grid = new Uint8Array(COLS * ROWS).fill(BEDROCK);
  const caves: Cave[] = [], finds: Find[] = [], barrels: Barrel[] = [];
  for (let depth = 0; depth < DEPTHS; depth++) {
    rock(grid, depth, rng);
    caves.push(hollow(grid, depth, rng));
    hide(grid, depth, rng, finds, barrels);
  }
  return { grid, caves, finds, barrels };
}

function rock(grid: Uint8Array, depth: number, rng: Rng): void {
  const top = depth * STRIDE;
  for (let r = top; r < top + DEPTH_ROWS; r++) for (let c = 0; c < COLS; c++) grid[at(c, r)] = DIRT;
  // Stone comes in blobs, not as noise.
  for (let left = STONES[lookOf(depth)] * COLS * DEPTH_ROWS; left > 0;) {
    let c = Math.floor(rng() * COLS), r = top + Math.floor(rng() * DEPTH_ROWS);
    for (let n = 3 + rng() * 6; n > 0; n--) {
      if (grid[at(c, r)] === DIRT) { grid[at(c, r)] = STONE; left--; }
      c = Math.max(0, Math.min(COLS - 1, c + Math.floor(rng() * 3) - 1));
      r = Math.max(top, Math.min(top + DEPTH_ROWS - 1, r + Math.floor(rng() * 3) - 1));
    }
  }
  for (let c = ENTRY.from; c <= ENTRY.to; c++) grid[at(c, top)] = OPEN;
}

/** One cave per floor, near the middle so that both halves keep rock to dig. */
function hollow(grid: Uint8Array, depth: number, rng: Rng): Cave {
  const [kind, w, h] = CAVES[depth];
  const c = 2 + Math.floor(rng() * (COLS - 3 - w));
  const r = depth * STRIDE + 2 + Math.floor(rng() * (DEPTH_ROWS - 2 - h));
  const lake = kind === 'lake';
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) grid[at(c + x, r + y)] = lake && y > 0 ? WATER : OPEN;
  if (lake) { // a basin nobody can drain
    for (let x = 0; x < w; x++) grid[at(c + x, r + h)] = BEDROCK;
    for (let y = 1; y < h; y++) grid[at(c - 1, r + y)] = grid[at(c + w, r + y)] = BEDROCK;
  }
  return { kind, depth, c, r, w, h, found: false, foundAt: -1 };
}

function hide(grid: Uint8Array, depth: number, rng: Rng, finds: Find[], barrels: Barrel[]): void {
  const top = depth * STRIDE;
  const start = at(ENTRY.cart, top);
  const { dist } = flood(start, (cell, i) => (cell === BEDROCK || i >= (top + DEPTH_ROWS) * COLS ? Infinity : 1), grid);
  const taken: { c: number; r: number }[] = [];
  /** Rock of one half that can be reached and is not right at the way in. */
  const spots = (half: number): { c: number; r: number }[] => {
    const all: { c: number; r: number }[] = [];
    for (let r = top + 1; r < top + DEPTH_ROWS; r++) {
      for (let c = half * COLS / 2; c < (half + 1) * COLS / 2; c++) if (!free(grid[at(c, r)]) && dist[at(c, r)] >= 2 && dist[at(c, r)] < Infinity) all.push({ c, r });
    }
    return shuffled(all, rng);
  };
  const halves = [spots(0), spots(1)];
  // The barrels go first, as far from each child's start on one side as on the other.
  const placed: { c: number; r: number }[][] = [[], []];
  const away = (half: number, p: { c: number; r: number }): number => Math.hypot(p.c - ENTRY.kids[half], p.r - top);
  const best = (half: number, cost: (p: { c: number; r: number }) => number): void => {
    const p = halves[half].reduce((a, b) => (cost(b) < cost(a) ? b : a));
    halves[half] = halves[half].filter((q) => q !== p);
    placed[half].push(p);
    taken.push(p);
  };
  const roomy = (p: { c: number; r: number }): number => (p.r - top < 2 ? 6 : 0) + (p.r - top > 4 ? 1 : 0) + (p.c % (COLS - 1) === 0 ? 1 : 0);
  best(0, roomy);
  best(1, (p) => roomy(p) + Math.abs(away(1, p) - away(0, placed[0][0])));
  if (barrelsPerHalf(depth) > 1) for (const half of [0, 1]) best(half, (p) => { // a neighbour within its reach
    const d = Math.hypot(p.c - placed[half][0].c, p.r - placed[half][0].r);
    return (d < 1.5 || d > BLAST.chain ? 9 + d : 0) + roomy(p) + (half ? Math.abs(away(1, p) - away(0, placed[0][1])) * 0.5 : 0);
  });
  const treasure = shuffled(VEINS[depth], rng);
  for (let i = 0; i < barrelsPerHalf(depth); i++) for (const half of [0, 1]) {
    barrels.push({ id: barrels.length, depth, ...placed[half][i], gems: [treasure[i * 2], treasure[i * 2 + 1]], state: 'asleep', fuse: 0, span: 0, by: null, chain: 0 });
  }
  /** The spot in that half farthest from everything hidden so far, among a few at random. */
  const pick = (half: number): { c: number; r: number } => {
    let choice = halves[half][0], far = -1;
    for (const p of halves[half].slice(0, 14)) {
      const d = Math.min(9, ...taken.map((t) => Math.hypot(t.c - p.c, t.r - p.r)));
      if (d > far) { far = d; choice = p; }
    }
    halves[half] = halves[half].filter((p) => p !== choice);
    taken.push(choice);
    return choice;
  };
  const add = (half: number, over: Partial<Find>): void => {
    finds.push({ id: finds.length, depth, ...pick(half), kind: 'vein', gem: 'gold', piece: 0, kid: 0, lit: false, out: false, ...over });
  };
  const gems = shuffled(VEINS[depth], rng);
  if (hasAnimals(depth)) for (const kid of [0, 1] as const) add(kid, { kind: 'animal', kid });
  gems.forEach((gem, i) => add(i % 2, { gem, lit: GLOWS.includes(gem) }));
  const pieces = shuffled(Array.from({ length: PIECES }, (_, i) => i), rng);
  pieces.forEach((piece, i) => add(i % 2, { kind: 'bone', piece }));
}
