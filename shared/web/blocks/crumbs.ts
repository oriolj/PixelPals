import * as THREE from 'three';
import { createRng } from '../rng.ts';
import { BLOCKS, type Crumbs } from './contract.ts';
import { crumbMaterial } from './materials.ts';
import { CRUMB_COLORS } from './textures.ts';

const CONFETTI = ['#ff4d6a', '#ffd84a', '#3fa7ff', '#6fe07f', '#ff9a3c', '#d78bff', '#ffffff'].map((c) => new THREE.Color(c));
const at = new THREE.Vector3(), turn = new THREE.Quaternion(), angles = new THREE.Euler(), size = new THREE.Vector3(), m = new THREE.Matrix4();

interface Bit { x: number; y: number; z: number; vx: number; vy: number; vz: number; r: number; spin: number; life: number; age: number; size: number; paper: boolean; color: THREE.Color }

export function createCrumbs(max = 500): Crumbs {
  const geometry = new THREE.BoxGeometry(1, 1, 1), material = crumbMaterial();
  const object = new THREE.InstancedMesh(geometry, material, max);
  object.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(max * 3), 3);
  for (const a of [object.instanceMatrix, object.instanceColor]) a.setUsage(THREE.DynamicDrawUsage);
  object.frustumCulled = false;
  object.renderOrder = 3;
  object.count = 0;
  const rng = createRng(5); // looks only, but the same capture must give the same picture
  const bits: Bit[] = [];
  let oldest = 0; // when full, the new ones replace the oldest
  const add = (b: Bit) => { if (bits.length < max) bits.push(b); else bits[oldest++ % max] = b; };
  return {
    object,
    burst({ x, y, z, block, color, count = 14, speed = 4.5 }) {
      const own = color ? [new THREE.Color(color), new THREE.Color(color).lerp(CONFETTI[6], 0.35)] : CRUMB_COLORS[BLOCKS.indexOf(block ?? 'dirt')];
      for (let i = 0; i < count; i++) {
        const a = rng() * Math.PI * 2, out = Math.sqrt(rng()), life = 0.55 + rng() * 0.5;
        add({
          x: x + Math.cos(a) * out * 0.35, y: y + (rng() - 0.5) * 0.6, z: z + Math.sin(a) * out * 0.35,
          vx: Math.cos(a) * out * speed, vy: speed * (0.35 + rng() * 0.8), vz: Math.sin(a) * out * speed,
          r: a, spin: (rng() - 0.5) * 16, life, age: 0, size: 0.09 + rng() * 0.13, paper: false, color: own[Math.floor(rng() * own.length)],
        });
      }
    },
    confetti(x, y, z, count) {
      for (let i = 0; i < count; i++) {
        const a = rng() * Math.PI * 2, out = rng() * 4;
        add({ x, y, z, vx: Math.cos(a) * out, vy: 5 + rng() * 6, vz: Math.sin(a) * out, r: a, spin: 4 + rng() * 9, life: 2.2 + rng() * 1.4, age: 0, size: 0.14 + rng() * 0.1, paper: true, color: CONFETTI[i % CONFETTI.length] });
      }
    },
    update(dt) {
      let n = 0;
      for (let i = bits.length - 1; i >= 0; i--) {
        const b = bits[i];
        b.age += dt;
        if (b.age >= b.life) { bits[i] = bits[bits.length - 1]; bits.pop(); continue; }
        if (b.paper) { const drag = Math.exp(-1.6 * dt); b.vx *= drag; b.vz *= drag; b.vy = Math.max(b.vy - 13 * dt, -2.2); b.x += Math.sin(b.age * 5 + b.r) * dt * 0.9; } else b.vy -= 17 * dt;
        b.x += b.vx * dt; b.y += b.vy * dt; b.z += b.vz * dt; b.r += b.spin * dt;
        const s = b.size * Math.min(1, (1 - b.age / b.life) * 3);
        m.compose(at.set(b.x, b.y, b.z), turn.setFromEuler(angles.set(b.r, b.r * 0.7, b.paper ? b.r * 0.4 : 0)), size.set(s, b.paper ? s * 0.16 : s, s)).toArray(object.instanceMatrix.array, n * 16);
        b.color.toArray(object.instanceColor!.array, n * 3);
        n++;
      }
      object.count = n;
      object.visible = n > 0;
      if (n) object.instanceMatrix.needsUpdate = object.instanceColor!.needsUpdate = true;
    },
    dispose() { geometry.dispose(); material.dispose(); object.dispose(); object.removeFromParent(); },
  };
}
