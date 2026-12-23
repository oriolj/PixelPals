/** Pooled effects. Opaque chunky puffs, stars, shards and sparks: cheap to fill, nice to see. */
import * as THREE from 'three';
import { Batch } from './batch.ts';

export type Kind = 'puff' | 'star' | 'shard' | 'spark';
const KINDS: Kind[] = ['puff', 'star', 'shard', 'spark'];
const F = 14; // x y z vx vy vz life max size grow gravity spin seed drag

const pos = new THREE.Vector3();

class Pool {
  data: Float32Array;
  color: THREE.Color[];
  next = 0;
  alive = 0;
  constructor(readonly cap: number, readonly batch: Batch) {
    this.data = new Float32Array(cap * F);
    this.color = Array.from({ length: cap }, () => new THREE.Color(1, 1, 1));
  }
}

export class Particles {
  private pools: Record<Kind, Pool>;
  constructor(batches: Record<Kind, Batch>, caps: Record<Kind, number>) {
    this.pools = {} as Record<Kind, Pool>;
    for (const k of KINDS) this.pools[k] = new Pool(caps[k], batches[k]);
  }

  /** The oldest one is recycled when the pool is full. */
  emit(kind: Kind, x: number, y: number, z: number, vx: number, vy: number, vz: number, life: number, size: number, gravity: number, tint: THREE.Color, grow = 0, drag = 0.6) {
    const p = this.pools[kind], d = p.data, i = p.next * F;
    p.color[p.next].copy(tint);
    p.next = (p.next + 1) % p.cap;
    d[i] = x; d[i + 1] = y; d[i + 2] = z; d[i + 3] = vx; d[i + 4] = vy; d[i + 5] = vz;
    d[i + 6] = life; d[i + 7] = life; d[i + 8] = size; d[i + 9] = grow; d[i + 10] = gravity;
    d[i + 11] = (Math.random() - 0.5) * 9; d[i + 12] = Math.random() * 6.28; d[i + 13] = drag;
  }

  /** count particles in all directions, biased up */
  burst(kind: Kind, at: THREE.Vector3, count: number, speed: number, up: number, life: number, size: number, gravity: number, tint: THREE.Color, spread = 0.3, grow = 0, vz = 0) {
    for (let i = 0; i < count; i++) {
      const a = Math.random() * 6.283, r = Math.sqrt(Math.random());
      const sp = speed * (0.45 + 0.55 * Math.random());
      this.emit(kind, at.x + Math.cos(a) * r * spread, at.y + Math.random() * spread, at.z + Math.sin(a) * r * spread,
        Math.cos(a) * sp, up * (0.4 + 0.6 * Math.random()), Math.sin(a) * sp + vz, life * (0.6 + 0.4 * Math.random()), size * (0.6 + 0.6 * Math.random()), gravity, tint, grow);
    }
  }
  /** a full sphere, for fireworks */
  shell(kind: Kind, at: THREE.Vector3, count: number, speed: number, life: number, size: number, tint: THREE.Color) {
    for (let i = 0; i < count; i++) {
      const y = 1 - (2 * (i + 0.5)) / count, r = Math.sqrt(1 - y * y), a = i * 2.39996;
      const s = speed * (0.92 + 0.16 * Math.random());
      this.emit(kind, at.x, at.y, at.z, Math.cos(a) * r * s, y * s, Math.sin(a) * r * s, life * (0.8 + 0.3 * Math.random()), size, 3.2, tint, 0, 1.5);
    }
  }

  clear() { for (const k of KINDS) this.pools[k].data.fill(0); }

  update(dt: number) {
    for (const k of KINDS) {
      const { data: d, cap, batch, color } = this.pools[k];
      batch.begin();
      for (let n = 0; n < cap; n++) {
        const i = n * F;
        if (d[i + 6] <= 0) continue;
        d[i + 6] -= dt;
        if (d[i + 6] <= 0) continue;
        const drag = Math.exp(-d[i + 13] * dt);
        d[i + 3] *= drag; d[i + 5] *= drag; d[i + 4] = d[i + 4] * drag - d[i + 10] * dt;
        d[i] += d[i + 3] * dt; d[i + 1] += d[i + 4] * dt; d[i + 2] += d[i + 5] * dt;
        const f = d[i + 6] / d[i + 7];
        const age = 1 - f;
        const inn = Math.min(1, age * 9 + 0.35);
        const size = (d[i + 8] + d[i + 9] * age) * inn * (f < 0.55 ? f / 0.55 : 1);
        const w = d[i + 12] + d[i + 11] * age * d[i + 7];
        pos.set(d[i], d[i + 1], d[i + 2]);
        if (k === 'puff') batch.add(pos, 0, w * 0.3, 0, size, size, size, color[n]);
        else if (k === 'star') batch.add(pos, 0, Math.sin(w) * 0.6, w * 0.5, size, size, size, color[n]);
        else batch.add(pos, w, w * 0.7, 0, size, size, size, color[n]);
      }
      batch.end();
    }
  }
}
