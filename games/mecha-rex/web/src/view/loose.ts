/** Everything that has come off: falling pieces of building, flying blocks and the rubble they leave. */
import * as THREE from 'three';
import type { GameState } from '../contract.ts';
import { turn } from '../sim/physics.ts';
import { cityMaterial, COLORS, litOf } from './palette.ts';

const tint = new THREE.Color();
const m4 = new THREE.Matrix4(), at = new THREE.Vector3(), q = new THREE.Quaternion(), e = new THREE.Euler(), s = new THREE.Vector3(), axis = new THREE.Vector3();

function pool(max: number) {
  const geometry = new THREE.BoxGeometry(1, 1, 1);
  const lit = new THREE.InstancedBufferAttribute(new Float32Array(max * 2), 2);
  geometry.setAttribute('aLit', lit);
  const mesh = new THREE.InstancedMesh(geometry, cityMaterial(), max);
  mesh.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(max * 3), 3);
  for (const a of [mesh.instanceMatrix, mesh.instanceColor, lit]) a.setUsage(THREE.DynamicDrawUsage);
  mesh.frustumCulled = false;
  mesh.castShadow = mesh.receiveShadow = true;
  mesh.count = 0;
  const put = (i: number, mat: number, size: number, hash: number, dim = 1) => {
    m4.compose(at, q, s.setScalar(size)).toArray(mesh.instanceMatrix.array, i * 16);
    tint.copy(COLORS[mat]).multiplyScalar(dim).toArray(mesh.instanceColor!.array, i * 3);
    lit.array.set(litOf(mat, hash), i * 2);
  };
  const done = (n: number) => {
    mesh.count = n;
    mesh.visible = n > 0;
    mesh.instanceMatrix.needsUpdate = mesh.instanceColor!.needsUpdate = lit.needsUpdate = true;
  };
  return { mesh, put, done, max };
}

export function createLoose() {
  const object = new THREE.Group();
  const flying = pool(5400), settled = pool(2800);
  settled.mesh.castShadow = false; // lying flat, their shadows are hardly seen and cost the most
  object.add(flying.mesh, settled.mesh);
  let version = -1, rubble: object | null = null;

  return {
    object,
    update(state: GameState): void {
      let n = 0;
      for (const b of state.bodies) {
        q.setFromAxisAngle(axis.set(b.ax, 0, b.az).normalize(), b.angle);
        for (let k = 0; k < b.voxels.length / 4 && n < flying.max; k++) {
          const p = turn(b, k);
          at.set(p[0], p[1], p[2]);
          flying.put(n++, b.voxels[k * 4 + 3], 1, k * 7);
        }
      }
      for (const r of [state.rocket, state.wheel]) {
        if (!r) continue;
        const c = Math.cos(r.angle), si = Math.sin(r.angle);
        q.setFromAxisAngle(axis.set(0, 0, 1), r.angle);
        for (let k = 0; k < r.voxels.length && n < flying.max; k += 4) {
          const x = r.voxels[k], y = r.voxels[k + 1];
          at.set(r.x + x * c - y * si, r.y + x * si + y * c, r.z + r.voxels[k + 2]);
          flying.put(n++, r.voxels[k + 3], 1, k);
        }
      }
      const d = state.debris;
      for (let i = 0; i < d.count && n < flying.max; i++) {
        at.set(d.pos[i * 3], d.pos[i * 3 + 1], d.pos[i * 3 + 2]);
        q.setFromEuler(e.set(d.rot[i * 3], d.rot[i * 3 + 1], 0));
        flying.put(n++, d.mat[i], 0.55 + (i % 5) * 0.09, i * 13);
      }
      flying.done(n);
      const r = state.rubble;
      if (r === rubble && r.version === version) return;
      rubble = r; version = r.version;
      let j = 0;
      for (let i = 0; i < r.count; i++) {
        if (!r.mat[i]) continue;
        at.set(r.pos[i * 3], r.pos[i * 3 + 1], r.pos[i * 3 + 2]);
        q.setFromEuler(e.set(r.rot[i * 3] * 0.2, r.rot[i * 3 + 1], r.rot[i * 3] * 0.13));
        settled.put(j++, r.mat[i], 0.55 + (i % 5) * 0.09, i * 13, 0.55); // rubble is dusty, so the mecha stands out
      }
      settled.done(j);
    },
  };
}
