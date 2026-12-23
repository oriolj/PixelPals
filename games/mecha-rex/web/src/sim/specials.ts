/** The landmarks that do not just fall down: each has its own way of going. */
import type { Rng } from '@shared/rng.ts';
import { DAM, MAT, RIVER, W, type GameState, type Landmark, type Runaway } from '../contract.ts';
import { chunkOf, idx } from './grid.ts';
import type { Physics } from './physics.ts';
import { T } from './tuning.ts';

const HIT = 0.05; // this share of any part gone, or a solid bite out of it, and it goes off
export const WHEEL_R = 12;

export function createSpecials(state: GameState, physics: Physics, rng: Rng) {
  const events = () => physics.events;
  const clock = { flood: 0, geyser: 0, show: 0 };
  let home = { x: 0, z: 0 };
  let cracking = 0, dam: Landmark | null = null;

  /** Dark zigzags down the face of the dam, with water squirting out. */
  function crack(): void {
    for (let k = 0; k < 6; k++) {
      let x = DAM.x0 + 6 + Math.floor(((k + rng()) * (DAM.x1 - DAM.x0 - 12)) / 6);
      for (let y = DAM.height - 1; y >= 1; y--) {
        x += Math.floor(rng() * 3) - 1;
        for (const z of [DAM.z + 2, DAM.z + 3]) {
          const i = idx(x, y, z);
          if (state.vox[i]) { state.vox[i] = MAT.dark; state.versions[chunkOf(x, z)]++; }
        }
      }
      events().push({ type: 'splash', x, z: DAM.z + 5, size: 40 });
    }
  }

  function burst(l: Landmark): void {
    const main = state.structures[l.parts[0]];
    // three slabs of the middle topple south, and the lake follows them
    for (const [a, b] of [[DAM.x0 + 8, DAM.x0 + 20], [DAM.x0 + 21, DAM.x1 - 21], [DAM.x1 - 20, DAM.x1 - 8]]) {
      const cells: number[] = [];
      for (let y = 2; y <= main.y1; y++) for (let z = main.z0; z <= main.z1; z++) for (let x = a; x <= b; x++) if (state.owner[idx(x, y, z)] === l.parts[0] + 1) cells.push(idx(x, y, z));
      if (cells.length) physics.fall(cells, { x: (a + b) / 2, z: DAM.z - 20 });
    }
    physics.blast(l.x, 1, DAM.z + 1, 9, 260, 14);
    state.flood = { t: 0, front: DAM.z + 2 };
    state.slow = Math.max(state.slow, 1.4);
    events().push({ type: 'boom', x: l.x, y: 6, z: DAM.z + 2, size: 3 });
  }

  /** Takes a whole structure out of the city, as voxels around (cx, cy, cz). */
  function lift(n: number, cx: number, cy: number, cz: number): Float32Array {
    const st = state.structures[n], out: number[] = [];
    for (let y = st.y0; y <= st.y1; y++) for (let z = st.z0; z <= st.z1; z++) for (let x = st.x0; x <= st.x1; x++) {
      if (state.owner[idx(x, y, z)] === n + 1) out.push(x + 0.5 - cx, y + 0.5 - cy, z + 0.5 - cz, physics.remove(x, y, z));
    }
    return new Float32Array(out);
  }

  function scatter(r: Runaway, speed: number): void {
    const c = Math.cos(r.angle), s = Math.sin(r.angle);
    for (let k = 0; k < r.voxels.length; k += 4) {
      if (rng() > 0.6) continue;
      const x = r.voxels[k] * c - r.voxels[k + 1] * s, y = r.voxels[k] * s + r.voxels[k + 1] * c;
      physics.spawn(r.x + x, Math.max(0.5, r.y + y), r.z + r.voxels[k + 2], (rng() - 0.5) * speed, rng() * speed, (rng() - 0.5) * speed, r.voxels[k + 3]);
    }
  }

  function start(l: Landmark): void {
    l.done = true;
    events().push({ type: 'special', kind: l.kind, x: l.x, y: l.y, z: l.z });
    const main = state.structures[l.parts[0]];
    if (l.kind === 'dam') {
      dam = l; cracking = 1.5;
      crack();
    } else if (l.kind === 'rocket') {
      const x = (main.x0 + main.x1 + 1) / 2, y = (main.y0 + main.y1 + 1) / 2, z = (main.z0 + main.z1 + 1) / 2;
      home = { x, z };
      state.rocket = { x, y, z, angle: 0, t: 0, voxels: lift(l.parts[0], x, y, z) };
      physics.blast(x, 1, z, 6, 160, 12);
    } else if (l.kind === 'wheel') {
      const x = (main.x0 + main.x1 + 1) / 2, y = (main.y0 + main.y1 + 1) / 2, z = (main.z0 + main.z1 + 1) / 2;
      home = { x: x < W / 2 ? 1 : -1, z }; // it rolls towards the middle of town
      state.wheel = { x, y, z, angle: 0, t: 0, voxels: lift(l.parts[0], x, y, z) };
    } else if (l.kind === 'water') {
      state.geyser = { x: l.x, y: l.y - 4, z: l.z, t: 0 };
      physics.blast(l.x, l.y - 3, l.z, 5, 180, 12);
    } else if (l.kind === 'fireworks') {
      state.show = { x: l.x, y: l.y, z: l.z, t: 0 };
      physics.blast(l.x, 6, l.z, 7, 250, 14);
    } else if (l.kind === 'gas') {
      state.fuse = { x: l.x, y: l.y / 2, z: l.z, t: 1.3 };
    } else if (l.kind === 'power') {
      state.blackout = { x: l.x, z: l.z, r: 0, t: 0 };
      physics.blast(l.x, 4, l.z, 10, 700, 15);
      events().push({ type: 'boom', x: l.x, y: 6, z: l.z, size: 3 });
    }
  }

  physics.struck = (n) => {
    for (const l of state.landmarks) {
      if (l.done || !l.parts.includes(n)) continue;
      const st = state.structures[n];
      if (st.total - st.alive >= Math.min(60, st.total * HIT)) start(l);
      // until then it stands, whatever has been nibbled off it
      return !l.done;
    }
    return false;
  };

  function step(dt: number): void {
    if (dam && (cracking -= dt) <= 0) { burst(dam); dam = null; }
    const f = state.flood;
    if (f) {
      f.t += dt;
      const end = RIVER.z0;
      f.front = Math.min(end, f.front + dt * 17);
      if ((clock.flood += dt) > 0.22 && f.front < end) {
        clock.flood = 0;
        // the wave knocks out the feet of what it meets, and carries pieces off
        for (let k = 0; k < 2; k++) physics.blast(DAM.x0 + 3 + rng() * (DAM.x1 - DAM.x0 - 6), 1, f.front, 3.4, 34, 6, 2);
      }
      const d = state.debris;
      if (f.t < 12) for (let i = 0; i < d.count; i++) {
        const x = d.pos[i * 3], z = d.pos[i * 3 + 2];
        if (d.pos[i * 3 + 1] > 2.2 || x < DAM.x0 || x > DAM.x1 || z < DAM.z || z > f.front) continue;
        d.vel[i * 3 + 2] += (13 - d.vel[i * 3 + 2]) * dt * 3;
        d.vel[i * 3 + 1] += 40 * dt; // afloat
        d.age[i] = Math.min(d.age[i], 4);
      }
      if (f.t > 16) state.flood = null;
    }
    const r = state.rocket;
    if (r) {
      r.t += dt;
      const up = Math.max(0, r.t - 1.2);
      const spiral = Math.min(16, up * 4);
      r.x = home.x + Math.sin(up * 4.2) * spiral;
      r.z = home.z + (Math.cos(up * 4.2) - 1) * spiral * 0.6;
      r.y += dt * Math.min(6, up * 3);
      r.angle = Math.sin(up * 4.2 + 1.6) * Math.min(0.9, up * 0.4);
      if (r.t > 6) {
        for (let k = 0; k < 8; k++) events().push({ type: 'firework', x: r.x + (rng() - 0.5) * 24, y: r.y - 6 + rng() * 10, z: r.z + (rng() - 0.5) * 18, color: k % 3 });
        events().push({ type: 'boom', x: r.x, y: r.y, z: r.z, size: 3 });
        scatter(r, 22);
        for (let k = 0; k < 6; k++) physics.blast(home.x + (rng() - 0.5) * 36, 3, home.z + (rng() - 0.5) * 36, 4.5, 120, 11);
        state.rocket = null;
      }
    }
    const w = state.wheel;
    if (w) {
      w.t += dt;
      const v = home.x * Math.min(13, w.t * 7);
      w.x += v * dt;
      w.y += (WHEEL_R + 0.5 - w.y) * Math.min(1, dt * 6);
      w.angle -= (v * dt) / WHEEL_R;
      if (Math.floor(w.t * 12) !== Math.floor((w.t - dt) * 12)) {
        physics.blast(w.x + home.x * 6, 3, w.z, 4.5, 70, 11);
        physics.blast(w.x + home.x * 9, 10, w.z, 4, 50, 11);
      }
      if (w.t > 9 || w.x < 8 || w.x > W - 8) {
        scatter(w, 14);
        events().push({ type: 'boom', x: w.x, y: 4, z: w.z, size: 3 });
        state.wheel = null;
      }
    }
    const g = state.geyser;
    if (g) {
      g.t += dt;
      if ((clock.geyser += dt) > 0.3) {
        clock.geyser = 0;
        const a = rng() * 6.283, far = 3 + g.t * 1.6;
        physics.blast(g.x + Math.cos(a) * far, 1, g.z + Math.sin(a) * far, 3, 30, 9, 3);
        events().push({ type: 'splash', x: g.x + Math.cos(a) * far, z: g.z + Math.sin(a) * far, size: 60 });
      }
      if (g.t > 9) state.geyser = null;
    }
    const s = state.show;
    if (s) {
      s.t += dt;
      if ((clock.show += dt) > 0.24) {
        clock.show = 0;
        const x = s.x + (rng() - 0.5) * 34, z = s.z + (rng() - 0.5) * 34;
        events().push({ type: 'firework', x, y: 8 + rng() * 20, z, color: Math.floor(rng() * 3) });
        if (rng() < 0.5) physics.blast(x, 3, z, 3.5, 60, 12);
      }
      if (s.t > 9) state.show = null;
    }
    const b = state.fuse;
    if (b && (b.t -= dt) <= 0) {
      state.fuse = null;
      events().push({ type: 'boom', x: b.x, y: b.y, z: b.z, size: 5 });
      physics.blast(b.x, 3, b.z, 17, 2000, 20);
      physics.kick(b.x, b.z, 20, 140);
      state.slow = Math.max(state.slow, T.slowTime);
    }
    const dark = state.blackout;
    if (dark) {
      dark.r = Math.min(400, dark.r + dt * 55);
      if ((dark.t += dt) > 30) state.blackout = null; // the mains come back
    }
  }
  return { step };
}
