/** Our castle at the end of the last leg: cream walls, plum and teal roofs, lamps in the windows. It stands behind z = cz - 4. */
import type { Block } from '@shared/blocks/contract.ts';
import type { Island } from '../contract.ts';
import type { Paint } from './paint.ts';

type Put = [number, number, number, Block];
const WALL: Block = 'white', TRIM: Block = 'pink';
export const castleX = (isle: Island): number => Math.floor(isle.x0) + 12;
const FRONT = -6; // z of the wall face, from the middle of the road (floor)

export function* castleBlocks(isle: Island): Generator<Put> {
  const c = castleX(isle), y0 = isle.top, z0 = Math.floor(isle.cz);
  const box = function* (x0: number, x1: number, y: number, h: number, za: number, zb: number, b: Block): Generator<Put> {
    for (let x = x0; x <= x1; x++) for (let z = za; z <= zb; z++) for (let i = 0; i < h; i++) yield [x, y0 + y + i, z0 + z, b];
  };
  const roof = function* (x0: number, x1: number, y: number, za: number, zb: number, b: Block): Generator<Put> {
    for (let i = 0; x0 + i <= x1 - i && za + i <= zb - i; i++) yield* box(x0 + i, x1 - i, y + i * 2, 2, za + i, zb - i, b);
  };
  yield* box(c - 7, c + 6, 0, 4, FRONT - 3, FRONT, WALL);
  for (let x = c - 7; x <= c + 6; x += 2) yield* box(x, x, 4, 1, FRONT, FRONT, TRIM);
  // the keep
  yield* box(c - 4, c + 3, 4, 3, FRONT - 3, FRONT - 1, WALL);
  yield* box(c - 4, c + 3, 7, 1, FRONT - 3, FRONT - 1, TRIM);
  yield* roof(c - 4, c + 3, 8, FRONT - 3, FRONT, 'blue');
  // two round-ish towers in front
  for (const x of [c - 9, c + 7]) {
    yield* box(x - 1, x + 1, 0, 6, FRONT - 1, FRONT + 1, WALL);
    yield* box(x - 1, x + 1, 6, 1, FRONT - 1, FRONT + 1, TRIM);
    yield* roof(x - 1, x + 1, 7, FRONT - 1, FRONT + 1, 'purple');
    yield [x, y0 + 4, z0 + FRONT + 1, 'lamp'];
    yield [x, y0 + 2, z0 + FRONT + 1, 'glass'];
  }
  // the gate, and light behind the windows
  yield* box(c - 2, c + 1, 0, 2, FRONT, FRONT, 'planks');
  yield* box(c - 1, c, 2, 1, FRONT, FRONT, 'planks');
  for (const x of [c - 3, c + 2]) yield* box(x, x, 0, 3, FRONT, FRONT, 'gold');
  yield* box(c - 2, c + 1, 3, 1, FRONT, FRONT, 'gold');
  for (const x of [c - 6, c - 5, c + 4, c + 5]) yield [x, y0 + 2, z0 + FRONT, 'lamp'];
  for (const x of [c - 3, c - 1, c, c + 2]) yield [x, y0 + 5, z0 + FRONT - 1, 'lamp'];
  for (const x of [c - 5, c + 4]) { yield [x, y0, z0 + FRONT + 2, 'cobble']; yield [x, y0 + 1, z0 + FRONT + 2, 'lamp']; }
}

const FLAGS = ['#ffd84a', '#3fa7ff', '#ff9a3c'] as const;
export function drawFlags(isle: Island, p: Paint, time: number): void {
  const c = castleX(isle), z = Math.floor(isle.cz) + FRONT + 0.5;
  const flag = (x: number, y: number, at: number, color: string, size: number): void => {
    p.box.add('#f2e2c0', x, y + size * 0.9, at, 0.14, size * 1.8, 0.14);
    for (let i = 0; i < 6; i++) p.box.add(color, x + 0.12 + (i + 0.5) * 0.26 * size, y + size * 1.4 + Math.sin(time * 6 - i * 0.9) * 0.06 * i, at + Math.cos(time * 6 - i * 0.9) * 0.05 * i, 0.27 * size, (0.8 - i * 0.07) * size, 0.07, 0, 0, 0, 0.2);
  };
  flag(c, isle.top + 12, z - 1.5, FLAGS[0], 1.5);
  flag(c - 8.5, isle.top + 11, z, FLAGS[1], 1.15);
  flag(c + 7.5, isle.top + 11, z, FLAGS[2], 1.15);
}
