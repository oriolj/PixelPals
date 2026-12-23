import type * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { createRng } from '../../rng.ts';
import { BLOCKS, kit, type Block, type BlockWorld } from '../index.ts';
import { lampWorlds } from '../lamps.ts';
import { TILE_DATA, TILE_SIZE } from '../textures.ts';

const meshes = (w: BlockWorld) => w.object.children as THREE.Mesh[];
/** Every drawn face as "x,y,z,normal" in the world. */
function faces(w: BlockWorld): string[] {
  const out: string[] = [];
  for (const m of meshes(w)) {
    const p = m.geometry.attributes.position, n = m.geometry.attributes.normal;
    for (let i = 0; i < p.count; i += 4) {
      const c = [0, 0, 0];
      for (let k = 0; k < 4; k++) { c[0] += p.getX(i + k) / 4; c[1] += p.getY(i + k) / 4; c[2] += p.getZ(i + k) / 4; }
      out.push([c[0] + m.position.x, c[1] + m.position.y, c[2] + m.position.z, n.getX(i), n.getY(i), n.getZ(i)].map((v) => v.toFixed(2)).join());
    }
  }
  return out.sort();
}
const solid = (b: Block | null) => b !== null && b !== 'glass' && b !== 'water';

describe('meshing', () => {
  it('draws six faces for one block and none between two', () => {
    const w = kit.createWorld();
    w.set(0, 0, 0, 'stone'); w.update(0);
    expect(faces(w)).toHaveLength(6);
    w.set(1, 0, 0, 'dirt'); w.update(0);
    expect(faces(w)).toHaveLength(10);
  });
  it('draws exactly the visible faces of a random heap that spans chunks', () => {
    const w = kit.createWorld(), rng = createRng(3), all: [number, number, number][] = [];
    for (let i = 0; i < 1500; i++) {
      const at: [number, number, number] = [Math.floor(rng() * 14) - 7, Math.floor(rng() * 12) - 6, Math.floor(rng() * 14) - 7];
      w.set(...at, BLOCKS[Math.floor(rng() * BLOCKS.length)]); all.push(at);
    }
    w.update(0);
    let expected = 0;
    for (const [x, y, z] of new Map(all.map((a) => [a.join(), a])).values()) {
      const b = w.get(x, y, z)!;
      for (const [i, j, k] of [[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1]]) {
        const next = w.get(x + i, y + j, z + k);
        if (!solid(next) && (solid(b) || next !== b)) expected++;
      }
    }
    expect(faces(w)).toHaveLength(expected);
  });
  it('winds every triangle towards its normal', () => {
    const w = kit.createWorld();
    w.set(-1, -1, -1, 'gold'); w.set(-1, 0, -1, 'glass'); w.update(0);
    for (const { geometry: g } of meshes(w)) for (let t = 0; t < g.index!.count; t += 3) {
      const [a, b, c] = [0, 1, 2].map((k) => { const i = g.index!.getX(t + k), p = g.attributes.position; return [p.getX(i), p.getY(i), p.getZ(i)]; });
      const u = b.map((v, i) => v - a[i]), v = c.map((q, i) => q - a[i]), n = g.attributes.normal, i = g.index!.getX(t);
      expect((u[1] * v[2] - u[2] * v[1]) * n.getX(i) + (u[2] * v[0] - u[0] * v[2]) * n.getY(i) + (u[0] * v[1] - u[1] * v[0]) * n.getZ(i)).toBeGreaterThan(0);
    }
  });
  it('gives the same mesh whether built at once or by edits across chunk borders', () => {
    const edited = kit.createWorld(), whole = kit.createWorld(), rng = createRng(8);
    const spots = Array.from({ length: 300 }, () => [30 + Math.floor(rng() * 4), 14 + Math.floor(rng() * 4), 30 + Math.floor(rng() * 4)] as const);
    for (const s of spots) { edited.set(...s, rng() < 0.6 ? 'brick' : rng() < 0.2 ? 'lamp' : null); edited.update(0); }
    for (let x = 30; x < 34; x++) for (let y = 14; y < 18; y++) for (let z = 30; z < 34; z++) whole.set(x, y, z, edited.get(x, y, z));
    whole.update(0);
    expect(faces(edited)).toEqual(faces(whole));
    const sum = (w: BlockWorld, k: number) => meshes(w).reduce((s, m) => { const t = m.geometry.attributes.aTile; for (let i = 0; i < t.count; i++) s += t.getComponent(i, k); return s; }, 0);
    for (const k of [1, 2]) expect(sum(edited, k)).toBe(sum(whole, k)); // corner shade and lamp light
  });
  it('rebuilds only what an edit touches', () => {
    const w = kit.createWorld();
    for (const x of [0, 40, 80]) w.set(x, 5, 5, 'stone');
    w.update(0);
    const before = meshes(w).map((m) => m.geometry);
    w.set(41, 5, 5, 'stone'); w.update(0);
    expect(meshes(w).filter((m) => !before.includes(m.geometry))).toHaveLength(1);
  });
  it('disposes every geometry it made', () => {
    const w = kit.createWorld(), alive = new Set<THREE.BufferGeometry>(), sources = lampWorlds.size;
    const watch = () => { for (const { geometry: g } of meshes(w)) if (!alive.has(g)) { alive.add(g); g.addEventListener('dispose', () => alive.delete(g)); } };
    for (let i = 0; i < 40; i++) { w.set(i, i % 20, 0, i % 3 ? 'stone' : 'water'); w.update(0); watch(); expect(alive.size).toBe(meshes(w).length); }
    w.set(0, 0, 0, null); w.update(0); watch();
    w.dispose();
    expect(alive.size).toBe(0);
    expect(lampWorlds.size).toBe(sources - 1);
  });
  it('shrugs off NaN and removes emptied chunks', () => {
    const w = kit.createWorld();
    w.set(NaN, 0, 0, 'stone'); w.set(0.5, 0, 0, 'stone'); w.set(2, 2, 2, 'stone'); w.set(2, 2, 2, null); w.update(0);
    expect(meshes(w)).toHaveLength(0);
    expect(w.get(2, 2, 2)).toBeNull();
  });
});

it('every block has a texture of its own', () => {
  const layers = new Set<string>();
  const size = TILE_SIZE * TILE_SIZE * 4;
  for (let i = 0; i < TILE_DATA.length; i += size) layers.add(TILE_DATA.subarray(i, i + size).join());
  expect(layers.size).toBe(TILE_DATA.length / size);
});
