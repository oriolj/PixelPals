/** The dam's lake and its flood, a beam of light over every landmark still standing, and the mecha's footlight. */
import * as THREE from 'three';
import { DAM, type GameState } from '../contract.ts';

export function createExtras() {
  const object = new THREE.Group();
  const water = (opacity: number) => new THREE.MeshLambertMaterial({ color: '#46b4f0', emissive: '#123a66', transparent: true, opacity, depthWrite: false });
  const box = new THREE.BoxGeometry(1, 1, 1);
  const lake = new THREE.Mesh(box, water(0.85));
  const flood = new THREE.Mesh(box, water(0.7));
  const foam = new THREE.InstancedMesh(box, new THREE.MeshBasicMaterial({ color: '#e6f8ff', toneMapped: false }), 40);
  foam.frustumCulled = false;
  object.add(lake, flood, foam);
  const beam = new THREE.CylinderGeometry(0.7, 0.7, 1, 8, 1, true).translate(0, 0.5, 0);
  const light = new THREE.MeshBasicMaterial({ color: '#fff0a0', transparent: true, opacity: 0.32, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false, fog: false });
  const star = new THREE.OctahedronGeometry(1.6);
  const bright = new THREE.MeshBasicMaterial({ color: '#ffe35c', toneMapped: false, fog: false });
  const pillars = new THREE.InstancedMesh(beam, light, 8), gems = new THREE.InstancedMesh(star, bright, 8);
  pillars.frustumCulled = gems.frustumCulled = false;
  object.add(pillars, gems);
  const footlight = new THREE.Mesh(new THREE.RingGeometry(6.2, 7.4, 36).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: '#ffd84a', transparent: true, opacity: 0.55, depthWrite: false, toneMapped: false }));
  object.add(footlight);
  const m4 = new THREE.Matrix4(), at = new THREE.Vector3(), q = new THREE.Quaternion(), s = new THREE.Vector3(), up = new THREE.Vector3(0, 1, 0);
  let t = 0, level: number = DAM.lake;

  return {
    object,
    update(state: GameState, dt: number): void {
      t += dt;
      const dam = state.landmarks.find((l) => l.kind === 'dam');
      level = dam?.done ? Math.max(0.15, level - dt * 0.8) : DAM.lake;
      lake.position.set((DAM.x0 + DAM.x1 + 1) / 2, level / 2, DAM.z / 2 + 3);
      lake.scale.set(DAM.x1 - DAM.x0 + 1, level, DAM.z - 6);
      const f = state.flood;
      flood.visible = !!f;
      let n = 0;
      if (f) {
        const fade = Math.min(1, (16 - f.t) / 5), deep = 1.8 * Math.max(0.05, fade), x = (DAM.x0 + DAM.x1 + 1) / 2, w = DAM.x1 - DAM.x0 - 2;
        flood.position.set(x, deep / 2, (DAM.z + f.front) / 2);
        flood.scale.set(w, deep, Math.max(1, f.front - DAM.z));
        for (let i = 0; i < 40; i++) {
          // the breaking front, then streaks rushing south behind it
          const front = i < 18;
          const px = DAM.x0 + 2 + ((i * 29) % w), pz = front ? f.front - Math.abs(Math.sin(t * 6 + i)) * 1.5 : DAM.z + 3 + ((i * 17 + t * 22) % Math.max(1, f.front - DAM.z - 3));
          s.set(front ? 3 : 0.5, front ? 1.2 * fade : 0.15, front ? 1.4 : 3);
          foam.setMatrixAt(n++, m4.compose(at.set(px, deep + (front ? 0.4 : 0.05), pz), q, s));
        }
      }
      foam.count = n;
      foam.instanceMatrix.needsUpdate = true;
      let k = 0;
      for (const [i, l] of state.landmarks.entries()) {
        if (l.done || state.phase !== 'play') continue;
        q.setFromAxisAngle(up, t * 2);
        pillars.setMatrixAt(k, m4.compose(at.set(l.x, l.y + 4, l.z), q, s.set(1, 26, 1)));
        gems.setMatrixAt(k++, m4.compose(at.set(l.x, l.y + 6 + Math.sin(t * 3 + i) * 0.9, l.z), q, s.set(1, 1, 1)));
      }
      pillars.count = gems.count = k;
      pillars.instanceMatrix.needsUpdate = gems.instanceMatrix.needsUpdate = true;
      q.identity();
      footlight.visible = state.phase === 'play';
      footlight.position.set(state.mecha.x, 0.2, state.mecha.z);
    },
  };
}
