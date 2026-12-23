/**
 * The patchwork dragon. It is one chain: a slice of body for every bridge row, a neck and a tail.
 * Asleep, the slices lie where the rows are and rise with breath(). Awake, the same slices, still
 * wearing the blocks the children put there, follow a wavy line beside the team; at the party a circle.
 */
import * as THREE from 'three';
import type { BlockSwarm } from '@shared/blocks/contract.ts';
import { PARTY, breath, type GameState, type Row } from '../contract.ts';
import { ghost } from './bridge.ts';
import { clamp, frame, hash, mix, pop, smooth, type Paint } from './paint.ts';

const SKIN = ['#35b39c', '#2da591'] as const, BELLY = '#ffe3a1', SPINE = '#ff8a66', WING = '#ffb49a', BONE = '#e2674c', DARK = '#1e3a4a';
const FLY_SCALE = 0.42, PARTY_SCALE = 0.8;

interface Slice { x: number; y: number; z: number; yaw: number; pitch: number; scale: number; long: number }
const slice = (): Slice => ({ x: 0, y: 0, z: 0, yaw: 0, pitch: 0, scale: 1, long: 1 });
const m = new THREE.Matrix4(), v = new THREE.Vector3(), q = new THREE.Quaternion(), e = new THREE.Euler();

export class Dragon {
  private rows: Row[];
  private at: Slice[];
  private head = slice();
  private curl = 0;   // 0 in the air .. 1 at the party
  private base = new THREE.Vector3();
  private fresh = true;
  /** Where to look while it wakes. */
  readonly face = new THREE.Vector3();

  constructor(s: GameState) {
    this.rows = s.layout.bridges.flatMap((b) => b.routes.flatMap((r) => r.rows)).filter((r) => r.dragon);
    this.at = this.rows.map(slice);
  }

  update(s: GameState, dt: number, time: number): void {
    const d = s.dragon, n = this.rows.length;
    if (!n) return;
    const wake = d.mode === 'asleep' ? 0 : d.mode === 'waking' ? smooth((d.modeTime - 1.1) / 2.9) : 1;
    const curlTo = d.mode === 'party' ? 1 : 0;
    this.curl = this.fresh ? curlTo : clamp(this.curl + Math.sign(curlTo - this.curl) * dt * 0.45);
    // the place in the air: behind the team, a little above
    const c = s.cart, high = s.phase === 'slide' ? 3 : s.phase === 'treasure' ? 6.5 : 1.2;
    const gx = c.x + (s.phase === 'treasure' ? 11 : s.phase === 'slide' ? 9 : 5), gy = c.y + high, gz = s.phase === 'treasure' ? c.z - 10 : s.phase === 'slide' ? c.z - 9 : c.z - 10.5;
    const k = this.fresh ? 1 : 1 - Math.exp(-dt * 1.7);
    this.base.set(mix(this.base.x, gx, k), mix(this.base.y, gy, k), mix(this.base.z, gz, k));
    this.fresh = false;

    const party = s.layout.islands[PARTY], up = smooth(this.curl);
    for (let i = 0; i < n; i++) {
      const row = this.rows[i], o = this.at[i];
      const u = i / (n - 1), sleepY = row.top + (d.mode === 'asleep' ? breath(s.time, row.x + 0.5) : 0);
      // asleep
      const stretch = d.mode === 'waking' ? Math.sin(clamp(d.modeTime / 1.4) * Math.PI) * Math.sin(u * Math.PI) * 1.6 : 0;
      let x = row.x + 0.5, y = sleepY + stretch, z = row.z0 + row.width / 2, scale = 1;
      if (wake > 0) {
        // it peels off from the head: the tail leaves last
        const w = smooth(wake * 1.7 - (1 - u) * 0.7);
        const along = (i - n * 0.55) * FLY_SCALE, wave = time * 2.1 - i * 0.27;
        x = mix(x, this.base.x + along, w);
        y = mix(y, this.base.y + Math.sin(wave) * 0.75, w) + Math.sin(w * Math.PI) * 2;
        z = mix(z, this.base.z + Math.cos(wave * 0.6) * 0.7, w);
        scale = mix(1, FLY_SCALE, w);
      }
      if (up > 0) {
        const a = mix(-2.72, -0.62, u), R = 9.2; // from the far left, behind the dancers, to the right
        x = mix(x, party.cx + Math.cos(a) * R * 1.12, up);
        z = mix(z, party.cz + 1.5 + Math.sin(a) * R * 0.86, up);
        y = mix(y, party.top + 2.9 + Math.sin(time * 1.6 - i * 0.2) * 0.08, up) + Math.sin(up * Math.PI) * 2.5;
        scale = mix(scale, PARTY_SCALE, up);
      }
      Object.assign(o, { x, y, z, scale });
    }
    for (let i = 0; i < n; i++) {
      const a = this.at[Math.max(0, i - 1)], b = this.at[Math.min(n - 1, i + 1)], o = this.at[i], flat = 1 - Math.max(wake, up);
      const dx = b.x - a.x, dy = b.y - a.y, dz = b.z - a.z;
      o.long = Math.max(1, Math.hypot(dx, dy, dz) / (Math.min(n - 1, i + 1) - Math.max(0, i - 1)) / o.scale); // no gaps while it stretches
      o.yaw = Math.atan2(dx, dz) * (1 - flat) + (Math.PI / 2) * flat; // as a bridge the rows stay square to the trip
      o.pitch = -Math.atan2(dy, Math.hypot(dx, dz)) * (1 - flat);
    }
    // the head: beside the far end, chin on the air, towards the camera; in flight in front
    const end = this.at[n - 1], h = this.head, sleeping = 1 - smooth(wake * 1.7);
    const fx = Math.sin(end.yaw), fz = Math.cos(end.yaw), reach = 3.9 * end.scale;
    const breathing = d.mode === 'asleep' ? breath(s.time, end.x) * 0.7 : 0;
    h.x = mix(end.x + fx * reach * (1 - up * 0.45) - up * 0.4, this.rows[n - 1].x - 6.5, sleeping);
    h.y = mix(end.y + 1.1 * end.scale + Math.sin(time * 2.1 - n * 0.27) * 0.1, this.rows[n - 1].top - 1.5 + breathing, sleeping);
    h.z = mix(end.z + fz * reach + up * 1.4, this.rows[n - 1].z0 + 6.9, sleeping);
    const look = mix(end.yaw * 0.5, -0.25, up);
    h.yaw = mix(look, -0.12, sleeping);
    h.pitch = mix(0, -0.42 + breathing * 0.1, sleeping);
    h.scale = end.scale * mix(1.15, 1, sleeping);
    this.face.set(h.x, h.y, h.z);
  }

  draw(s: GameState, blocks: BlockSwarm, p: Paint, time: number): void {
    const n = this.rows.length;
    if (!n || (s.dragon.mode === 'asleep' && Math.abs(this.rows[n >> 1].x - s.cart.x) > 62)) return;
    const asleep = s.dragon.mode === 'asleep', giggle = s.dragon.tickle * Math.sin(time * 38) * 0.05;
    for (let i = 0; i < n; i++) {
      const o = this.at[i], row = this.rows[i], u = i / (n - 1), skin = SKIN[i % 2], w = row.width;
      const thick = mix(0.72, 1, Math.sin(clamp(u * 1.1 + 0.05) * Math.PI));
      p.at(frame(m, o.x, o.y + giggle * o.scale, o.z, o.yaw, o.pitch, giggle, o.scale));
      const b = p.wall, half = w / 2, L = o.long;
      if (L > 1.02) b.add(skin, 0, -0.6, 0, w, 0.9, 1.1 * L);
      b.add(skin, 0, -1.02 - thick * 0.95, 0, w + 0.9 * thick, thick * 1.95, 1.14 * L);
      b.add(skin, 0, -1.02 - thick * 0.9, 0, w + 1.7 * thick, thick * 1.1, 1.14 * L);
      b.add(BELLY, 0, -1.02 - thick * 2.05, 0, (w + 0.2) * thick, 0.42, 1.1 * L);
      for (const d of [-1, 1]) {
        b.add(i % 2 ? '#57cdb4' : '#48bfa6', d * (half + 0.24), -0.62, 0, 0.42, 0.8, 1.12 * L);
        if (i % 2) b.add(SPINE, d * (half + 0.28), -0.16, 0, 0.26, 0.42, 0.42, Math.PI / 4, 0, 0, 0.12);
        if (i % 4 === 1) b.add('#ffd98a', d * (half + 0.86 * thick), -1.02 - thick * 0.85, 0.2, 0.06, 0.45, 0.45, Math.PI / 4);
      }
      // legs
      if (i === Math.floor(n * 0.22) || i === Math.floor(n * 0.74)) for (const d of [-1, 1]) {
        const swing = asleep ? 0 : Math.sin(time * 3 + i) * 0.25;
        b.add('#2a9a88', d * (half + 0.75), -3.0, swing * 0.6, 0.95, 1.7, 1.15, swing);
        b.add(BELLY, d * (half + 0.75), -3.95, 0.25 + swing, 1.05, 0.35, 1.4);
      }
      if (i === Math.floor(n * 0.6)) this.wings(p, half, asleep, time);
      p.at(null);
      this.back(row, o, s, blocks, p, time);
    }
    this.tail(p, asleep, time);
    this.neckAndHead(p, s, asleep, time);
    p.at(null);
  }

  /** The blocks on its back: green scales, holes, and the quilt. */
  private back(row: Row, o: Slice, s: GameState, blocks: BlockSwarm, p: Paint, time: number): void {
    const asleep = s.dragon.mode === 'asleep';
    let open = 0;
    q.setFromEuler(e.set(o.pitch, o.yaw, 0, 'YXZ'));
    e.setFromQuaternion(q, 'XYZ'); // the swarm turns in XYZ order
    for (const cell of row.cells) {
      if (cell.at < 0) {
        open++;
        if (asleep && s.leg === 4) ghost(cell, o.y, cell.coming || this.isNext(row) ? 1 : 0.35, s, p, time);
        continue;
      }
      const age = s.time - cell.at, k = cell.at > 0 && age < 0.32 ? pop(age / 0.32) : 1;
      // seen along the body, +z of the world is on its left or right depending on where it flies
      v.set((row.z0 + row.width / 2 - cell.z - 0.5) * o.scale, -0.5 * o.scale, 0).applyQuaternion(q);
      const scale = o.scale * k * (cell.at > 0 ? 1.01 : 1);
      blocks.add(cell.at === 0 ? 'green' : cell.block!, o.x + v.x, o.y + v.y, o.z + v.z, scale, e.x, e.y, e.z, k > 1.02 ? 0.4 : 0);
    }
  }
  private isNext(row: Row): boolean {
    const first = this.rows.find((r) => r.cells.some((c) => c.at < 0));
    return !!first && row.x - first.x < 3;
  }

  private wings(p: Paint, half: number, asleep: boolean, time: number): void {
    for (const d of [-1, 1]) {
      const flap = asleep ? -1.18 : Math.sin(time * 5) * 0.65 + 0.2, a = d * flap, cs = Math.cos(a), sn = Math.sin(a);
      const x0 = d * (half + 0.7), y0 = -1;
      const plate = (color: string, u: number, z: number, w: number, h: number, dz: number): void => p.box.add(color, x0 + d * u * cs, y0 + d * u * sn, z, w, h, dz, 0, 0, a, 0.08);
      for (let i = 0; i < 5; i++) plate(i % 2 ? WING : '#ffc4ac', 0.5 + i * 0.95, -0.5 - (i % 2) * 0.25, 0.97, 0.14, 4.2 - i * 0.55);
      plate(BONE, 2.4, 1.55, 4.9, 0.3, 0.3);
      for (let i = 1; i < 4; i++) plate(BONE, i * 1.35, -0.1, 0.16, 0.2, 3.2 - i * 0.5);
    }
  }

  private tail(p: Paint, asleep: boolean, time: number): void {
    const o = this.at[0], next = this.at[1];
    const back = Math.atan2(o.x - next.x, o.z - next.z), s = o.scale;
    let x = o.x, y = o.y - 1.9 * s, z = o.z, a = back;
    const K = 9;
    for (let i = 0; i < K; i++) {
      a += asleep ? 0.24 : Math.sin(time * 2.4 - i * 0.6) * 0.12;
      const step = 0.86 * s, size = (2.7 - i * 0.24) * s;
      x += Math.sin(a) * step; z += Math.cos(a) * step; y += (asleep ? -0.18 : Math.sin(time * 2.4 - i * 0.5) * 0.1) * s;
      if (i < K - 1) {
        p.wall.add(SKIN[i % 2], x, y, z, size, size * 0.8, step * 1.35, 0, a);
        if (i % 2) p.box.add(SPINE, x, y + size * 0.42, z, 0.3 * s, 0.5 * s, 0.5 * s, 0, a, 0, 0.12);
      }
    }
    // a leaf at the tip
    const wag = Math.sin(time * (asleep ? 1.5 : 4)) * 0.25;
    for (const d of [-1, 1]) p.box.add(SPINE, x + Math.cos(a) * d * 0.42 * s, y + 0.1 * s, z - Math.sin(a) * d * 0.42 * s, 1 * s, 0.35 * s, 1.5 * s, 0, a + d * 0.6 + wag, 0, 0.12);
  }

  private neckAndHead(p: Paint, s: GameState, asleep: boolean, time: number): void {
    const o = this.at[this.at.length - 1], h = this.head, k = h.scale;
    // the neck: a curve from the shoulders to the back of the head
    const fx = Math.sin(o.yaw), fz = Math.cos(o.yaw), hx = Math.sin(h.yaw), hz = Math.cos(h.yaw);
    const sx = o.x, sy = o.y - 1.9 * o.scale, sz = o.z, ex = h.x - hx * 1.2 * k, ey = h.y - 0.4 * k, ez = h.z - hz * 1.2 * k;
    const reach = asleep || s.dragon.mode === 'waking' ? 3 : 1.2;
    const c1x = sx + fx * reach * o.scale, c1z = sz + fz * reach * o.scale, c2x = ex - hx * reach * k, c2z = ez - hz * reach * k;
    let px = sx, py = sy, pz = sz;
    const N = 9;
    for (let i = 1; i <= N; i++) {
      const t = i / N, r = 1 - t, a = r * r * r, b = 3 * r * r * t, c = 3 * r * t * t, d = t * t * t;
      const x = a * sx + b * c1x + c * c2x + d * ex, y = mix(sy, ey, smooth(t)), z = a * sz + b * c1z + c * c2z + d * ez;
      const len = Math.hypot(x - px, y - py, z - pz), w = mix(2.9, 1.9, t) * o.scale;
      const yaw = Math.atan2(x - px, z - pz), tip = -Math.asin(clamp((y - py) / (len || 1), -1, 1));
      p.wall.add(SKIN[i % 2], (x + px) / 2, (y + py) / 2, (z + pz) / 2, w, w * 0.86, len * 1.25, tip, yaw);
      if (i % 2) p.box.add(SPINE, (x + px) / 2, (y + py) / 2 + w * 0.46, (z + pz) / 2, 0.3 * k, 0.5 * k, 0.5 * k, tip, yaw, 0, 0.12);
      px = x; py = y; pz = z;
    }
    const snore = asleep ? 0.5 - 0.5 * Math.cos(s.time * 1.5) : 0, tickled = s.dragon.tickle;
    p.at(frame(m, h.x, h.y + tickled * Math.abs(Math.sin(time * 16)) * 0.18, h.z, h.yaw, h.pitch - (s.dragon.mode === 'waking' ? Math.sin(clamp(s.dragon.modeTime / 2.4) * Math.PI) * 0.5 : 0), tickled * Math.sin(time * 19) * 0.06, k));
    const b = p.wall;
    b.add(SKIN[0], 0, 0.15, 0, 2.7, 2.1, 2.3);
    b.add('#48bfa6', 0, 1.1, -0.1, 2.1, 0.5, 1.9);
    b.add('#57cdb4', 0, -0.32, 1.55, 2.2, 1.05, 1.5);
    b.add(BELLY, 0, -0.98, 0.95, 2.3, 0.4, 2.6);
    const yawn = s.dragon.mode === 'waking' ? Math.sin(clamp(s.dragon.modeTime / 2.4) * Math.PI) : 0;
    if (yawn > 0.05) b.add('#c2415c', 0, -0.85 - yawn * 0.2, 1.75, 1.7, 0.2 + yawn * 0.7, 1.15);
    // a smile with two corners, cheeks, nostrils
    b.add(DARK, 0, -0.74, 2.31, 1.3, 0.09, 0.05);
    for (const d of [-1, 1]) {
      b.add(DARK, d * 0.7, -0.65, 2.31, 0.1, 0.22, 0.05);
      b.add('#ff9d92', d * 1.12, -0.3, 1.45, 0.06, 0.5, 0.6); b.add('#ff9d92', d * 1.0, -0.12, 1.16, 0.55, 0.36, 0.05, 0, 0, 0, 0.1);
      b.add(DARK, d * 0.45, 0.08, 2.31, 0.2, 0.14, 0.05);
      const ex2 = d * 0.78, ey2 = 0.52;
      const happy = s.dragon.mode === 'party' && (time * 0.22) % 1 < 0.6, blink = !asleep && (time * 0.3 + 0.4) % 1 > 0.95;
      if (asleep || happy || blink || yawn > 0.3 || tickled > 0.4) {
        // closed: a long, sleepy bow
        const up = tickled > 0.2 || happy || blink ? -1 : 1;
        b.add(DARK, ex2, ey2 - 0.1 * up, 1.17, 0.42, 0.1, 0.06);
        for (const f of [-1, 1]) b.add(DARK, ex2 + f * 0.27, ey2, 1.17, 0.22, 0.1, 0.06, 0, 0, f * 0.7 * up);
      } else {
        b.add('#ffffff', ex2, ey2, 1.16, 0.72, 0.8, 0.08, 0, 0, 0, 0.25);
        b.add(DARK, ex2 - d * 0.08, ey2 - 0.04, 1.2, 0.4, 0.52, 0.08);
        b.add('#ffffff', ex2 - d * 0.02, ey2 + 0.12, 1.25, 0.15, 0.16, 0.04, 0, 0, 0, 0.8);
      }
      // leaf ears and round little horns
      b.add(SPINE, d * 1.55, 0.75, -0.45, 1.1, 0.5, 0.22, 0, d * 0.35, d * (0.35 + Math.sin(time * 1.7) * 0.06), 0.1);
      b.add(BONE, d * 2.05, 0.92, -0.62, 0.55, 0.34, 0.2, 0, d * 0.35, d * 0.5);
      b.add('#fff0c9', d * 0.62, 1.55, -0.35, 0.36, 0.6, 0.36, -0.25); b.add('#ffd98a', d * 0.62, 1.9, -0.46, 0.26, 0.3, 0.26, -0.4);
    }
    // a tuft
    for (let i = 0; i < 3; i++) b.add(SPINE, 0, 1.5 - i * 0.12, 0.35 - i * 0.55, 0.3, 0.6, 0.45, -0.5, 0, 0, 0.12);
    if (asleep) {
      // the snore bubble swells and shrinks with the back
      const r = 0.45 + snore * 1.5;
      p.bubble.add('#c9f2ff', 0.62, 0.1 + r * 0.35, 2.45 + r * 0.42, r, undefined, undefined, 0, 0, 0, 0.35, 0.55);
      p.ball.add('#ffffff', 0.62 - r * 0.2, 0.1 + r * 0.58, 2.45 + r * 0.72, r * 0.13, undefined, undefined, 0, 0, 0, 0.8);
      for (let i = 0; i < 5; i++) {
        const u = (time * 0.16 + i / 5) % 1;
        p.bubble.add('#e3f8ff', -0.5 + Math.sin(u * 9 + i * 2) * 0.5 - u * 0.8, 0.5 + u * 6, 2.4, (0.3 + hash(i) * 0.4) * clamp(u * 6), undefined, undefined, 0, 0, 0, 0.4, 0.6 * clamp((1 - u) * 3));
      }
    }
  }
}
