/** The tiny world: one strip of blocks along the road, shaped by the jobs of this run. Never changes afterwards. */
import type { Block, BlockWorld } from '@shared/blocks/index.ts';
import { ROAD_END, TASK_COUNT, roadX, stationS, type Task } from '../contract.ts';
import { hash } from './boxes.ts';

const X0 = -30, X1 = 36, Z0 = -26, Z1 = ROAD_END + 22;
export const SEA_Z = 9; // the whale's sea starts this far after its station
export const SEA_END = 36;

const lerp = (a: number, b: number, k: number) => a + (b - a) * k;
function noise(x: number, z: number, seed: number): number {
  const xi = Math.floor(x), zi = Math.floor(z);
  const s = (t: number) => t * t * (3 - 2 * t), u = s(x - xi), v = s(z - zi);
  const h = (i: number, j: number) => hash(xi + i + seed * 0.013, zi + j + seed * 0.007);
  return lerp(lerp(h(0, 0), h(1, 0), u), lerp(h(0, 1), h(1, 1), u), v);
}

export interface Place { x: number; z: number; id: number }
export interface Land {
  /** Height of the ground (0 on the road, below it in water). */
  ground(x: number, z: number): number;
  /** Folk standing about, sorted by z. */
  folk: Place[];
}

export function createLand(world: BlockWorld, seed: number, tasks: readonly Task[]): Land {
  const wet = (x: number, z: number): boolean => {
    for (let i = 0; i < TASK_COUNT; i++) {
      const d = z - stationS(i);
      if (tasks[i] === 'bridge' && d >= 5 && d < 12) return true;
      if (tasks[i] === 'whale' && (Math.hypot(x, (d - 5) * 1.05) < 4.4 || (x >= 5 && d >= SEA_Z && d < SEA_END))) return true;
    }
    return false;
  };
  const taskAt = (z: number): Task | 'home' | 'town' => {
    const i = Math.round(z / stationS(0)) - 1;
    return i < 0 ? 'home' : i >= TASK_COUNT ? 'town' : tasks[i];
  };
  const height = (x: number, z: number): number => {
    const side = Math.abs(x - roadX(z));
    const near = z - stationS(Math.max(0, Math.min(TASK_COUNT, Math.round(z / stationS(0)) - 1)));
    // Room for the jobs beside the road, and for the town.
    let flat = 11;
    if (Math.abs(near) < 16 && x > 0) flat = 30;
    if (z < 14) flat = 17;
    if (z > ROAD_END - 14) flat = 19;
    const k = Math.max(0, Math.min(1, (side - flat) / 10));
    if (k === 0) return 0;
    return Math.round(k * (1.2 + noise(x / 7, z / 7, seed) * 4.4 + Math.max(0, side - 21) * 0.28));
  };
  const H = new Map<number, number>();
  const key = (x: number, z: number) => (x + 100) * 1000 + z + 100;
  const surface = (x: number, z: number): number => {
    const k = key(x, z);
    let h = H.get(k);
    if (h === undefined) H.set(k, h = wet(x + 0.5, z + 0.5) ? -1 : height(x + 0.5, z + 0.5));
    return h;
  };

  const blocks: [number, number, number, Block][] = [];
  const put = (x: number, y: number, z: number, b: Block) => { blocks.push([x, y, z, b]); };
  for (let x = X0; x < X1; x++) for (let z = Z0; z < Z1; z++) {
    const h = surface(x, z);
    const water = wet(x + 0.5, z + 0.5);
    const theme = taskAt(z);
    const side = Math.abs(x + 0.5 - roadX(z));
    const low = Math.min(h, surface(x - 1, z), surface(x + 1, z), surface(x, z - 1), surface(x, z + 1));
    const beach = !water && [-2, -1, 1, 2].some((d) => wet(x + d + 0.5, z + 0.5) || wet(x + 0.5, z + d + 0.5));
    let top: Block = 'grass';
    if (water) top = 'water';
    else if (beach) top = 'sand';
    else if (theme === 'town' && side < 13 && z > ROAD_END - 12) top = (x + z) & 1 ? 'cobble' : 'stone';
    else if (z < 10 && Math.abs(x) < 15 && z > -8) top = 'planks';
    else if (side < 3.2) top = hash(x, z) < 0.12 ? 'cobble' : 'sand';
    else if (theme === 'volcano' && x > 1 && Math.hypot(x - 9, z - stationAt(z)) < 9 + noise(x, z, 3) * 3) top = 'stone';
    else if (h > 5) top = 'snow';
    put(x, h - 1, z, top);
    for (let y = low - 1; y < h - 1; y++) put(x, y, z, h > 4 ? 'stone' : 'dirt');
    if (x === X0 || x === X1 - 1 || z === Z0 || z === Z1 - 1) put(x, h - 2, z, 'dirt');
  }

  // Trees, houses, flowers: only where the giant and the jobs do not need the room.
  const taken: { x: number; z: number; r: number }[] = [];
  const free = (x: number, z: number, r: number) => {
    if (taken.some((t) => Math.hypot(t.x - x, t.z - z) < t.r + r)) return false;
    for (const [dx, dz] of [[0, 0], [r, 0], [-r, 0], [0, r], [0, -r]]) if (wet(x + dx, z + dz)) return false;
    if (Math.abs(x - roadX(z)) < 8.5 + r) return false;
    const near = z - stationAt(z);
    if (x > 0 && Math.abs(near) < (taskAt(z) === 'catch' ? 27 : 15) && z > 30) return false;     // the jobs beside the road
    if (z < 12 && Math.abs(x) < 17) return false;                   // the workshop
    return true;
  };
  const tree = (x: number, z: number, n: number) => {
    const y = surface(x, z), tall = 2 + Math.floor(hash(n, 4) * 3);
    for (let i = 0; i < tall; i++) put(x, y + i, z, 'wood');
    const leaf: Block = hash(n, 9) < 0.14 ? 'pink' : 'leaves';
    for (let dx = -1; dx <= 1; dx++) for (let dz = -1; dz <= 1; dz++) for (let dy = 0; dy < 3; dy++) {
      if (dy === 2 && dx && dz) continue;
      if (dy < 2 && dx === 0 && dz === 0) { put(x, y + tall + dy, z, 'wood'); continue; }
      put(x + dx, y + tall + dy, z + dz, leaf);
    }
  };
  const WALLS: readonly Block[] = ['white', 'brick', 'planks', 'yellow', 'pink', 'stone'];
  const ROOFS: readonly Block[] = ['red', 'purple', 'green', 'blue', 'orange'];
  const house = (x: number, z: number, n: number, face: 1 | -1 | 0) => {
    const y = surface(x, z), wall = WALLS[Math.floor(hash(n, 1) * WALLS.length)], roof = ROOFS[Math.floor(hash(n, 2) * ROOFS.length)];
    for (let dx = -2; dx <= 2; dx++) for (let dz = -2; dz <= 2; dz++) {
      const edge = Math.abs(dx) === 2 || Math.abs(dz) === 2;
      if (edge) for (let dy = 0; dy < 3; dy++) {
        const front = face === 0 ? dz === 2 : dx === 2 * face, middle = face === 0 ? dx : dz;
        const b: Block = front && middle === 0 && dy < 2 ? 'wood' : dy === 1 && (front || dz === 2) && Math.abs(middle) === 1 ? 'lamp' : wall;
        put(x + dx, y + dy, z + dz, b);
      }
      put(x + dx, y + 3, z + dz, roof);
      if (Math.abs(dx) < 2 && Math.abs(dz) < 2) put(x + dx, y + 4, z + dz, roof);
      if (dx === 0 && dz === 0) put(x, y + 5, z, roof);
    }
    taken.push({ x, z, r: 3.6 });
  };
  const folk: Place[] = [];
  let n = 1;
  // The town around the square.
  for (const [x, z, face] of [[-17, -4, 1], [-17, 4, 1], [17, -4, -1], [17, 4, -1], [-12, -13, 0], [-4, -15, 0], [4, -15, 0], [12, -13, 0], [-18, -11, 1], [18, -11, -1]] as const) {
    house(x, ROAD_END + z, n++, face);
  }
  for (let i = 0; i < 26; i++) {
    const a = (i / 26) * Math.PI * 2, r = 8.5 + (i % 2) * 1.8;
    folk.push({ x: Math.sin(a) * r, z: ROAD_END + Math.cos(a) * r * 0.85 - 1, id: i });
  }
  for (let i = 0; i < TASK_COUNT * 40; i++) {
    const x = Math.floor(lerp(X0 + 3, X1 - 3, hash(i, seed % 977))), z = Math.floor(lerp(Z0 + 3, ROAD_END - 18, hash(i, 50 + (seed % 971))));
    const kind = hash(i, 70);
    if (kind < 0.16 && free(x, z, 3.6) && surface(x, z) < 3) {
      house(x, z, n++, x < 0 ? 1 : -1);
      for (const d of [-1.6, 0, 1.6]) if (hash(i, d) < 0.8) folk.push({ x: x + (x < 0 ? 4.6 : -4.6), z: z + 0.5 + d, id: n * 5 + Math.round(d) + 3 });
    } else if (kind < 0.95 && free(x, z, 1.8)) {
      tree(x, z, i);
      taken.push({ x, z, r: 1.6 });
    }
  }
  world.fill(blocks);
  world.update(0);
  return {
    ground: (x, z) => surface(Math.floor(x), Math.floor(z)),
    folk: folk.sort((p, q) => p.z - q.z),
  };
}
const stationAt = (z: number): number => stationS(Math.max(0, Math.min(TASK_COUNT, Math.round(z / stationS(0)) - 1)));
