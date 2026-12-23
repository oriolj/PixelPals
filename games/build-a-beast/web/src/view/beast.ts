/** One figure: its solid blocks, the piece on the hook, its ghosts, and how it moves once it is alive. */
import * as THREE from 'three';
import { kit, type Block, type BlockWorld } from '@shared/blocks/index.ts';
import type { Figure, Model, Seat, Vec3 } from '../contract.ts';
import { MODELS } from '../models/index.ts';
import { ease, mix, PI, smooth } from './util.ts';

const OFF = 8; // keeps every voxel of a part inside one chunk of the kit
const ONE = new THREE.Vector3(1, 1, 1);

interface Limb { group: THREE.Group; world: BlockWorld; pivot: Vec3 }
export interface Move { t: number; speed: number; pitch?: number; roll?: number; squash?: number; roar?: number; dance?: number }

export class Beast {
  readonly root = new THREE.Group();   // on the ground, turned by the scene
  readonly body = new THREE.Group();   // bobs, leans and squashes
  readonly model: Model;
  readonly top: number;
  readonly wide: number;
  /** The height of its highest block or rider's hat. */
  readonly peak: number;
  private limbs: Limb[];
  private shown: (Block | null)[];
  private inLimb: number[] = [];       // which limb holds each voxel now
  private alive = false;
  private riderLimb: number[];
  /** The best place to be seen, for the one rider of the parade: high up, on more than a single block. */
  private perch = -1;
  private stretch = 0;
  /** Good camera sides: for the mounting in front, and for the ride from behind. */
  readonly frontYaw: number;
  readonly rearYaw: number;
  /** Set when a cell has just been filled: the scene draws the pop. */
  readonly fresh: number[] = [];
  /** The piece on the hook: the same blocks, hung somewhere else. */
  readonly hook = new THREE.Group();
  private hookWorld = kit.createWorld();
  private hookPart = -1;

  constructor(readonly parent: THREE.Object3D, readonly figure: Figure) {
    this.model = MODELS[figure.model];
    const { voxels, parts } = this.model;
    this.top = Math.max(...voxels.map((v) => v.y)) + 1;
    this.peak = Math.max(this.top + 1, ...this.model.riders.map((r) => r[1] + 3.2));
    this.wide = Math.max(...voxels.map((v) => Math.abs(v.x))) + 0.5;
    this.root.add(this.body);
    this.limbs = parts.map((p) => {
      const group = new THREE.Group(), world = kit.createWorld();
      group.position.set(...p.pivot);
      world.object.position.set(-p.pivot[0] - OFF - 0.5, -p.pivot[1], -p.pivot[2] - OFF - 0.5);
      group.add(world.object);
      this.body.add(group);
      return { group, world, pivot: p.pivot };
    });
    this.hookWorld.object.position.set(-OFF - 0.5, 0, -OFF - 0.5);
    this.hook.add(this.hookWorld.object);
    this.hook.visible = false;
    this.shown = voxels.map(() => null);
    this.inLimb = voxels.map(() => 0);
    this.riderLimb = this.model.riders.map(([x, y, z]) => {
      let best = 0, least = Infinity;
      voxels.forEach((v) => { const d = Math.hypot(v.x - x, v.y + 1 - y, v.z - z); if (d < least) { least = d; best = v.part; } });
      return parts[best].motion === 'head' ? best : 0;
    });
    this.frontYaw = this.viewFrom([0.4, -0.4, 0.8, -0.8, 1.15, -1.15], 0.46);
    this.rearYaw = this.viewFrom([0.3, -0.3, 0.5, -0.5, 0.1, 0.75, -0.75].map((y) => PI + y), 0.5) - PI;
    parent.add(this.root, this.hook);
    this.sync(true);
    this.fresh.length = 0;
  }
  dispose(): void {
    for (const l of this.limbs) l.world.dispose();
    this.hookWorld.dispose();
    this.root.removeFromParent(); this.hook.removeFromParent();
  }

  /** Copy what changed. While it is being built everything is one lump, so its corners shade well. */
  sync(quiet = false): void {
    const { voxels } = this.model, { cells, colors } = this.figure;
    for (let i = 0; i < voxels.length; i++) {
      const want = cells[i] === 2 ? colors[i] : null;
      if (this.shown[i] === want) continue;
      const v = voxels[i];
      this.limbs[this.inLimb[i]].world.set(v.x + OFF, v.y, v.z + OFF, want);
      if (!this.shown[i] && !quiet) this.fresh.push(i);
      this.shown[i] = want;
    }
  }
  setAlive(on: boolean): void {
    if (on === this.alive) return;
    this.alive = on;
    const { voxels, parts } = this.model;
    voxels.forEach((v, i) => {
      const limb = on && parts[v.part].motion !== 'none' ? v.part : 0;
      if (limb === this.inLimb[i]) return;
      this.limbs[this.inLimb[i]].world.set(v.x + OFF, v.y, v.z + OFF, null);
      this.limbs[limb].world.set(v.x + OFF, v.y, v.z + OFF, this.shown[i]);
      this.inLimb[i] = limb;
    });
  }
  /** Which big piece hangs on the hook, -1 none. */
  hang(part: number): void {
    this.hook.visible = part >= 0;
    if (part === this.hookPart) return;
    this.hookPart = part;
    this.hookWorld.clear();
    if (part >= 0) this.model.voxels.forEach((v, i) => { if (v.part === part) this.hookWorld.set(v.x + OFF, v.y, v.z + OFF, this.figure.colors[i]); });
  }
  /** From which side (model space, 0 = its face) most riders can be seen, trying `yaws` in order of preference. */
  viewFrom(yaws: readonly number[], pitch: number): number {
    const cells = new Set(this.model.voxels.map((v) => `${v.x},${v.y},${v.z}`));
    let best = yaws[0], most = -Infinity;
    yaws.forEach((yaw, i) => {
      let score = -i * 0.2;
      const dx = Math.sin(yaw) * Math.cos(pitch), dy = Math.sin(pitch), dz = Math.cos(yaw) * Math.cos(pitch);
      for (const [x, y, z] of this.model.riders) for (const up of [0.8, 1.7]) {
        // neither blocks nor another rider in between
        let open = !this.model.riders.some(([a, b, c]) => {
          const d = (a - x) * dx + (b - y) * dy + (c - z) * dz;
          return d > 0.5 && Math.hypot(a - x - dx * d, (b - y - dy * d) * 0.5, c - z - dz * d) < 0.8;
        });
        for (let d = 0.6; d < 14 && open; d += 0.3) open = !cells.has(`${Math.round(x + dx * d)},${Math.floor(y + up + dy * d)},${Math.round(z + dz * d)}`);
        if (open) score += 1;
      }
      if (score > most) { most = score; best = yaw; }
    });
    return best;
  }
  /** Top centre of a part, where the hook holds it. */
  grip(part: number): Vec3 {
    const all = this.model.voxels.filter((v) => v.part === part), top = Math.max(...all.map((v) => v.y));
    const mean = (k: 'x' | 'z') => all.reduce((n, v) => n + v[k], 0) / all.length;
    return [mean('x'), top + 1, mean('z')];
  }
  update(dt: number): void {
    for (const l of this.limbs) l.world.update(dt);
    this.hookWorld.update(dt);
  }

  rest(): void {
    this.body.position.set(0, 0, 0); this.body.rotation.set(0, 0, 0); this.body.scale.copy(ONE);
    this.limbs.forEach((l) => { l.group.position.set(...l.pivot); l.group.rotation.set(0, 0, 0); l.group.scale.copy(ONE); });
  }

  /** Alive: t = seconds on its own clock (or beats, for a dance), speed in units per second. */
  move({ t, speed, pitch = 0, roll = 0, squash = 0, roar = 0, dance = 0 }: Move, dt: number): void {
    this.rest();
    const { gait, parts } = this.model, go = Math.min(1, speed / 6);
    const w = t * (gait === 'hop' ? 7 : gait === 'walk' ? 8.5 : 5), s = Math.sin(w), b = this.body;
    this.stretch += (squash - this.stretch) * ease(24, dt);
    let wide = 1 + this.stretch * 0.3, tall = 1 - this.stretch * 0.34, long = wide;
    if (gait === 'walk') { b.position.y = Math.abs(s) * 0.28 * go; b.rotation.z = s * 0.045 * go; b.rotation.x = Math.cos(w * 2) * 0.02 * go; }
    if (gait === 'hop') {
      const up = Math.abs(Math.sin(w / 2 * 1.4)), land = 1 - smooth(up * 3);
      b.position.y = up * 1.3 * go; tall *= 1 - land * 0.16 * go; wide *= 1 + land * 0.1 * go; long = wide; b.rotation.z = Math.sin(w * 0.7) * 0.07 * go;
    }
    if (gait === 'fly') { b.position.y = 1.7 * go + Math.sin(t * 3) * 0.4; b.rotation.x = Math.sin(t * 3 + 1) * 0.05; }
    if (gait === 'float') { b.position.y = 0.9 + Math.sin(t * 2.4) * 0.45; b.rotation.x = Math.cos(t * 2.4) * 0.06; b.rotation.z = Math.sin(t * 1.7) * 0.05; }
    if (gait === 'slide') { const k = Math.sin(t * 6) * 0.09 * (0.3 + go); long *= 1 + k; tall *= 1 - k * 0.7; }
    if (gait === 'roll') { b.position.y = Math.abs(Math.sin(t * 17)) * 0.07 * go; b.rotation.z = Math.sin(t * 9) * 0.015 * go; }
    if (dance) {
      const beat = t * PI, hop = Math.abs(Math.sin(beat));
      b.position.y += hop * 0.8 * dance; b.rotation.z += Math.sin(beat) * 0.13 * dance; b.rotation.y = Math.sin(beat / 2) * 0.22 * dance;
      tall *= mix(1, 0.92 + hop * 0.12, dance);
    }
    b.rotation.x += pitch; b.rotation.z += roll;
    b.scale.set(wide, tall, long);

    parts.forEach((p, i) => {
      const g = this.limbs[i].group, r = g.rotation, side = p.motion.endsWith('L') ? -1 : 1;
      const step = p.motion === 'legB' ? w + PI : w;
      switch (p.motion) {
        case 'legA': case 'legB':
          if (gait === 'float') { r.x = Math.sin(t * 3 + i) * 0.2; r.z = Math.sin(t * 2.2 + i * 1.7) * 0.16; } // tentacles
          else if (gait === 'fly') r.x = 0.3 * go + Math.sin(t * 3 + i) * 0.1;
          else if (gait === 'hop') r.x = -Math.abs(Math.sin(w * 0.7)) * 0.3 * go;
          else { g.position.z += Math.sin(step) * 0.75 * go; g.position.y += Math.max(0, Math.cos(step)) * 0.6 * go; }
          if (dance) g.position.y += Math.max(0, Math.sin(t * PI + (p.motion === 'legB' ? PI : 0))) * 0.5 * dance;
          break;
        case 'head':
          r.x = Math.sin(t * 2.3) * 0.05 - roar * 0.2;
          r.y = Math.sin(t * 0.9) * 0.1; r.z = Math.sin(t * 1.3) * 0.05;
          break;
        case 'tail': r.y = Math.sin(t * 6) * 0.28; r.x = Math.sin(t * 3.1) * 0.08; break;
        case 'wingL': case 'wingR': r.z = side * (0.1 + Math.sin(t * (gait === 'fly' ? 7 : 11)) * (gait === 'fly' ? 0.42 : 0.24) + roar * 0.3); break;
        case 'armL': case 'armR': r.z = side * (0.12 + Math.sin(t * 5 + (side > 0 ? 0 : 1)) * 0.2 + roar * 0.35); r.x = Math.sin(t * 4 + side) * 0.14; break;
        case 'spin': r.x = t * speed / 1.5; break;
        case 'scoop': r.x = -0.12 + Math.sin(t * 2.2) * 0.14 - roar * 0.35; break;
        case 'flame': { const k = 1 + Math.sin(t * 31) * 0.08 + Math.sin(t * 23) * 0.08 + roar * 0.4; g.scale.set(1 + (k - 1) * 0.4, k, k); break; }
        default:
      }
    });
  }

  /** A voxel's centre (plus an offset) and its turn, in the world. Call after matrices are fresh. */
  voxelMatrix(i: number, out: THREE.Matrix4, dx = 0, dy = 0, dz = 0): THREE.Matrix4 {
    const v = this.model.voxels[i], l = this.limbs[this.inLimb[i]];
    return out.makeTranslation(v.x + dx - l.pivot[0], v.y + 0.5 + dy - l.pivot[1], v.z + dz - l.pivot[2]).premultiply(l.group.matrixWorld);
  }
  /** swap: seen from behind, the two children change places, so blue stays on the left. */
  riderMatrix(seat: Seat, out: THREE.Matrix4, swap = false): THREE.Matrix4 {
    const { riders } = this.model;
    if (swap && seat && riders[1][0] < riders[2][0]) seat = seat === 1 ? 2 : 1;
    const [x, y, z] = this.model.riders[seat], l = this.limbs[this.alive ? this.riderLimb[seat] : 0];
    return out.makeTranslation(x - l.pivot[0], y - l.pivot[1], z - l.pivot[2]).premultiply(l.group.matrixWorld);
  }
  private findPerch(): number {
    const { voxels } = this.model, cells = new Set(voxels.map((v) => `${v.x},${v.y},${v.z}`)), decos = this.figure.decos;
    const has = (x: number, y: number, z: number) => cells.has(`${x},${y},${z}`);
    const score = (v: (typeof voxels)[number]) => v.y - Math.abs(v.x) * 0.1
      + 0.6 * [[1, 0], [-1, 0], [0, 1], [0, -1]].filter(([x, z]) => has(v.x + x, v.y, v.z + z)).length
      - (has(v.x, v.y + 1, v.z) ? 50 : 0) - (has(v.x, v.y + 1, v.z + 1) || has(v.x, v.y + 1, v.z + 2) ? 3 : 0)
      - (decos.some((d) => { const o = voxels[d.voxel]; return Math.abs(o.x - v.x) < 2 && o.y + d.ny >= v.y && o.z >= v.z - 1; }) ? 2 : 0);
    return voxels.reduce((best, v, i) => (score(v) > score(voxels[best]) ? i : best), 0);
  }
  perchMatrix(out: THREE.Matrix4): THREE.Matrix4 {
    if (this.perch < 0) this.perch = this.findPerch();
    return this.voxelMatrix(this.perch, out, 0, 0.5, 0);
  }
  mouth(out: THREE.Vector3): THREE.Vector3 { return out.set(...this.model.mouth).applyMatrix4(this.body.matrixWorld); }
}
