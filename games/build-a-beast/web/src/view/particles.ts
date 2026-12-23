/** Everything that flies apart. Drawn into the scene's two batches; `drift` carries them along with the road. */
import * as THREE from 'three';
import { createRng } from '@shared/rng.ts';
import type { TrickKind } from '../contract.ts';
type Drawer = { add(kind: Kind, matrix: THREE.Matrix4, color: THREE.Color, alpha?: number): void };
import type { PROPS } from './geo.ts';
import { clamp, PI, place } from './util.ts';

export type PropKind = keyof typeof PROPS;
type Kind = TrickKind | 'cube' | 'ball';
interface Bit {
  kind: Kind; color: THREE.Color; x: number; y: number; z: number; vx: number; vy: number; vz: number;
  size: number; life: number; full: number; gravity: number; drag: number; spin: number; rx: number; ry: number; grow: number; road: number;
}
export interface Shot { x: number; y: number; z: number; vx?: number; vy?: number; vz?: number; spread?: number; count?: number; kind?: Kind; colors: readonly THREE.Color[]; size?: number; life?: number; gravity?: number; drag?: number; grow?: number; road?: number }

/** These glow by themselves and may be see-through. */
const GLOW: Partial<Record<Kind, number>> = { fire: 0.92, water: 0.8, bubbles: 0.5, stars: 1, hearts: 1, ball: 1 };
const list = (...c: string[]) => c.map((x) => new THREE.Color(x));
export const PARTY = list('#ff4d6a', '#ffd23f', '#3fa7ff', '#5fdc6f', '#ff9a3c', '#c47bff');
export const TRICK_COLORS: Record<TrickKind, THREE.Color[]> = {
  confetti: PARTY, fire: list('#ff5a1f', '#ff9a1f', '#ffd23f', '#fff0a0'), water: list('#3fa7ff', '#7fd0ff', '#c9f0ff'), bubbles: list('#a9e6ff', '#ffc4ea', '#d9c9ff', '#c9ffe6'),
  stars: list('#ffd23f', '#fff0a0', '#ffb02e'), snow: list('#ffffff', '#d5efff', '#a9d8ff'), mud: list('#7d5636', '#9a6a43', '#5e3f27'), hearts: list('#ff3f62', '#ff7fa6', '#ffb0c8'),
};
const PHYSICS: Record<TrickKind, { gravity: number; drag: number; size: number; grow: number }> = {
  confetti: { gravity: 5, drag: 1.6, size: 1, grow: 0 }, fire: { gravity: -4, drag: 1.3, size: 1.2, grow: 1.6 }, water: { gravity: 16, drag: 0.3, size: 1, grow: 0.3 },
  bubbles: { gravity: -2.5, drag: 1.8, size: 1.1, grow: 0.8 }, stars: { gravity: 2, drag: 1, size: 1.2, grow: 0 }, snow: { gravity: 3, drag: 1.8, size: 1, grow: 0 },
  mud: { gravity: 18, drag: 0.4, size: 1.1, grow: 0 }, hearts: { gravity: -3, drag: 1.6, size: 1.2, grow: 0.5 },
};

export class Particles {
  readonly random = createRng(5);
  private bits: Bit[] = [];
  private m = new THREE.Matrix4();
  constructor(private max: number) {}
  clear(): void { this.bits.length = 0; }
  between(a: number, b: number): number { return a + this.random() * (b - a); }

  shoot({ x, y, z, vx = 0, vy = 0, vz = 0, spread = 4, count = 12, kind = 'cube', colors, size = 0.25, life = 0.9, gravity = 14, drag = 0.5, grow = 0, road = 1 }: Shot): void {
    for (let i = 0; i < count; i++) {
      const a = this.random() * PI * 2, u = this.random() * 2 - 1, r = Math.sqrt(1 - u * u), k = spread * this.between(0.4, 1), full = life * this.between(0.65, 1.15);
      this.bits.push({
        kind, color: colors[Math.floor(this.random() * colors.length)], x, y, z, vx: vx + Math.cos(a) * r * k, vy: vy + u * k, vz: vz + Math.sin(a) * r * k,
        size: size * this.between(0.7, 1.3), life: full, full, gravity, drag, grow, road, spin: this.between(-7, 7), rx: this.random() * 6, ry: this.random() * 6,
      });
    }
    if (this.bits.length > this.max) this.bits.splice(0, this.bits.length - this.max);
  }
  trick(kind: TrickKind, at: Omit<Shot, 'kind' | 'colors'>, seat: THREE.Color, big = 1): void {
    const p = PHYSICS[kind];
    this.shoot({ gravity: p.gravity, drag: p.drag, grow: p.grow, life: 1.1, ...at, size: p.size * big * (at.size ?? 1), kind, colors: [...TRICK_COLORS[kind], seat] });
  }
  firework(x: number, y: number, z: number, color: THREE.Color): void {
    this.shoot({ x, y, z, spread: 13, count: 26, kind: 'stars', colors: [color, TRICK_COLORS.stars[1]], size: 1.1, life: 1.3, gravity: 5, drag: 1.7, road: 0 });
  }

  /** drift = how fast the ground slides towards +z. */
  update(dt: number, drift: number): void {
    let n = 0;
    for (const b of this.bits) {
      b.life -= dt;
      if (b.life <= 0) continue;
      const slow = Math.exp(-b.drag * dt);
      b.vx *= slow; b.vy = b.vy * slow - b.gravity * dt; b.vz *= slow;
      b.x += b.vx * dt; b.y += b.vy * dt; b.z += (b.vz + drift * b.road) * dt;
      if (b.y < 0.12 && b.vy < 0) { b.y = 0.12; b.vy *= -0.35; b.vx *= 0.7; b.vz *= 0.7; }
      b.rx += b.spin * dt; b.ry += b.spin * 0.7 * dt;
      this.bits[n++] = b;
    }
    this.bits.length = n;
  }
  draw(solid: Drawer, glow: Drawer, yaw: number): void {
    for (const b of this.bits) {
      const age = 1 - b.life / b.full, s = b.size * (1 + b.grow * age) * clamp(b.life / b.full * 3.5) * clamp(age * 14 + 0.3);
      const alpha = GLOW[b.kind], face = b.kind === 'stars' || b.kind === 'hearts' || b.kind === 'snow';
      place(this.m, b.x, b.y, b.z, s, face ? 0 : b.rx, face ? yaw : b.ry, face ? b.rx * 0.3 : 0);
      if (alpha === undefined) solid.add(b.kind, this.m, b.color); else glow.add(b.kind, this.m, b.color, alpha);
    }
  }
}
