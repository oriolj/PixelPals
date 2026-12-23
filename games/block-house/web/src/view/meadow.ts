/** The meadow round the yard and the castle: pure hash of the seed. Outside the path everything is only pretty. */
import * as THREE from 'three';
import type { BlockWorld } from '@shared/blocks/contract.ts';
import { PATH, SITE, YARD, type Block, type Building } from '../contract.ts';
import { clamp, hash, smooth } from './draw.ts';

const SOUTH = 42, REACH = 50;
export const POND = { x: -24, z: 3, rx: 6, rz: 4.6 } as const;

/** 1 on the middle of the path. */
const pathAt = (x: number, z: number): number => Math.hypot((x - PATH.x) / PATH.rx, (z - PATH.z) / PATH.rz);
const noise = (seed: number, x: number, z: number, size: number): number => {
  const gx = Math.floor(x / size), gz = Math.floor(z / size);
  const u = smooth(x / size - gx), v = smooth(z / size - gz);
  const a = hash(seed, gx, gz), b = hash(seed, gx + 1, gz), c = hash(seed, gx, gz + 1), d = hash(seed, gx + 1, gz + 1);
  return (a + (b - a) * u) * (1 - v) + (c + (d - c) * u) * v;
};
const pond = (x: number, z: number): number => Math.hypot((x - POND.x) / POND.rx, (z - POND.z) / POND.rz);

/** How high the ground stands above the yard. */
function heightAt(seed: number, x: number, z: number): number {
  const out = clamp((pathAt(x, z) - 1.7) / 1.2);
  if ((z > 7 && Math.abs(x) < 22) || pond(x, z) < 1.6) return 0;                       // the camera looks over the near side
  const hill = noise(seed + 1, x, z, 11) * 5 + noise(seed + 2, x, z, 5) * 1.6 - 1.4;
  return Math.max(0, Math.floor(hill * smooth(out) + clamp((pathAt(x, z) - 2.3) / 0.8) * 2.5));
}

type Put = (x: number, y: number, z: number, b: Block) => void;
function tree(put: Put, seed: number, x: number, y: number, z: number): void {
  const tall = z > 17 ? 2 : pathAt(x, z) < 2 ? 2 + Math.floor(hash(seed, x, z) * 2) : 3 + Math.floor(hash(seed, x, z) * 3);
  const crown: Block = hash(seed + 9, x, z) > 0.86 ? 'pink' : hash(seed + 9, x, z) > 0.74 ? 'yellow' : 'leaves';
  for (let i = 0; i < tall; i++) put(x, y + i, z, 'wood');
  for (let dy = 0; dy < 3; dy++) {
    const r = dy === 2 ? 1 : 2;
    for (let dx = -r; dx <= r; dx++) for (let dz = -r; dz <= r; dz++) {
      if (Math.abs(dx) === r && Math.abs(dz) === r) continue;
      put(x + dx, y + tall - 1 + dy, z + dz, crown);
    }
  }
}

export function buildMeadow(world: BlockWorld, flowers: THREE.InstancedMesh, seed: number, house: Building): void {
  world.clear();
  const cells = new Map<string, readonly [number, number, number, Block]>();
  const put: Put = (x, y, z, b) => { cells.set(`${x},${y},${z}`, [x, y, z, b]); };
  const floor = new Set(house.plan.filter((c) => c.y === 0).map((c) => `${c.x},${c.z}`));
  // The building ground: under the walls and everything they enclose.
  const inside = (x: number, z: number): boolean => {
    let sides = 0;
    for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) for (let i = 0; i < 9; i++) if (floor.has(`${x + dx * i},${z + dz * i}`)) { sides++; break; }
    return sides === 4;
  };
  const near = (x: number, z: number): boolean => [-1, 0, 1].some((dx) => [-1, 0, 1].some((dz) => floor.has(`${x + dx},${z + dz}`)));

  const free: [number, number, number][] = [];
  for (let x = -REACH; x < REACH; x++) for (let z = -REACH - 6; z < SOUTH; z++) {
    if (Math.hypot(x / REACH, (z + 6) / REACH) > 1) continue;
    const mx = x + 0.5, mz = z + 0.5;
    const e = pathAt(mx, mz), wet = pond(mx, mz);
    if (wet < 1) { put(x, -1, z, 'water'); put(x, -2, z, 'sand'); continue; }
    const h = heightAt(seed, x, z);
    let top: Block = 'grass';
    if (wet < 1.3) top = 'sand';
    else if (Math.abs(e - 1) < 0.075) top = 'sand';
    else if (inside(x, z)) top = 'dirt';
    else if (near(x, z)) top = hash(seed + 5, x, z) > 0.45 ? 'dirt' : 'grass';
    else if (Math.abs(mx) < 1.1 && z >= SITE.maxZ && z <= 0) top = 'cobble';
    else if (e < 2.7) free.push([x, h, z]);
    put(x, h - 1, z, top);
    // Only as deep as the neighbours can show.
    const low = Math.min(h, heightAt(seed, x - 1, z), heightAt(seed, x + 1, z), heightAt(seed, x, z + 1), heightAt(seed, x, z - 1));
    for (let y = low; y < h; y++) if (y !== h - 1) put(x, y, z, 'dirt');
    if (low < h) put(x, low - 1, z, 'dirt');
  }

  // Trees on a loose grid, never in front of the yard or on the path.
  for (let gx = -REACH; gx < REACH; gx += 5) for (let gz = -REACH - 6; gz < SOUTH; gz += 5) {
    const x = gx + Math.floor(hash(seed + 3, gx, gz) * 4), z = gz + Math.floor(hash(seed + 4, gx, gz) * 4);
    if (Math.hypot(x / REACH, (z + 6) / REACH) > 0.93 || pathAt(x, z) < 1.55 || (z > 4 && z < 18 && Math.abs(x) < 20) || pond(x, z) < 1.7) continue;
    if (hash(seed + 6, gx, gz) > 0.62) continue;
    tree(put, seed, x, heightAt(seed, x, z), z);
  }
  world.fill(cells.values());

  // Flowers and tufts: small static cubes.
  const m = new THREE.Matrix4(), c = new THREE.Color();
  let n = 0;
  const bit = (x: number, y: number, z: number, sx: number, sy: number, tint: string) => {
    if (n >= flowers.instanceMatrix.count) return;
    m.makeScale(sx, sy, sx).setPosition(x, y, z);
    flowers.setMatrixAt(n, m);
    flowers.setColorAt(n++, c.set(tint));
  };
  for (const [x, h, z] of free) {
    const r = hash(seed + 7, x, z);
    const px = x + 0.25 + hash(seed + 8, x, z) * 0.5, pz = z + 0.25 + hash(seed + 10, x, z) * 0.5;
    const inYard = px > YARD.minX - 1 && px < YARD.maxX + 1 && pz > -1 && pz < YARD.maxZ + 1;
    if (r < (inYard ? 0.06 : 0.17)) {
      bit(px, h + 0.12, pz, 0.07, 0.24, '#4fa23c');
      bit(px, h + 0.27, pz, 0.2, 0.12, ['#ffffff', '#ffd84a', '#ff9ec9', '#c9a0ff', '#ff7d6b'][Math.floor(hash(seed + 11, Math.floor(x / 4), Math.floor(z / 4)) * 5)]);
      bit(px, h + 0.35, pz, 0.09, 0.06, '#ffe680');
    } else if (r > 0.86) {
      bit(px, h + 0.1, pz, 0.1, 0.2, '#58b445');
      bit(px + 0.13, h + 0.07, pz + 0.08, 0.09, 0.14, '#7fd05c');
    }
  }
  flowers.count = n;
  flowers.instanceMatrix.needsUpdate = true;
  if (flowers.instanceColor) flowers.instanceColor.needsUpdate = true;
}
