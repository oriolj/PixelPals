import { safePace } from '@shared/blocks/pace.ts';
import { BEDROCK, COLS, DEPTH_ROWS, OPEN, STRIDE, WATER, type Barrel, type GameEvent, type GameState, type SeatInput } from '../contract.ts';

export type Emit = (e: GameEvent) => void;
export type Dir = { x: -1 | 0 | 1; y: -1 | 0 | 1 };
export const DIRS: readonly Dir[] = [{ x: -1, y: 0 }, { x: 1, y: 0 }, { x: 0, y: -1 }, { x: 0, y: 1 }];
export const NEUTRAL: SeatInput = { x: 0, y: 0, a: false, aPressed: false, startPressed: false };

export const clamp = (v: number, lo: number, hi: number): number => Math.max(lo, Math.min(hi, v));
export const toward = (v: number, to: number, step: number): number => (v < to ? Math.min(to, v + step) : Math.max(to, v - step));
export const sign = (v: number): -1 | 0 | 1 => (v > 0 ? 1 : v < 0 ? -1 : 0);
export const at = (c: number, r: number): number => r * COLS + c;

/** A cell of the depth being played. Everything outside is bedrock, so nobody leaves it. */
export function cellAt(s: GameState, c: number, r: number): number {
  const top = s.depth * STRIDE;
  return c < 0 || c >= COLS || r < top || r >= top + DEPTH_ROWS ? BEDROCK : s.grid[at(c, r)];
}
export const free = (cell: number): boolean => cell === OPEN || cell === WATER;
export const solid = (s: GameState, c: number, r: number): boolean => !free(cellAt(s, c, r));

/** The barrel that still sits in a cell. */
export const barrelAt = (s: { barrels: readonly Barrel[] }, c: number, r: number): Barrel | undefined =>
  s.barrels.find((b) => b.c === c && b.r === r && b.state !== 'gone');

const finite = (v: number): number => (Number.isFinite(v) ? clamp(v, -1, 1) : 0);
export const clean = (i: SeatInput): SeatInput => ({
  x: finite(i.x), y: finite(i.y), a: i.a === true, aPressed: i.aPressed === true, startPressed: i.startPressed === true, pace: safePace(i.pace),
});

/**
 * Cheapest way over the grid (Dijkstra; the grid is tiny). `cost` of entering a cell, Infinity = never.
 * Returns distances and, per cell, the cell before it.
 */
export function flood(from: number, cost: (cell: number, index: number) => number, grid: Uint8Array): { dist: Float64Array; prev: Int16Array } {
  const dist = new Float64Array(grid.length).fill(Infinity), prev = new Int16Array(grid.length).fill(-1);
  dist[from] = 0;
  // Costs are small whole numbers, so buckets replace a heap.
  const buckets: number[][] = [[from]];
  for (let d = 0; d < buckets.length; d++) {
    for (const i of buckets[d] ?? []) {
      if (dist[i] !== d) continue;
      const c = i % COLS;
      for (const n of [c > 0 ? i - 1 : -1, c < COLS - 1 ? i + 1 : -1, i - COLS, i + COLS]) {
        if (n < 0 || n >= grid.length) continue;
        const to = d + cost(grid[n], n);
        if (to < dist[n]) { dist[n] = to; prev[n] = i; (buckets[to] ??= []).push(n); }
      }
    }
  }
  return { dist, prev };
}
/** Cells from the start (left out) to `to`; empty when it cannot be reached. */
export function pathTo(prev: Int16Array, to: number): number[] {
  const path: number[] = [];
  for (let i = to; prev[i] >= 0; i = prev[i]) path.unshift(i);
  return path;
}
/** The cell a body is in: feet at y stand in the row above. */
export const cellOf = (b: { x: number; y: number }): number => at(clamp(Math.floor(b.x), 0, COLS - 1), Math.max(0, Math.floor(b.y - 0.4)));
