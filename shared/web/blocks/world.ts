import * as THREE from 'three';
import { BLOCKS, type BlockWorld } from './contract.ts';
import { lampWorlds, type LampSource } from './lamps.ts';
import { blockMaterials } from './materials.ts';
import { CX, CY, CZ, id, LAMP_REACH, meshChunk, PADDED, padded, type LampSpot, type MeshData } from './mesher.ts';

const HALF = 512; // chunks each way
const chunkKey = (cx: number, cy: number, cz: number) => ((cx + HALF) * 1024 + cy + HALF) * 1024 + cz + HALF;
const cell = (x: number, y: number, z: number) => x + CX * (y + CY * z);
const LAMP = id('lamp');

interface Chunk { cx: number; cy: number; cz: number; cells: Uint8Array; count: number; solid: THREE.Mesh | null; clear: THREE.Mesh | null }

export function createWorld(): BlockWorld {
  const object = new THREE.Group();
  object.name = 'blocks';
  const chunks = new Map<number, Chunk>();
  const lamps = new Map<string, LampSpot>();
  const dirty = new Set<number>();
  const pad = new Uint8Array(PADDED);
  const mats = blockMaterials();
  const source: LampSource = { object, spots: () => lamps.values() };
  lampWorlds.add(source);

  /** Mark every chunk that touches the box of cells. */
  function touch(x0: number, y0: number, z0: number, x1: number, y1: number, z1: number): void {
    for (let cx = Math.floor(x0 / CX); cx <= Math.floor(x1 / CX); cx++) for (let cy = Math.floor(y0 / CY); cy <= Math.floor(y1 / CY); cy++) {
      for (let cz = Math.floor(z0 / CZ); cz <= Math.floor(z1 / CZ); cz++) { const k = chunkKey(cx, cy, cz); if (chunks.has(k)) dirty.add(k); }
    }
  }
  function read(x: number, y: number, z: number): number {
    const cx = Math.floor(x / CX), cy = Math.floor(y / CY), cz = Math.floor(z / CZ);
    return chunks.get(chunkKey(cx, cy, cz))?.cells[cell(x - cx * CX, y - cy * CY, z - cz * CZ)] ?? 0;
  }
  function write(x: number, y: number, z: number, b: number): void {
    if (!Number.isInteger(x) || !Number.isInteger(y) || !Number.isInteger(z)) return; // a NaN from a game must not break the level
    const cx = Math.floor(x / CX), cy = Math.floor(y / CY), cz = Math.floor(z / CZ), k = chunkKey(cx, cy, cz);
    let c = chunks.get(k);
    if (!c) {
      if (!b) return;
      chunks.set(k, c = { cx, cy, cz, cells: new Uint8Array(CX * CY * CZ), count: 0, solid: null, clear: null });
    }
    const i = cell(x - cx * CX, y - cy * CY, z - cz * CZ), was = c.cells[i];
    if (was === b) return;
    c.cells[i] = b;
    c.count += (b ? 1 : 0) - (was ? 1 : 0);
    if (was === LAMP || b === LAMP) {
      if (b === LAMP) lamps.set(`${x},${y},${z}`, { x: x + 0.5, y: y + 0.5, z: z + 0.5 }); else lamps.delete(`${x},${y},${z}`);
      touch(x - LAMP_REACH, y - LAMP_REACH, z - LAMP_REACH, x + LAMP_REACH, y + LAMP_REACH, z + LAMP_REACH);
    } else touch(x - 1, y - 1, z - 1, x + 1, y + 1, z + 1);
  }

  function drop(mesh: THREE.Mesh | null): null {
    if (mesh) { mesh.geometry.dispose(); object.remove(mesh); }
    return null;
  }
  function show(c: Chunk, old: THREE.Mesh | null, data: MeshData | null, clear: boolean): THREE.Mesh | null {
    if (!data) return drop(old);
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(data.position, 3));
    g.setAttribute('normal', new THREE.BufferAttribute(data.normal, 3, true));
    g.setAttribute('uv', new THREE.BufferAttribute(data.uv, 2));
    g.setAttribute('aTile', new THREE.BufferAttribute(data.tile, 4));
    g.setIndex(new THREE.BufferAttribute(data.index, 1));
    g.computeBoundingSphere();
    if (old) { old.geometry.dispose(); old.geometry = g; return old; }
    const mesh = new THREE.Mesh(g, clear ? mats.clear : mats.solid);
    mesh.position.set(c.cx * CX, c.cy * CY, c.cz * CZ);
    mesh.castShadow = !clear;
    mesh.receiveShadow = true;
    object.add(mesh);
    return mesh;
  }
  function rebuild(k: number): void {
    const c = chunks.get(k)!;
    if (!c.count) { c.solid = drop(c.solid); c.clear = drop(c.clear); chunks.delete(k); return; }
    const ox = c.cx * CX, oy = c.cy * CY, oz = c.cz * CZ;
    for (let z = -1; z <= CZ; z++) for (let y = -1; y <= CY; y++) {
      const inside = z >= 0 && z < CZ && y >= 0 && y < CY;
      if (inside) {
        pad.set(c.cells.subarray(cell(0, y, z), cell(0, y, z) + CX), padded(0, y, z));
        pad[padded(-1, y, z)] = read(ox - 1, oy + y, oz + z);
        pad[padded(CX, y, z)] = read(ox + CX, oy + y, oz + z);
      } else for (let x = -1; x <= CX; x++) pad[padded(x, y, z)] = read(ox + x, oy + y, oz + z);
    }
    const near = [...lamps.values()].filter((l) => l.x > ox - LAMP_REACH && l.x < ox + CX + LAMP_REACH && l.y > oy - LAMP_REACH && l.y < oy + CY + LAMP_REACH && l.z > oz - LAMP_REACH && l.z < oz + CZ + LAMP_REACH);
    const data = meshChunk(pad, ox, oy, oz, near);
    c.solid = show(c, c.solid, data.solid, false);
    c.clear = show(c, c.clear, data.clear, true);
  }
  function clear(): void {
    for (const c of chunks.values()) { drop(c.solid); drop(c.clear); }
    chunks.clear(); lamps.clear(); dirty.clear();
  }

  return {
    object, clear,
    get: (x, y, z) => { const b = read(x, y, z); return b ? BLOCKS[b - 1] : null; },
    set: (x, y, z, block) => write(x, y, z, block ? id(block) : 0),
    fill(blocks) { for (const [x, y, z, block] of blocks) write(x, y, z, id(block)); },
    update() { for (const k of dirty) rebuild(k); dirty.clear(); },
    dispose() { clear(); lampWorlds.delete(source); object.removeFromParent(); },
  };
}
