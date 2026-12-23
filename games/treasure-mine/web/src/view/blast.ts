/** What a blast looks like: flying blocks, toy smoke, a ring, a flash, and gems and dust raining down. */
import { kit, type Block } from '@shared/blocks/index.ts';
import { BLAST, STRIDE, type Barrel, type GameEvent, type GameState } from '../contract.ts';
import type { Ctx } from './crew.ts';
import { clamp01, hash } from './gfx.ts';
import { material } from './mine.ts';
import { barrel } from './props.ts';

interface Bit { b: Block; x: number; y: number; z: number; vx: number; vy: number; vz: number; s: number; spin: number; t: number; life: number; smoke: boolean }
interface Shock { x: number; y: number; t: number }
const FALL = 26;

export class Blasts {
  private swarm = kit.createSwarm(460);
  readonly object = this.swarm.object;
  private bits: Bit[] = [];
  private shocks: Shock[] = [];
  private dice = 1;

  clear(): void { this.bits = []; this.shocks = []; }
  private rnd(): number { return hash(this.dice++, 77); }

  boom(c: Ctx, e: Extract<GameEvent, { type: 'boom' }>): void {
    const x = e.x * 2, y = -e.y * 2;
    c.rig.shake(e.chain ? 0.4 : 0.5);
    this.shocks.push({ x, y, t: 0 });
    c.crumbs.burst({ x, y, z: 2.4, color: '#ffb52e', count: 34, speed: 13 });
    c.crumbs.confetti(x, y + 1, 2.6, 30);
    const smoke: Block[] = ['orange', 'cloud', 'yellow', 'cloud', 'pink', 'sand'];
    for (let i = 0; i < 26; i++) {
      const a = (i / 26) * Math.PI * 2 + this.rnd() * 0.3, v = i % 2 ? 9 + this.rnd() * 6 : 3 + this.rnd() * 6;
      this.bits.push({ b: smoke[i % 6], x: x + Math.cos(a) * 0.9, y: y + Math.sin(a) * 0.9, z: 0.6 + this.rnd() * 1.6, vx: Math.cos(a) * v, vy: Math.sin(a) * v + 1.2, vz: this.rnd(), s: 0.6 + this.rnd() * 0.75, spin: (this.rnd() - 0.5) * 5, t: 0, life: 0.55 + this.rnd() * 0.55, smoke: true });
    }
  }
  /** A cell that a blast broke: its blocks fly away from the middle. */
  scatter(e: Extract<GameEvent, { type: 'dig' }>, from: { x: number; y: number }): void {
    for (let i = 0; i < 4; i++) {
      const x = e.c * 2 + 0.5 + (i % 2), y = -(e.r * 2 + 0.5 + (i >> 1)), dx = x - from.x * 2, dy = y + from.y * 2, d = Math.max(0.7, Math.hypot(dx, dy)), v = 5 + this.rnd() * 7;
      this.bits.push({ b: material(e.cell, e.r), x, y, z: 2.2, vx: (dx / d) * v, vy: (dy / d) * v * 0.8 + 6, vz: 1 + this.rnd() * 5, s: 0.5 + this.rnd() * 0.35, spin: (this.rnd() - 0.5) * 16, t: 0, life: 0.9 + this.rnd() * 0.5, smoke: false });
    }
  }

  /** `dt` is slow in slow motion. Returns how bright the last flash still is and where. */
  draw(c: Ctx, s: GameState, dt: number): { x: number; y: number; k: number } | null {
    const { pens: p, t } = c;
    this.swarm.begin();
    for (const q of this.bits) {
      q.t += dt;
      const u = q.t / q.life;
      if (u >= 1) continue;
      if (q.smoke) { const drag = Math.exp(-3.2 * dt); q.vx *= drag; q.vy *= drag; } else q.vy -= FALL * dt;
      q.x += q.vx * dt; q.y += q.vy * dt; q.z += q.vz * dt;
      const size = q.smoke ? q.s * Math.min(1, u * 6 + 0.35) * (u > 0.4 ? 1 - (u - 0.4) / 0.6 : 1) : q.s * (u > 0.75 ? (1 - u) * 4 : 1);
      this.swarm.add(q.b, q.x, q.y, q.z, Math.max(0.01, size), q.spin * q.t, q.spin * q.t * 0.7, q.spin * q.t * 0.4, q.smoke ? 0.3 * (1 - u) : 0.05);
    }
    this.swarm.end();
    this.bits = this.bits.filter((q) => q.t < q.life);
    let flash: { x: number; y: number; k: number } | null = null;
    for (const r of this.shocks) {
      r.t += dt / 0.5;
      if (r.t >= 1) continue;
      const out = (1 - (1 - r.t) ** 3) * (BLAST.radius * 2 + 1.6), k = 1 - r.t;
      for (let i = 0; i < 28; i++) {
        const a = (i / 28) * Math.PI * 2;
        p.bright.at(r.x + Math.cos(a) * out, r.y + Math.sin(a) * out, 2.7, 0, 1, 0, a).box(0, 0, 0, 0.16 + 0.5 * k, 0.4 * k + 0.05, 0.05, i % 2 ? '#fff6c0' : '#ffb13a');
      }
      p.halos.add(r.x, r.y, 3, 6 * (0.6 + r.t), '#ff9a3a', 0.55 * k * k); // warm, never a white screen: chains may not strobe
      if (r.t < 0.25) p.halos.star(r.x, r.y, 3.4, 6, '#fff0b0', 0.9 * (1 - r.t * 4));
      flash = { x: r.x, y: r.y, k };
    }
    this.shocks = this.shocks.filter((r) => r.t < 1);
    for (const b of s.barrels) if (b.state !== 'gone' && Math.abs(b.depth - s.depth) < 2) this.barrel(c, b, t);
    return flash;
  }

  private barrel(c: Ctx, b: Barrel, t: number): void {
    const { pens: p } = c, x = b.c * 2 + 1, y = -(b.r * 2 + 1), z = 2.1;
    if (b.r < b.depth * STRIDE) return;
    p.solid.at(x, y, z).box(0, 0, -0.03, 1.9, 1.9, 0.05, '#3a2436');
    if (b.state === 'asleep') {
      barrel(p, (q) => q.at(x, y - 0.14, z + 0.2, 0, 1), t + b.id, -1, false);
      p.halos.add(x, y, z + 0.9, 1.5, '#ffd23f', 0.16 + 0.08 * Math.sin(t * 2.4 + b.id));
      return;
    }
    const lit = clamp01(1 - b.fuse / Math.max(0.01, b.span)), left = b.fuse, rate = left > 0.9 ? 2 : left > 0.45 ? 3 : 5;
    const flash = (left * rate) % 1 > 0.55, puff = 1.04 + 0.28 * lit * lit + (flash ? 0.05 : 0), wob = Math.sin(t * 34) * 0.05 * lit;
    barrel(p, (q) => q.at(x, y - 0.14, z + 0.35, 0, puff, 0, wob), t, lit, flash);
    p.halos.add(x, y, z + 1.2, 2.2 + lit, '#ff8a3a', flash ? 0.4 : 0.25);
    p.halos.star(x + 0.3, y + 1, z + 1.4, 1.2, '#fff0a0', 0.7 + 0.5 * Math.sin(t * 40));
    // How far it will reach: a ring that closes in on it as the fuse gets shorter.
    const out = (BLAST.radius * 2 + 1) * (1 - 0.72 * lit);
    for (let i = 0; i < 20; i++) { const a = (i / 20) * Math.PI * 2 + t * 0.7; p.bright.at(x + Math.cos(a) * out, y + Math.sin(a) * out, 2.6, 0, 1, 0, a).box(0, 0, 0, 0.14, 0.42, 0.05, flash ? '#ffffff' : i % 2 ? '#ffd23f' : '#ff7a4a'); }
  }
}
