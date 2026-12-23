/**
 * The standing city as one mesh per 32x64 block (two of the simulation's columns, to save draw calls);
 * only blocks that changed are built again.
 */
import * as THREE from 'three';
import { D, H, MAT, W, type GameState } from '../contract.ts';
import { CHUNK, CHUNKS } from '../sim/grid.ts';
import { cityMaterial, COLORS, litOf } from './palette.ts';

// no faces towards -z: the camera always looks that way, so they are never seen
const FACES = [
  { n: [1, 0, 0], c: [[1, 0, 1], [1, 0, 0], [1, 1, 0], [1, 1, 1]] },
  { n: [-1, 0, 0], c: [[0, 0, 0], [0, 0, 1], [0, 1, 1], [0, 1, 0]] },
  { n: [0, 0, 1], c: [[0, 0, 1], [1, 0, 1], [1, 1, 1], [0, 1, 1]] },
  { n: [0, 1, 0], c: [[0, 1, 1], [1, 1, 1], [1, 1, 0], [0, 1, 0]] },
  { n: [0, -1, 0], c: [[0, 0, 0], [1, 0, 0], [1, 0, 1], [0, 0, 1]] },
];
const UV = [0, 0, 1, 0, 1, 1, 0, 1];
const ACROSS = W / CHUNK, BLOCKS = CHUNKS / 2;
/** Grows whenever either of the block's two columns changes. */
const version = (state: GameState, b: number): number => {
  const first = (b % ACROSS) + Math.floor(b / ACROSS) * 2 * ACROSS;
  return state.versions[first] + state.versions[first + ACROSS];
};

export function createCityMesh() {
  const object = new THREE.Group();
  const material = cityMaterial();
  material.shadowSide = THREE.DoubleSide;
  const meshes: (THREE.Mesh | null)[] = Array(BLOCKS).fill(null);
  const built = new Array<number>(BLOCKS).fill(0);
  let vox: Uint8Array | null = null;

  function build(state: GameState, chunk: number): void {
    const v = state.vox, ox = (chunk % ACROSS) * CHUNK, oz = Math.floor(chunk / ACROSS) * CHUNK * 2;
    const pos: number[] = [], nor: number[] = [], col: number[] = [], uv: number[] = [], lit: number[] = [], index: number[] = [];
    const layer = W * D;
    for (let y = 0; y < H; y++) for (let z = oz; z < oz + CHUNK * 2; z++) for (let x = ox; x < ox + CHUNK; x++) {
      const i = x + W * (z + D * y), m = v[i];
      if (!m) continue;
      const hash = ((x * 374761393) ^ (y * 668265263) ^ (z * 1274126177)) >>> 3;
      const tone = 0.93 + (hash % 8) * 0.018;
      const c = COLORS[m], [win, glow] = litOf(m, hash);
      for (let f = 0; f < FACES.length; f++) {
        const { n, c: corners } = FACES[f];
        const nx = x + n[0], ny = y + n[1], nz = z + n[2];
        if (ny < 0) continue;
        if (nx >= 0 && nx < W && nz >= 0 && nz < D && ny < H && v[nx + W * (nz + D * ny)]) continue;
        const base = pos.length / 3;
        // the foot of a wall and whatever sits under something is darker: cheap corner shade
        const side = n[1] === 0;
        const roofed = side && ny + 1 < H && i + layer < v.length && v[nx + W * (nz + D * (ny + 1))] ? 0.8 : 1;
        for (let k = 0; k < 4; k++) {
          const p = corners[k];
          pos.push(x + p[0], y + p[1], z + p[2]);
          nor.push(n[0], n[1], n[2]);
          const shade = tone * (p[1] && side ? roofed : 1) * (y === 0 && !p[1] && side ? 0.72 : 1) * (m === MAT.core ? 0.95 : 1);
          col.push(c.r * shade, c.g * shade, c.b * shade);
          uv.push(UV[k * 2], UV[k * 2 + 1]);
          lit.push(win, glow);
        }
        index.push(base, base + 1, base + 2, base, base + 2, base + 3);
      }
    }
    const old = meshes[chunk];
    if (old) { old.geometry.dispose(); object.remove(old); meshes[chunk] = null; }
    if (!index.length) return;
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    g.setAttribute('aLit', new THREE.Float32BufferAttribute(lit, 2));
    g.setIndex(index);
    g.computeBoundingSphere();
    const mesh = new THREE.Mesh(g, material);
    mesh.castShadow = mesh.receiveShadow = true;
    meshes[chunk] = mesh;
    object.add(mesh);
  }
  material.vertexColors = true;

  return {
    object,
    /** A new city is built whole; afterwards at most two columns a frame. */
    update(state: GameState, most = 2): void {
      const fresh = state.vox !== vox;
      if (fresh) { vox = state.vox; built.fill(0); }
      let budget = fresh ? BLOCKS : most;
      // the most out of date first
      const stale = [...built.keys()].filter((i) => built[i] !== version(state, i)).sort((a, b) => (version(state, b) - built[b]) - (version(state, a) - built[a]));
      for (const i of stale) {
        if (budget-- <= 0) break;
        build(state, i);
        built[i] = version(state, i);
      }
    },
  };
}
