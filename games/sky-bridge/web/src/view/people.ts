/** Everybody who walks: the three players with their stacks and clouds, the sheep, the helper bird. */
import * as THREE from 'three';
import type { Actor, BlockStage, BlockSwarm, Pose } from '@shared/blocks/contract.ts';
import { kit, SEAT_COLORS } from '@shared/blocks/index.ts';
import { KIDS, PARTY_BPM, slidePoint, type GameEvent, type GameState, type Kid, type Mode, type Vec } from '../contract.ts';
import { clamp, frame, hash, mix, pop, type Paint } from './paint.ts';

const m = new THREE.Matrix4();
export const STACK_SCALE = 0.42;

export class People {
  private crew: Actor[];
  private flock: Actor[] = [];
  private cheer = [0, 0, 0];
  private cloudLeft: { x: number; y: number; z: number; t: number }[] = [];

  constructor(stage: BlockStage, private home: THREE.Object3D) {
    const xray = kit.createXRay(stage);
    this.crew = (['grownup', 'heroA', 'heroB'] as const).map((id, seat) => {
      const a = kit.createActor(id, 'own');
      a.setSeatColor(SEAT_COLORS[seat]);
      home.add(a.object);
      if (seat) xray.add(a, SEAT_COLORS[seat]); // the grown-up is always behind the cart: slivers of arm help nobody
      return a;
    });
  }
  /** Actors start in place on a new run. */
  reset(): void { this.cheer.fill(0); this.cloudLeft.length = 0; }

  events(s: GameState, events: readonly GameEvent[]): void {
    for (const e of events) {
      if (e.type === 'dance' || e.type === 'twirl') this.cheer[e.seat] = 0.9;
      else if (e.type === 'firework') this.cheer[e.seat] = 0.7;
      else if (e.type === 'bridge' || e.type === 'open') this.cheer.fill(1.2);
      else if (e.type === 'gem') this.cheer[e.kid + 1] = 0.5;
      else if (e.type === 'back') { const k = e.seat ? s.kids[e.seat - 1 as 0 | 1] : s.cart; this.cloudLeft.push({ x: k.x, y: k.y - 0.5, z: k.z, t: 0 }); }
    }
  }

  update(s: GameState, blocks: BlockSwarm, p: Paint, dt: number, time: number): void {
    this.cheer.forEach((c, i) => { this.cheer[i] = c - dt; });
    const beat = (s.phase === 'party' ? s.phaseTime : s.time) * (PARTY_BPM / 60);
    // the grown-up
    const c = s.cart, g = this.crew[0], speed = Math.hypot(c.vx, c.vz);
    g.object.position.set(c.grownup.x, c.grownup.y, c.grownup.z);
    g.object.rotation.y = c.grownup.face + s.slide.twirl[0] * Math.PI * 2 * +(s.phase === 'slide');
    g.pose = s.phase === 'party' ? (this.cheer[0] > 0 ? 'cheer' : 'dance') : this.special(c.mode, 0) ?? (s.phase === 'treasure' ? (this.cheer[0] > 0 ? 'cheer' : 'wave') : this.cheer[0] > 0 && speed < 1 ? 'cheer' : 'push');
    g.speed = s.phase === 'travel' ? speed : 0;
    g.beat = beat;
    g.update(dt);
    if (c.mode === 'cloud' || c.mode === 'fall') cloud(p, c.x - 0.6, this.under(c.mode, c.modeTime, c.y), c.z, 2.5, c.modeTime, c.mode, time);

    for (const i of KIDS) {
      const k = s.kids[i], a = this.crew[i + 1];
      a.object.visible = k.present;
      if (!k.present) continue;
      a.object.position.set(k.x, k.y, k.z);
      a.object.rotation.y = k.face + (s.phase === 'slide' ? s.slide.twirl[i + 1] * Math.PI * 2 : 0);
      a.speed = Math.hypot(k.vx, k.vz);
      a.beat = beat;
      a.pose = this.kidPose(s, k, i + 1);
      a.setTool(k.act === 'mine' && k.actTime < 0.5 ? 'pick' : 'none');
      a.update(dt);
      this.stack(k, a.height, blocks, time);
      if (s.phase === 'travel' || s.phase === 'slide') pointer(p, k.x, k.y + a.height + 0.55 + k.stack.length * STACK_SCALE * 1.02, k.z, SEAT_COLORS[i + 1], time + i);
      if (k.mode === 'cloud' || k.mode === 'fall') cloud(p, k.x, this.under(k.mode, k.modeTime, k.y), k.z, 1.7, k.modeTime, k.mode, time);
    }
    if (s.phase === 'slide') this.sleds(s, p);
    for (const o of this.cloudLeft) {
      o.t += dt;
      const u = o.t / 0.9;
      if (u < 1) cloud(p, o.x + u * 1.2, o.y - u * u * 5, o.z + u * 1.5, 1.6 * (1 - u * 0.6), 9, 'cloud', time);
    }
    this.cloudLeft = this.cloudLeft.filter((o) => o.t < 0.9);
    this.sheep(s, p, dt, beat);
    bird(s, blocks, p, time);
  }

  private special(mode: Mode, seat: number): Pose | null {
    switch (mode) {
      case 'fall': return 'fall';
      case 'cloud': return 'laugh';
      case 'fly': return 'cheer';
      case 'slide': return this.cheer[seat] > 0 ? 'cheer' : 'sit';
      case 'walk': return null;
    }
  }
  private kidPose(s: GameState, k: Kid, seat: number): Pose {
    const mode = this.special(k.mode, seat);
    if (mode) return mode;
    if (k.act === 'mine' && k.actTime < 0.38) return 'mine';
    if (k.act === 'place' && k.actTime < 0.32) return 'place';
    if (k.air) return 'cheer';
    const v = Math.hypot(k.vx, k.vz);
    if (s.phase === 'party' && v < 0.6) return this.cheer[seat] > 0 ? 'cheer' : 'dance';
    if (k.stack.length) return 'carry';
    if (k.act === 'play' && k.actTime < 0.6) return 'wave';
    if (v > 0.6) return v > 3 ? 'run' : 'walk';
    return this.cheer[seat] > 0 ? 'cheer' : s.phase === 'treasure' ? 'wave' : 'idle';
  }

  /** The cloud waits below, then carries. */
  private under(mode: Mode, t: number, y: number): number { return mode === 'fall' ? y - 0.55 - Math.max(0, 3.2 - t * 5) : y - 0.5; }

  /** Blocks on the head: they sway with the walk, the top one hops when it arrives. */
  private stack(k: Kid, height: number, blocks: BlockSwarm, time: number): void {
    const v = Math.hypot(k.vx, k.vz), n = k.stack.length;
    for (let i = 0; i < n; i++) {
      const sway = Math.sin(time * 9 + i * 0.5) * 0.018 * Math.min(1, v / 3) * (i + 1), fresh = i === n - 1 && k.act === 'mine' && k.actTime < 0.25 ? pop(k.actTime / 0.25) : 1;
      blocks.add(k.stack[i], k.x + Math.cos(k.face) * sway - Math.sin(k.face) * v * 0.006 * i, k.y + height + 0.18 + (i + 0.5) * STACK_SCALE * 1.02, k.z - Math.sin(k.face) * sway - Math.cos(k.face) * v * 0.006 * i,
        STACK_SCALE * fresh, 0, k.face + (hash(i, 7) - 0.5) * 0.3, 0, 0.12);
    }
  }

  /** Little cloud cushions for the rainbow. */
  private sleds(s: GameState, p: Paint): void {
    for (const seat of [0, 1, 2] as const) {
      const o: Vec = seat ? s.kids[seat - 1 as 0 | 1] : s.cart.grownup;
      if (seat && !s.kids[seat - 1 as 0 | 1].present) continue;
      for (let i = 0; i < 8; i++) p.box.add(SEAT_COLORS[seat], o.x + Math.cos(i * 0.785) * 0.82, o.y + 0.1, o.z + Math.sin(i * 0.785) * 0.82, 0.16, 0.14, 0.66, 0, -i * 0.785, 0, 0.6);
      for (let i = 0; i < 5; i++) p.ball.add('#ffffff', o.x + Math.cos(i * 1.26) * 0.45, o.y + 0.12, o.z + Math.sin(i * 1.26) * 0.45, 0.72, 0.42, 0.72, 0, 0, 0, 0.35);
    }
  }

  private sheep(s: GameState, p: Paint, dt: number, beat: number): void {
    while (this.flock.length < s.animals.length) { const a = kit.createActor('sheep', 'own'); this.home.add(a.object); this.flock.push(a); }
    this.flock.forEach((a, i) => {
      const o = s.animals[i];
      a.object.visible = !!o && Math.abs(o.x - s.cart.x) < 45;
      if (!a.object.visible) return;
      a.object.position.set(o.x, o.y + Math.sin(clamp(1 - o.hop) * Math.PI) * +(o.hop > 0) * 0.9, o.z);
      a.object.rotation.y = o.face;
      if (s.phase === 'slide') {
        // one behind the other on their own cushions, out of the riders' way
        const t = s.slide.t - 0.09 - i * 0.02, q = slidePoint(s.layout.slide, Math.max(0, t)), z = q.z + (i % 2 ? 1.5 : -1.5);
        a.object.position.set(q.x, q.y + 0.25, z);
        a.object.rotation.y = Math.PI / 2;
        a.object.visible = t > 0;
        a.speed = 0; a.beat = beat; a.pose = 'sit';
        a.update(dt);
        if (t > 0) p.ball.add('#ffffff', q.x, q.y + 0.1, z, 1.3, 0.5, 1.1, 0, 0, 0, 0.35);
        return;
      }
      a.speed = o.speed; a.beat = beat;
      a.pose = o.mode === 'dance' ? 'dance' : o.hop > 0 ? 'cheer' : o.speed > 2.5 ? 'run' : o.speed > 0.25 ? 'walk' : 'idle';
      a.update(dt);
    });
  }
}

/** Whose head is this? A cut stone in the seat's colour turns above it, over the stack and over whatever hides the child. */
function pointer(p: Paint, x: number, y: number, z: number, color: string, time: number): void {
  const up = y + 0.12 + Math.sin(time * 3) * 0.06;
  p.mark.add('#ffffff', x, up - 0.03, z, 0.72, 0.78, 0.72, 0, time * 1.5, 0, 0.8);
  p.mark.add(color, x, up + 0.03, z + 0.12, 0.56, 0.6, 0.56, 0, time * 1.5, 0, 0.7);
}

/** A bouncy cloud with a happy face. */
function cloud(p: Paint, x: number, y: number, z: number, w: number, t: number, mode: Mode, time: number): void {
  const squash = mode === 'cloud' ? 1 - 0.45 * Math.exp(-t * 5) * Math.cos(t * 20) : 1, wide = 1 + (1 - squash) * 0.5;
  for (let i = 0; i < 7; i++) {
    const a = i * 0.898, r = i === 6 ? 0 : 0.42 * w * wide;
    p.ball.add(i % 2 ? '#ffffff' : '#f0f7ff', x + Math.cos(a) * r, y + Math.sin(time * 4 + i) * 0.03, z + Math.sin(a) * r * 0.7, 0.72 * w * wide, 0.5 * w * squash, 0.66 * w * wide, 0, 0, 0, 0.22);
  }
  const f = z + 0.6 * w * wide;
  for (const d of [-1, 1]) {
    p.box.add('#2b3c60', x + d * 0.17 * w, y + 0.13 * w, f, 0.07 * w, 0.12 * w * squash, 0.05);
    p.box.add('#ff9db4', x + d * 0.29 * w, y + 0.04 * w, f - 0.03, 0.1 * w, 0.05 * w, 0.05);
  }
  p.box.add('#2b3c60', x, y + 0.02 * w, f, 0.16 * w, 0.045 * w, 0.05);
}

/** Our helper: a round plum-coloured bird with a leaf tuft and a tool belt. */
function bird(s: GameState, blocks: BlockSwarm, p: Paint, time: number): void {
  const h = s.helper;
  if (!h.here || s.phase === 'slide' || s.phase === 'party') return;
  const flap = Math.sin(time * (h.active ? 26 : 15)), bob = Math.sin(time * 3) * 0.08;
  p.at(frame(m, h.x, h.y + bob, h.z, mix(h.face, 0, 0.45), 0.12, 0, 1.15));
  p.ball.add('#8d5bd6', 0, 0, 0, 0.95, 0.9, 0.95, 0, 0, 0, 0.12);
  p.ball.add('#ffe9c4', 0, -0.1, 0.17, 0.7, 0.62, 0.7, 0, 0, 0, 0.1);
  p.box.add('#ffb52e', 0, 0.02, 0.56, 0.22, 0.14, 0.26, 0.15);
  p.box.add('#a4713e', 0, -0.26, 0, 0.8, 0.12, 0.8); p.box.add('#ffd24a', 0, -0.26, 0.43, 0.2, 0.16, 0.08);
  for (const d of [-1, 1]) {
    p.ball.add('#ffffff', d * 0.19, 0.16, 0.4, 0.24, 0.26, 0.14, 0, 0, 0, 0.3); p.ball.add('#1e2a4a', d * 0.18, 0.16, 0.47, 0.12, 0.15, 0.08);
    p.box.add('#6f42b8', d * 0.68, 0.06 + flap * 0.12, -0.05, 0.62, 0.1, 0.46, 0, 0, d * flap * 0.75);
    p.box.add('#8fe07a', d * 0.09, 0.52, -0.03, 0.12, 0.34, 0.16, 0, 0, -d * 0.4);
  }
  p.box.add('#6f42b8', 0, -0.02, -0.55, 0.3, 0.1, 0.4, 0.3);
  p.at(null);
  if (h.block) blocks.add(h.block, h.x, h.y - 0.85 + bob, h.z, 0.7, 0, time, 0, 0.1);
}
