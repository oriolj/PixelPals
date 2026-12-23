/**
 * Destruction: voxels are blown out; thin floors give way; what loses its support becomes a falling
 * body that topples, pancakes or hinges; where it lands it shatters into tumbling pieces and breaks
 * what it hits. Pieces bounce, pile up and settle. Fixed step, seeded.
 */
import type { Rng } from '@shared/rng.ts';
import { D, H, RIVER, W, WATER_Y, type Body, type Debris, type GameEvent, type GameState, type Rubble } from '../contract.ts';
import type { StructureInfo } from './city.ts';
import { chunkOf, idx, inside } from './grid.ts';
import { T } from './tuning.ts';
import type { Volume } from './body.ts';

export const createDebris = (max: number): Debris => ({ max, count: 0, pos: new Float32Array(max * 3), vel: new Float32Array(max * 3), rot: new Float32Array(max * 3), mat: new Uint8Array(max), age: new Float32Array(max) });
export const createRubble = (max: number): Rubble => ({ max, count: 0, next: 0, version: 0, pos: new Float32Array(max * 3), rot: new Float32Array(max * 3), mat: new Uint8Array(max) });
export const overRiver = (z: number): boolean => z >= RIVER.z0 && z < RIVER.z1;

export class Physics {
  private readonly hits = new Map<number, { x: number; z: number }>(); // structures to check, and where they were hit
  private readonly pile = new Float32Array(W * D);
  private readonly seen: Uint8Array;
  private replace = 0;
  private slowWait = 0;
  private splashWait = 0;
  events: GameEvent[] = [];
  /** Told of every structure that has been hit; true = it took care of itself. */
  struck: (n: number) => boolean = () => false;

  constructor(private readonly s: GameState, private readonly info: StructureInfo[], private readonly rng: Rng) {
    this.seen = new Uint8Array(s.vox.length);
  }

  solid(x: number, y: number, z: number): boolean {
    const xi = Math.floor(x), yi = Math.floor(y), zi = Math.floor(z);
    return inside(xi, yi, zi) && this.s.vox[idx(xi, yi, zi)] !== 0;
  }

  /** Takes one voxel out of the standing city. Returns its material. */
  remove(x: number, y: number, z: number): number {
    const s = this.s, i = idx(x, y, z), m = s.vox[i];
    if (!m) return 0;
    const n = s.owner[i] - 1;
    s.vox[i] = 0; s.owner[i] = 0;
    s.destroyed++;
    s.structures[n].alive--;
    this.info[n].layerAlive[y]--;
    s.versions[chunkOf(x, z)]++;
    return m;
  }

  /** A loose piece. When the pool is full the oldest makes room. */
  spawn(x: number, y: number, z: number, vx: number, vy: number, vz: number, mat: number): void {
    const d = this.s.debris;
    let i = d.count;
    if (i < d.max) d.count++;
    else { i = this.replace = (this.replace + 7) % d.max; this.settle(i); }
    d.pos.set([x, y, z], i * 3);
    d.vel.set([vx, vy, vz], i * 3);
    d.rot.set([this.rng() * 6, this.rng() * 6, (this.rng() - 0.5) * 16], i * 3);
    d.mat[i] = mat; d.age[i] = 0;
  }
  private settle(i: number): void {
    const d = this.s.debris, r = this.s.rubble, p = i * 3;
    const x = d.pos[p], z = d.pos[p + 2];
    if (overRiver(z)) return;
    const cell = this.cell(x, z), j = r.next;
    r.next = (r.next + 1) % r.max;
    r.count = Math.min(r.max, r.count + 1);
    r.pos.set([x, Math.max(0.3, Math.min(d.pos[p + 1], this.pile[cell] + 0.4)), z], j * 3);
    r.rot.set([Math.round(d.rot[p] / 1.571) * 1.571 + (this.rng() - 0.5) * 0.4, d.rot[p + 1], 0], j * 3);
    r.mat[j] = d.mat[i];
    r.version++;
    this.pile[cell] = Math.min(2.6, this.pile[cell] + 0.4);
  }
  private cell(x: number, z: number): number {
    return Math.max(0, Math.min(W - 1, Math.floor(x))) + W * Math.max(0, Math.min(D - 1, Math.floor(z)));
  }

  /** Stomps throw the rubble back into the air. */
  kick(x: number, z: number, radius: number, max: number): void {
    const r = this.s.rubble;
    for (let j = 0; j < r.count && max > 0; j++) {
      if (!r.mat[j]) continue;
      const px = r.pos[j * 3], pz = r.pos[j * 3 + 2], dx = px - x, dz = pz - z, k = Math.hypot(dx, dz);
      if (k > radius) continue;
      this.spawn(px, r.pos[j * 3 + 1] + 0.3, pz, (dx / (k + 1)) * 8, 6 + this.rng() * 9, (dz / (k + 1)) * 8, r.mat[j]);
      r.mat[j] = 0; r.version++; max--;
      this.pile[this.cell(px, pz)] = 0;
    }
  }

  /**
   * Blows out up to `max` voxels, nearest first, inside a ball (cut off at `yMax`).
   * The pieces fly away from the centre. Returns how many went.
   */
  blast(cx: number, cy: number, cz: number, radius: number, max: number, power = 9, yMax = H - 1): number {
    const found: number[] = [];
    const s = this.s;
    const y0 = Math.max(0, Math.floor(cy - radius)), y1 = Math.min(yMax, Math.floor(cy + radius));
    for (let y = y0; y <= y1; y++) for (let z = Math.max(0, Math.floor(cz - radius)); z <= Math.min(D - 1, cz + radius); z++) {
      for (let x = Math.max(0, Math.floor(cx - radius)); x <= Math.min(W - 1, cx + radius); x++) {
        if (!s.vox[idx(x, y, z)]) continue;
        const d = Math.hypot(x + 0.5 - cx, y + 0.5 - cy, z + 0.5 - cz);
        if (d <= radius) found.push(d, x, y, z);
      }
    }
    const order = Array.from({ length: found.length / 4 }, (_, i) => i * 4).sort((a, b) => found[a] - found[b]);
    const n = Math.min(max, order.length);
    const keep = n > 60 ? 0.55 : 0.9; // big blasts turn part of themselves to dust
    for (let k = 0; k < n; k++) {
      const o = order[k], x = found[o + 1], y = found[o + 2], z = found[o + 3];
      const owner = s.owner[idx(x, y, z)] - 1;
      const m = this.remove(x, y, z);
      this.hits.set(owner, { x: cx, z: cz });
      if (this.rng() < keep) {
        const dx = x + 0.5 - cx, dy = y + 0.5 - cy, dz = z + 0.5 - cz, l = Math.hypot(dx, dy, dz) + 0.6;
        const v = power * (0.5 + this.rng() * 0.8);
        this.spawn(x + 0.5, y + 0.5, z + 0.5, (dx / l) * v, Math.abs(dy / l) * v + 3 + this.rng() * 5, (dz / l) * v, m);
      }
    }
    if (n > 6) this.events.push({ type: 'crumble', x: cx, y: cy, z: cz, size: n, mat: 1 });
    return n;
  }

  /** Empties the mecha's body: whatever stands there is knocked out and thrown aside. */
  carve(volumes: readonly Volume[], hx: number, hz: number): void {
    const s = this.s;
    let gone = 0, spawned = 0, at: Volume | null = null;
    for (const v of volumes) {
      const y1 = Math.min(H - 1, v.y1);
      for (let z = Math.max(0, Math.floor(v.z - v.r)); z <= Math.min(D - 1, v.z + v.r); z++) for (let x = Math.max(0, Math.floor(v.x - v.r)); x <= Math.min(W - 1, v.x + v.r); x++) {
        if (Math.hypot(x + 0.5 - v.x, z + 0.5 - v.z) >= v.r) continue;
        for (let y = Math.max(0, v.y0); y <= y1; y++) {
          const i = idx(x, y, z);
          if (!s.vox[i]) continue;
          const owner = s.owner[i] - 1, m = this.remove(x, y, z);
          this.hits.set(owner, { x: hx, z: hz });
          gone++; at = v;
          if (spawned < 26 && this.rng() < 0.5) {
            spawned++;
            const dx = x + 0.5 - hx, dz = z + 0.5 - hz, l = Math.hypot(dx, dz) + 1;
            this.spawn(x + 0.5, y + 0.5, z + 0.5, (dx / l) * (7 + this.rng() * 6), 2 + this.rng() * 6, (dz / l) * (7 + this.rng() * 6), m);
          }
        }
      }
    }
    if (gone > 3 && at) this.events.push({ type: 'crumble', x: at.x, y: at.y0 + 3, z: at.z, size: gone, mat: 1 });
  }

  /** A hit on structure n to be looked at. */
  hit(n: number, x: number, z: number): void { this.hits.set(n, { x, z }); }

  /** Everything the damage of this tick leads to. */
  private resolve(): void {
    for (let guard = 0; this.hits.size && guard < 40; guard++) {
      const [n, hit] = this.hits.entries().next().value as [number, { x: number; z: number }];
      this.hits.delete(n);
      const st = this.s.structures[n], f = this.info[n];
      if (this.struck(n)) continue;
      if (st.kind === 'deck') { if (st.alive) this.spans(n); continue; }
      if (st.kind === 'tank') { if (st.alive) this.bang(n); continue; }
      if (st.alive) {
        // A floor with too little left gives way altogether.
        let above = st.alive;
        for (let y = st.y0; y <= st.y1; y++) {
          const left = f.layerAlive[y];
          above -= left;
          if (left > 0 && above > 3 && f.layerTotal[y] >= 4 && left < f.layerTotal[y] * f.neck) this.floor(n, y, hit);
        }
        this.support(n, hit);
      }
      // a post that goes takes its decks with it
      for (let i = 0; i < this.s.structures.length; i++) {
        const d = this.s.structures[i];
        if (d.kind === 'deck' && d.alive && this.info[i].spans.some((p) => !p.gone && p.piers.includes(n))) this.spans(i);
      }
    }
  }

  private floor(n: number, y: number, hit: { x: number; z: number }): void {
    const st = this.s.structures[n];
    for (let z = st.z0; z <= st.z1; z++) for (let x = st.x0; x <= st.x1; x++) {
      if (this.s.owner[idx(x, y, z)] !== n + 1) continue;
      const m = this.remove(x, y, z), dx = x - hit.x, dz = z - hit.z, l = Math.hypot(dx, dz) + 1;
      if (this.rng() < 0.6) this.spawn(x + 0.5, y + 0.5, z + 0.5, (dx / l) * 6 + (this.rng() - 0.5) * 4, this.rng() * 4, (dz / l) * 6 + (this.rng() - 0.5) * 4, m);
    }
    this.events.push({ type: 'crumble', x: (st.x0 + st.x1) / 2, y, z: (st.z0 + st.z1) / 2, size: 30, mat: 1 });
  }

  /** Flood from the lowest layer; whatever it does not reach falls, piece by piece. */
  private support(n: number, hit: { x: number; z: number }): void {
    const st = this.s.structures[n], { vox, owner } = this.s, seen = this.seen, me = n + 1;
    const all: number[] = [], stack: number[] = [];
    const grow = (out: number[] | null) => {
      while (stack.length) {
        const i = stack.pop()!;
        out?.push(i);
        const x = i % W, z = Math.floor(i / W) % D, y = Math.floor(i / (W * D));
        for (const [dx, dy, dz] of SIDES) {
          if (!inside(x + dx, y + dy, z + dz)) continue;
          const j = idx(x + dx, y + dy, z + dz);
          if (owner[j] === me && !seen[j]) { seen[j] = 1; stack.push(j); }
        }
      }
    };
    for (let y = st.y0; y <= st.y1; y++) for (let z = st.z0; z <= st.z1; z++) for (let x = st.x0; x <= st.x1; x++) {
      const i = idx(x, y, z);
      if (owner[i] !== me) continue;
      all.push(i);
      if (y === st.y0) { seen[i] = 1; stack.push(i); }
    }
    grow(null);
    for (const i of all) {
      if (seen[i] || !vox[i]) continue;
      seen[i] = 1; stack.push(i);
      const piece: number[] = [];
      grow(piece);
      this.fall(piece, hit);
    }
    for (const i of all) seen[i] = 0;
  }

  /** Cuts a loose component out of the city and lets it fall. */
  fall(cells: number[], hit: { x: number; z: number }, hinge?: { x: number; y: number; z: number; ax: number; az: number }): void {
    let x0 = W, x1 = 0, y0 = H, z0 = D, z1 = 0, y1 = 0, cx = 0, cz = 0;
    const at = cells.map((i) => {
      const x = i % W, z = Math.floor(i / W) % D, y = Math.floor(i / (W * D));
      x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y); z0 = Math.min(z0, z); z1 = Math.max(z1, z);
      cx += x + 0.5; cz += z + 0.5;
      return [x, y, z] as const;
    });
    cx /= cells.length; cz /= cells.length;
    let loose = 0;
    for (const b of this.s.bodies) loose += b.voxels.length / 4;
    if (!hinge && (cells.length < 10 || loose + cells.length > T.bodyVoxMax)) {
      for (const [x, y, z] of at) {
        const m = this.remove(x, y, z);
        if (cells.length < 40 || this.rng() < 0.3) this.spawn(x + 0.5, y + 0.5, z + 0.5, (this.rng() - 0.5) * 5, this.rng() * 3, (this.rng() - 0.5) * 5, m);
      }
      return;
    }
    let dx = cx - hit.x, dz = cz - hit.z;
    const l = Math.hypot(dx, dz);
    if (l < 0.5) { const a = this.rng() * 6.283; dx = Math.cos(a); dz = Math.sin(a); } else { dx /= l; dz /= l; }
    const halfX = (x1 - x0 + 1) / 2, halfZ = (z1 - z0 + 1) / 2, reach = Math.abs(dx) * halfX + Math.abs(dz) * halfZ;
    const tall = y1 - y0 + 1 > 1.2 * Math.min(halfX, halfZ) * 2;
    const px = hinge ? hinge.x : cx + dx * reach * 0.8, py = hinge ? hinge.y : y0, pz = hinge ? hinge.z : cz + dz * reach * 0.8;
    const voxels = new Float32Array(cells.length * 4);
    let k = 0;
    for (const [x, y, z] of at) voxels.set([x + 0.5 - px, y + 0.5 - py, z + 0.5 - pz, this.remove(x, y, z)], k++ * 4);
    this.s.bodies.push({
      px, py, pz, vx: hinge ? 0 : dx * 1.2, vy: 0, vz: hinge ? 0 : dz * 1.2,
      ax: hinge ? hinge.ax : dz, az: hinge ? hinge.az : -dx, angle: 0,
      spin: hinge ? 0.25 : tall ? 0.35 : 0.08 + this.rng() * 0.2, age: 0, voxels, hinge: !!hinge,
    });
    if (cells.length > 60) this.events.push({ type: 'collapse', x: cx, y: (y0 + y1) / 2, z: cz, size: cells.length });
    if (cells.length > T.slowSize && this.slowWait <= 0) {
      this.s.slow = T.slowTime; this.slowWait = T.slowCooldown;
      this.events.push({ type: 'slow' });
    }
  }

  /** A broken bridge or railway: the whole stretch between two posts sags in two halves. */
  private spans(n: number): void {
    const f = this.info[n], deck = f.deck!, st = this.s.structures[n];
    const along = deck.axis === 'x';
    const c0 = along ? st.z0 : st.x0, c1 = along ? st.z1 : st.x1, width = c1 - c0 + 1;
    const at = (a: number, c: number, y: number) => (along ? idx(a, y, c) : idx(c, y, a));
    for (const span of f.spans) {
      if (span.gone) continue;
      let weak = -1, worst = 0.55;
      for (let a = span.from; a <= span.to; a++) {
        let left = 0;
        for (let c = c0; c <= c1; c++) if (this.s.owner[at(a, c, deck.y)] === n + 1) left++;
        if (left / width < worst) { worst = left / width; weak = a; }
      }
      const unpropped = span.piers.some((p) => this.s.structures[p].alive < this.s.structures[p].total * 0.5);
      if (weak < 0 && !unpropped) continue;
      if (weak < 0) weak = Math.round((span.from + span.to) / 2);
      span.gone = true;
      const mid = (c0 + c1 + 1) / 2;
      for (const [a0, a1, end, dir] of [[span.from - 1, weak, span.from - 1, 1], [weak + 1, span.to + 1, span.to + 2, -1]]) {
        const cells: number[] = [];
        for (let y = deck.y; y <= deck.y + 1; y++) for (let a = Math.max(a0, deck.from); a <= Math.min(a1, deck.to); a++) {
          for (let c = c0; c <= c1; c++) if (this.s.owner[at(a, c, y)] === n + 1) cells.push(at(a, c, y));
        }
        if (!cells.length) continue;
        // hinge at the post, the free end drops
        this.fall(cells, { x: 0, z: 0 }, along ? { x: end, y: deck.y, z: mid, ax: 0, az: -dir } : { x: mid, y: deck.y, z: end, ax: dir, az: 0 });
      }
      this.events.push({ type: 'collapse', x: along ? weak : deck.at, y: deck.y, z: along ? deck.at : weak, size: 200 });
    }
  }

  private bang(n: number): void {
    const st = this.s.structures[n];
    const x = (st.x0 + st.x1 + 1) / 2, z = (st.z0 + st.z1 + 1) / 2;
    for (let y = st.y0; y <= st.y1; y++) for (let k = st.z0; k <= st.z1; k++) for (let i = st.x0; i <= st.x1; i++) {
      if (this.s.owner[idx(i, y, k)] !== n + 1) continue;
      const m = this.remove(i, y, k);
      if (this.rng() < 0.6) this.spawn(i + 0.5, y + 0.5, k + 0.5, (i + 0.5 - x) * 6, 9 + this.rng() * 12, (k + 0.5 - z) * 6, m);
    }
    this.events.push({ type: 'boom', x, y: 3, z, size: 3 });
    this.blast(x, 2, z, 8, 300, 15);
  }

  /** dt is real time; slow motion stretches what falls, not the players. */
  step(dt: number): void {
    const s = this.s;
    this.slowWait -= dt; this.splashWait -= dt;
    this.resolve();
    const scale = s.slow > 0 ? T.slowScale : 1;
    s.slow = Math.max(0, s.slow - dt);
    this.stepBodies(dt * scale);
    this.stepDebris(dt * scale);
    this.resolve();
  }

  private stepBodies(dt: number): void {
    const bodies = this.s.bodies;
    for (let n = bodies.length - 1; n >= 0; n--) {
      const b = bodies[n];
      b.age += dt;
      if (!b.hinge) { b.vy -= T.gravity * dt; b.px += b.vx * dt; b.py += b.vy * dt; b.pz += b.vz * dt; }
      b.spin += (b.hinge ? 2.2 * Math.cos(b.angle) : 2.6 * Math.sin(b.angle + 0.15)) * dt;
      b.angle = Math.min(b.hinge ? 1.45 : 2.2, b.angle + b.spin * dt);
      const count = b.voxels.length / 4, stride = Math.max(1, Math.floor(count / 70));
      const touched: number[] = [];
      for (let k = 0; k < count && touched.length < 90; k += stride) {
        const p = turn(b, k), o = k * 4;
        const moved = Math.abs(p[0] - b.px - b.voxels[o]) + Math.abs(p[1] - b.py - b.voxels[o + 1]) + Math.abs(p[2] - b.pz - b.voxels[o + 2]);
        const floor = overRiver(p[2]) ? WATER_Y : 0;
        if (p[1] < floor + 0.2 || (moved > 1.6 && this.solid(p[0], p[1], p[2]))) touched.push(p[0], p[1], p[2]);
      }
      if (touched.length >= 9 || (touched.length && b.age > 0.9) || b.age > 4) this.shatter(n, touched);
    }
  }

  private shatter(n: number, touched: number[]): void {
    const b = this.s.bodies[n], count = b.voxels.length / 4;
    this.s.bodies.splice(n, 1);
    const share = Math.min(1, (b.hinge ? 90 : 260) / count);
    let x = 0, z = 0;
    for (let k = 0; k < count; k++) {
      const p = turn(b, k);
      x += p[0]; z += p[2];
      if (this.rng() > share) continue;
      // the speed it had at that point, spinning, plus a scatter
      const rx = p[0] - b.px, ry = p[1] - b.py, rz = p[2] - b.pz, wx = b.ax * b.spin, wz = b.az * b.spin;
      this.spawn(p[0], Math.max(0.3, p[1]), p[2],
        b.vx - wz * ry * 0.6 + (this.rng() - 0.5) * 8,
        (wz * rx - wx * rz) * 0.2 - b.vy * 0.22 + this.rng() * 5,
        b.vz + wx * ry * 0.6 + (this.rng() - 0.5) * 8, b.voxels[k * 4 + 3]);
    }
    x /= count; z /= count;
    // what it lands on breaks too: the dominoes
    const hits = touched.length / 3, pick = Math.max(1, Math.floor(hits / 6));
    for (let h = 0; h < hits; h += pick) this.blast(touched[h * 3], Math.max(0.5, touched[h * 3 + 1]), touched[h * 3 + 2], count > 120 ? 2.8 : 1.8, count > 120 ? 34 : 14, 7);
    if (overRiver(z)) this.events.push({ type: 'splash', x, z, size: count });
    else this.events.push({ type: 'boom', x, y: 1, z, size: Math.min(3, 0.6 + count / 250) });
  }

  private stepDebris(dt: number): void {
    const d = this.s.debris, { pos, vel, rot } = d;
    for (let i = d.count - 1; i >= 0; i--) {
      const p = i * 3;
      d.age[i] += dt;
      vel[p + 1] -= T.gravity * dt;
      let x = pos[p] + vel[p] * dt, y = pos[p + 1] + vel[p + 1] * dt, z = pos[p + 2] + vel[p + 2] * dt;
      if (x < 0.5 || x > W - 0.5) { vel[p] *= -0.5; x = pos[p]; }
      if (z < 0.5 || z > D - 0.5) { vel[p + 2] *= -0.5; z = pos[p + 2]; }
      if (this.solid(x, y, z) && !this.solid(pos[p], pos[p + 1], pos[p + 2])) {
        if (!this.solid(pos[p], y, pos[p + 2])) { vel[p] *= -0.35; vel[p + 2] *= -0.35; x = pos[p]; z = pos[p + 2]; }
        else { vel[p + 1] = Math.abs(vel[p + 1]) * 0.3; vel[p] *= 0.7; vel[p + 2] *= 0.7; y = pos[p + 1]; }
      }
      const wet = overRiver(z);
      const floor = wet ? WATER_Y : this.pile[this.cell(x, z)] + 0.35;
      let done = false;
      if (y <= floor) {
        y = floor;
        if (wet) {
          if (this.splashWait <= 0) { this.splashWait = 0.12; this.events.push({ type: 'splash', x, z, size: 2 }); }
          done = true;
        } else {
          vel[p + 1] = Math.abs(vel[p + 1]) * 0.34; vel[p] *= 0.66; vel[p + 2] *= 0.66; rot[p + 2] *= 0.6;
          if (vel[p + 1] < 1.8 && Math.abs(vel[p]) + Math.abs(vel[p + 2]) < 2) done = true;
        }
      }
      pos[p] = x; pos[p + 1] = y; pos[p + 2] = z;
      rot[p] += rot[p + 2] * dt; rot[p + 1] += rot[p + 2] * 0.6 * dt;
      if (done || d.age[i] > 6) {
        this.settle(i);
        const last = --d.count;
        if (i !== last) {
          for (const a of [pos, vel, rot]) a.copyWithin(p, last * 3, last * 3 + 3);
          d.mat[i] = d.mat[last]; d.age[i] = d.age[last];
        }
      }
    }
  }
}

const SIDES = [[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1]];
const out: [number, number, number] = [0, 0, 0];
/** World position of voxel k of a body (Rodrigues about a horizontal axis). The array is reused. */
export function turn(b: Body, k: number): [number, number, number] {
  const o = k * 4, x = b.voxels[o], y = b.voxels[o + 1], z = b.voxels[o + 2];
  const c = Math.cos(b.angle), s = Math.sin(b.angle), ax = b.ax, az = b.az;
  const dot = (ax * x + az * z) * (1 - c);
  out[0] = b.px + x * c + -az * y * s + ax * dot;
  out[1] = b.py + y * c + (az * x - ax * z) * s;
  out[2] = b.pz + z * c + ax * y * s + az * dot;
  return out;
}
