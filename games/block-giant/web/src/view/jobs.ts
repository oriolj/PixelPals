/** What each job looks like, before, during and after. Props are blocks in the shared swarm. */
import * as THREE from 'three';
import type { Block, BlockSwarm, Crumbs } from '@shared/blocks/index.ts';
import { FLIGHT, HAND, JOBS, handPoint, type GameState, type KidIndex, type Task } from '../contract.ts';
import { clamp01, folk, hash, mix, smooth, type Boxes } from './boxes.ts';
import { SEA_END, SEA_Z } from './land.ts';
import type { Rig } from './rig.ts';

type V3 = THREE.Vector3;
interface XYZ { x: number; y: number; z: number }
export interface Scene {
  state: GameState; time: number; dt: number;
  swarm: BlockSwarm; solid: Boxes; glow: Boxes; crumbs: Crumbs; rig: Rig;
  /** Both hands, and the point between them, in the world. */
  hand(k: KidIndex): V3; between(): V3;
  /** Values that ease towards a target, by name. They start at the target. */
  ease(name: string, to: number, rate: number): number;
  /** Where the last throw was aimed. */
  aim: { x: number; y: number };
}
export type When = 'before' | 'now' | 'after';
type Cells = readonly (XYZ & { b: Block })[];

const cells = (r: number, at: (x: number, y: number, z: number) => Block | null): Cells => {
  const out: (XYZ & { b: Block })[] = [];
  for (let x = -r; x <= r; x++) for (let y = -r; y <= r; y++) for (let z = -r; z <= r; z++) {
    const b = at(x, y, z);
    if (b) out.push({ x, y, z, b });
  }
  return out;
};
const shell = (r: number, at: (x: number, y: number, z: number) => Block): Cells => cells(Math.ceil(r), (x, y, z) => {
  const d = Math.hypot(x, y, z);
  return d <= r && d > r - 1.35 ? at(x, y, z) : null;
});
const SUN = shell(2.5, (x, y, z) => ((x + y + z) & 1 ? 'yellow' : 'lamp'));
const BALL = shell(1.6, (x) => (x === 0 ? 'white' : 'red'));
const WHALE = cells(4, (x, y, z) => {
  if (Math.abs(y) > 1 || Math.abs(z) > 1 || x < -3 || (x === -3 && y > 0) || (x === 3 && (y !== 0 || z !== 0))) return null;
  return x === 4 ? (z === 0 && y >= 0 ? 'blue' : null) : y < 0 ? 'white' : 'blue';
});
const CLOUD = cells(3, (x, y, z) => (Math.hypot(x * 0.62, y * 1.25, z * 0.85) < 1.75 ? 'cloud' : null));
const VOLCANO = cells(5, (x, y, z) => {
  if (y < 0 || y > 4) return null;
  const r = Math.hypot(x, z), top = [4.7, 4.2, 3.5, 2.8, 2.2][y];
  if (r > top || r < top - 1.5) return null;
  return y === 4 ? 'orange' : hash(x + y * 9, z) < 0.25 ? 'cobble' : 'stone';
});
const CROWN = cells(2, (x, y, z) => { const d = Math.hypot(x, y * 1.15, z); return d < 2.3 && d > 0.9 ? 'leaves' : null; });

const m = new THREE.Matrix4(), v = new THREE.Vector3(), e = new THREE.Euler(), basis = new THREE.Matrix4();
/** A thing made of blocks, turned and scaled as one. Leaves its matrix in `basis` for eyes and so on. */
function thing(s: Scene, what: Cells, at: XYZ, scale = 1, rx = 0, ry = 0, rz = 0, glow = 0, swap?: (b: Block, i: number) => Block): void {
  basis.makeRotationFromEuler(e.set(rx, ry, rz, 'XYZ')).setPosition(at.x, at.y, at.z);
  what.forEach((c, i) => {
    v.set(c.x * scale, c.y * scale, c.z * scale).applyMatrix4(basis);
    s.swarm.add(swap ? swap(c.b, i) : c.b, v.x, v.y, v.z, scale, rx, ry, rz, glow);
  });
  basis.multiply(m.makeScale(scale, scale, scale));
}
/** Eyes and a mouth on the +z side of whatever thing() drew last. closed 0..1; mood -1 grumpy .. 1 happy. */
function face(s: Scene, z: number, y: number, closed: number, mood: number, size = 1): void {
  s.solid.base = basis.clone();
  for (const k of [-1, 1]) {
    const x = k * size;
    if (closed > 0.5) s.solid.add('#2b2b38', x, y, z, 0.8 * size, 0.18, 0.12);
    else {
      s.solid.add('#ffffff', x, y, z, 0.8 * size, 0.95 * size, 0.12);
      s.solid.add('#2b2b38', x, y - 0.05, z + 0.08, 0.42 * size, 0.6 * size, 0.1);
    }
    s.solid.add('#2b2b38', k * 0.52 * size, y - 1.05 * size + mood * 0.16, z + 0.02, 0.28 * size, 0.2 * size, 0.1);
  }
  s.solid.add('#2b2b38', 0, y - 1.05 * size - mood * 0.02, z + 0.02, 0.9 * size, 0.2 * size, 0.1);
  s.solid.base = null;
}
function tree(s: Scene, x: number, z: number, scale: number, bloom: number, id: number): void {
  const sway = Math.sin(s.time * 1.4 + id) * 0.05;
  for (let i = 0; i < 3; i++) s.swarm.add('wood', x + sway * i * scale, (i + 0.5) * scale, z, scale);
  thing(s, CROWN, { x: x + sway * 4 * scale, y: 4.4 * scale, z }, scale, 0, id, sway, 0,
    (b, i) => (bloom > 0.05 ? (hash(i, id) < 0.3 * bloom ? 'pink' : b) : hash(i, id) < 0.6 ? 'sand' : 'planks'));
}

/** Both hands hold something right now; null = the ordinary aim. */
export function holding(state: GameState): 'sun' | 'whale' | 'cloud' | 'ball' | null {
  if (state.phase !== 'task') return null;
  const task = state.tasks[state.leg], j = state.job, id = JOBS[task][j.step]?.id;
  switch (task) {
    case 'sun': return (id === 'find' && j.hand > 0) || id === 'lift' ? 'sun' : null;
    case 'whale': return (id === 'hug' && j.hand > 1) || id === 'carry' || (id === 'splash' && j.hand < 1) ? 'whale' : null;
    case 'volcano': return id === 'tuck' && j.hand === 1 ? 'cloud' : null;
    case 'forest': return (id === 'cloud' && j.hand > 0) || id === 'rain' ? 'cloud' : null;
    case 'catch': return id === 'throw' && j.caught && j.t > 1 ? 'ball' : null;
    default: return null;
  }
}

export function drawJob(s: Scene, task: Task, station: number, when: When): void {
  const steps = JOBS[task], { job } = s.state;
  const index = when === 'now' ? job.step : when === 'before' ? -1 : steps.length;
  DRAW[task](s, {
    when, station, index,
    id: when === 'now' ? steps[Math.min(index, steps.length - 1)].id : '',
    t: when === 'now' ? job.t : 99,
    held: when === 'now' && holding(s.state) !== null,
    past: (name) => index > steps.findIndex((x) => x.id === name),
    stomped(name) {
      const i = steps.findIndex((x) => x.id === name), need = steps[i].legs!;
      return index !== i ? +(index > i) : (job.legs[0] + job.legs[1]) / (need[0] + need[1]);
    },
  });
}
interface Now {
  when: When; station: number; index: number; id: string; t: number; held: boolean;
  /** Is that step over? */
  past(step: string): boolean;
  /** 0 before a step, its stomps while in it, 1 after. */
  stomped(step: string): number;
}
const every = (s: Scene, seconds: number): boolean => s.dt > 0 && s.time % seconds < s.dt;

const DRAW: Record<Task, (s: Scene, n: Now) => void> = {
  bridge(s, n) {
    const crossing = n.id === 'cross' ? n.t : n.past('cross') ? 99 : 0;
    for (let i = 0; i < 10; i++) {
      const k = (i % 2) as KidIndex, side = k ? 1 : -1;
      const start = new THREE.Vector3(side * (6.2 + (i >> 1) * 1.1), 0, n.station - 3 - (i % 3) * 1.3);
      const end = new THREE.Vector3((i - 4.5) * 1.7, 0, n.station + 14 + (i % 3));
      const u = (crossing - i * 0.5) / 4.2;
      if (u >= 1) { folk(s.solid, i, end.x, 0, end.z, 0, s.time, 1, 0, 1.2); continue; }
      if (u <= 0) { folk(s.solid, i, start.x, 0, start.z, 0, s.time, n.when === 'now' && i % 3 === 0 ? 1 : 0, 0, 1.2); continue; }
      const path = [
        start, s.rig.point('torso', side, -1, -2.6), s.rig.point('torso', side * 1.6, 4.4, -2.3),
        s.rig.point(`upper${k}`, 0, 0, 0).add(v.set(0, 1.2, 0)), s.hand(k).clone().add(v.set(0, 1, 0)), end,
      ];
      path[1].y = Math.max(path[1].y, 1);
      const f = u * (path.length - 1), a = Math.floor(f), p = path[a].clone().lerp(path[a + 1], f - a);
      folk(s.solid, i, p.x, p.y + Math.abs(Math.sin(f * 9)) * 0.35, p.z, 0, s.time, 0, 1, 1.2);
    }
  },

  sun(s, n) {
    const { time } = s, here = { x: 0.55 * HAND.x, y: 1.9, z: n.station + HAND.z + 1 };
    const shake = n.id === 'find' ? Math.sin(time * 20) * 0.06 * n.stomped('find') : 0;
    for (let i = 0; i < 14; i++) {
      const a = (i / 14) * Math.PI * 2;
      s.swarm.add(i % 5 === 0 ? 'pink' : 'leaves', here.x + Math.cos(a) * 3 + shake, 0.4 + (i % 2) * 0.35, here.z + Math.sin(a) * 2.4, 1.15, 0, a, 0);
    }
    if (n.when === 'after') return;
    const up = n.id === 'shine' ? smooth(n.t / 3.2) : 0;
    const hung = n.past('find') && !n.held;
    const p = n.held ? s.between().add(v.set(0, s.ease('sunUp', n.id === 'lift' ? 6 : 3, 3), 0)) : hung ? new THREE.Vector3(0, 21, n.station + 4) : new THREE.Vector3(here.x, here.y + Math.sin(time * 2) * 0.15, here.z);
    const c = {
      x: mix(s.ease('sunX', p.x, 9), -10, up), y: mix(s.ease('sunY', p.y, 9), 44, up), z: mix(s.ease('sunZ', p.z, 9), n.station - 26, up),
    };
    const size = 1 + up * 1.2, sad = n.index < 1 && !n.held;
    thing(s, SUN, c, size, 0, Math.sin(time) * 0.15, Math.sin(time * 1.3) * 0.08, 0.95);
    face(s, 2.62, 0.35, sad && time % 3 < 0.2 ? 1 : 0, sad ? -0.6 : 1, 0.95);
    s.glow.base = new THREE.Matrix4().makeTranslation(c.x, c.y, c.z);
    for (let i = 0; i < 12; i++) {
      const a = (i / 12) * Math.PI * 2 + time * 0.6, r = (3.9 + Math.sin(time * 5 + i * 2) * 0.25) * size;
      s.glow.add('#ffe27a', Math.cos(a) * r, Math.sin(a) * r, 0, 1.1 * size, 0.4 * size, 0.4, 0, 0, a);
    }
    s.glow.base = null;
  },

  whale(s, n) {
    const { time, solid } = s, sea = { x: 15, z: n.station + (SEA_Z + SEA_END) / 2 };
    let p: XYZ, ry = 0, rz = 0;
    if (n.when === 'before' || (n.id === 'hug' && !n.held)) {
      p = { x: 0, y: 0.2 + Math.sin(time * 2) * 0.12, z: n.station + 5.5 };
      rz = Math.sin(time * 6) * 0.05;
    } else if (n.held) {
      const c = s.between();
      p = { x: c.x, y: c.y + 0.7, z: c.z };
      ry = s.state.giant.yaw;
      rz = -s.state.giant.lean * 0.6 + Math.sin(time * 7) * 0.06;
    } else {
      // Three leaps out to sea, then round and round.
      const out = n.id === 'leap' ? n.t : 0, jump = Math.floor(out / 1.5), f = (out / 1.5) % 1;
      if (n.when === 'after' || out > 4.5) {
        const a = time * 0.5;
        p = { x: sea.x + Math.cos(a) * 5, y: -0.9 + Math.sin(time * 1.8) * 0.4, z: sea.z + Math.sin(a) * 7 };
        ry = -a + Math.PI / 2;
      } else {
        p = { x: 7 + (jump + f) * 3, y: -1 + Math.sin(f * Math.PI) * 7, z: n.station + 18 };
        rz = Math.cos(f * Math.PI) * -0.9; ry = Math.PI;
      }
      if (every(s, 1.5)) s.crumbs.burst({ x: p.x, y: 0.4, z: p.z, color: '#d8f4ff', count: 30, speed: 9 });
    }
    const at = { x: s.ease('whaleX', p.x, 11), y: s.ease('whaleY', p.y, 11), z: s.ease('whaleZ', p.z, 11) };
    thing(s, WHALE, at, 0.95, 0, ry, rz);
    solid.base = basis.clone();
    for (const k of [-1, 1]) {
      solid.add('#ffffff', -2, 0.45, k * 1.52, 0.75, 0.75, 0.1); solid.add('#2b2b38', -2.08, 0.42, k * 1.58, 0.4, 0.52, 0.1);
      solid.add('#2b2b38', -2.6, -0.42, k * 1.53, 1, 0.16, 0.08);
      solid.add('#ff9fb2', -1.1, -0.2, k * 1.53, 0.5, 0.3, 0.08);
      solid.add('#3f7fe8', 0.4, -0.6, k * 1.9, 1.4, 0.3, 1.2, Math.sin(time * 8) * 0.4 * k);
      solid.add('#3f7fe8', 4.4, 1.2, k * 0.95, 1.2, 0.4, 1.3, 0, 0, Math.sin(time * 8) * 0.3);
    }
    solid.base = null;
    if (every(s, 1.3)) s.crumbs.burst({ x: at.x, y: at.y + 2, z: at.z, color: '#d8f4ff', count: 8, speed: 5 });
  },

  volcano(s, n) {
    const { time } = s, c = { x: 9.5, y: 0.5, z: n.station };
    const calm = n.index < 0 ? 0 : n.index > 0 ? 1 : (n.stomped('rock') + s.state.job.hand / 3) / 2;
    const asleep = s.ease('doze', n.past('tuck') ? 1 : 0, 3), fuss = (1 - calm) * (1 - asleep);
    const breath = 1 + Math.sin(time * (asleep > 0.5 ? 1.6 : 4)) * 0.025;
    thing(s, VOLCANO, { x: c.x + Math.sin(time * 23) * 0.09 * fuss, y: c.y, z: c.z }, breath, 0, Math.PI / 2, 0);
    // The face looks at the camera; the giant leans over it from behind.
    face(s, 4.75, 1.9, asleep > 0.5 || time % 2.8 < 0.15 ? 1 : 0, mix(-1, 1, calm), 1.15);
    s.solid.base = basis.clone();
    for (const k of [-1, 1]) s.solid.add('#ff9fb2', k * 2.2, 0.9, 4.45, 0.8, 0.5, 0.2);
    s.solid.base = null;
    s.glow.add('#ffb347', c.x, 4.6, c.z, 2.6, 0.5, 2.6);
    if (fuss > 0.1 && every(s, 0.4 + calm)) s.crumbs.burst({ x: c.x, y: 6, z: c.z, color: hash(time) < 0.5 ? '#ff8f2e' : '#cfc7d6', count: 7, speed: 6 });
    if (n.past('rock')) {
      const h = handPoint(0.7, 0.75), tucked = n.past('tuck') || s.state.job.hand > 1;
      const to = tucked ? { x: c.x - 0.6, y: 6, z: c.z } : n.held ? s.between() : { x: h.z + 1, y: h.y + Math.sin(time * 1.5) * 0.3, z: c.z - h.x };
      const at = { x: s.ease('blanketX', to.x, 8), y: s.ease('blanketY', to.y, 8), z: s.ease('blanketZ', to.z, 8) };
      thing(s, CLOUD, at, 1.05 + 0.15 * asleep, 0, Math.PI / 2, 0);
    }
    if (asleep > 0.6) for (let i = 0; i < 3; i++) {
      const f = (time * 0.35 + i / 3) % 1, size = 0.8 * (1 - f);
      s.glow.add('#dfe9ff', c.x + 1 + Math.sin(f * 7 + i) * 0.5, 7.5 + f * 5, c.z - 2 - f * 2, size, size, size, f, f * 2, 0);
    }
  },

  forest(s, n) {
    const { time } = s, { job } = s.state, raining = n.id === 'rain', over = n.past('rain');
    for (const k of [0, 1] as const) {
      const g = s.ease(`grow${k}`, over ? 1 : raining ? job.legs[k] / 7 : 0, 5);
      ([[8, 10], [10.5, 5.5], [8.5, 1]] as const).forEach(([x, z], i) => {
        const own = clamp01(g * 1.6 - i * 0.3);
        tree(s, (k ? 1 : -1) * x, n.station + z, 0.42 + 0.95 * smooth(own), own, i + k * 3);
      });
    }
    if (n.when === 'after') return;
    // Until the job starts the cloud waits far above: lower down it would fill the picture on the way here.
    const free = handPoint(n.id === 'cloud' && job.target ? job.target.x : -0.6, 0.8), c = s.between();
    const to = over ? { x: 0, y: 36, z: n.station } : n.held ? { x: c.x * (raining ? 0.7 : 1), y: c.y + 3, z: c.z } : { x: free.x, y: n.when === 'before' ? 44 : free.y + Math.sin(time * 1.5) * 0.3, z: n.station + free.z };
    const p = { x: s.ease('cloudX', to.x, 6), y: s.ease('cloudY', to.y, over ? 1.2 : 7), z: s.ease('cloudZ', to.z, 7) };
    thing(s, CLOUD, p, 1.5, 0, 0, Math.sin(time * 2) * 0.05);
    face(s, 2.55, 0.25, time % 3 < 0.15 ? 1 : 0, 1, 0.6);
    if (raining) for (let i = 0; i < 60; i++) {
      const f = (time * 1.6 + hash(i)) % 1, side = i % 2 ? 1 : -1;
      s.glow.add('#8fd8ff', p.x * 0.4 + side * (2.5 + hash(i, 2) * 9), mix(p.y - 1, 0, f), n.station + 1 + hash(i, 3) * 10, 0.14, 0.8, 0.14);
    }
  },

  catch(s, n) {
    const { time } = s, { job, giant } = s.state, step = JOBS.catch[Math.max(0, Math.min(n.index, JOBS.catch.length - 1))];
    let p: XYZ = { x: 20, y: 9, z: n.station };
    if (n.when === 'now' && n.id === 'throw') {
      if (job.target) s.aim = job.target;
      const h = handPoint(s.aim.x, s.aim.y), end = { x: h.z, y: h.y, z: n.station - h.x }, f = clamp01(n.t / FLIGHT);
      if (n.held) { const c = s.between(); p = { x: c.x + 0.6, y: c.y, z: c.z }; }
      else if (n.t <= FLIGHT) p = { x: mix(20, end.x, f), y: mix(10, end.y, f) + Math.sin(f * Math.PI) * 6, z: mix(n.station, end.z, f) };
      else { const g = (n.t - FLIGHT) * 1.4; p = { x: end.x + g * 2, y: Math.max(1.6, end.y + 8 * g - 16 * g * g), z: end.z }; }
    } else if (n.when === 'now' && step.legs) {
      const k = step.legs[1] ? 1 : 0, f = job.legs[k] ? clamp01(giant.legs[k].since / 0.6) : 0;
      const hop = job.legs[k] ? 0 : Math.abs(Math.sin(time * 5)) * 0.5;
      p = { x: mix(5.4, 20, f), y: mix(1.55, 9, f) + Math.sin(f * Math.PI) * 5 + hop, z: mix(n.station + (k ? -2 : 2), n.station, f) };
    }
    const rate = n.id === 'throw' && !n.held ? 40 : 16;
    thing(s, BALL, { x: s.ease('ballX', p.x, rate), y: s.ease('ballY', p.y, rate), z: s.ease('ballZ', p.z, rate) }, 0.95, 0, 0, p.x * 0.5);
  },
};
