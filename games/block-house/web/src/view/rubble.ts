/** The castle in pieces: every cell that no longer stands tumbles, bounces, comes to rest, and is kicked about. One draw call. */
import type { BlockSwarm } from '@shared/blocks/contract.ts';
import type { Block, GameEvent, GameState } from '../contract.ts';
import { clamp, hash, lerp } from './draw.ts';

interface Bit { block: Block; size: number; x: number; y: number; z: number; vx: number; vy: number; vz: number; rx: number; ry: number; rz: number; spin: number; wait: number; rest: boolean }
type Hit = Extract<GameEvent, { type: 'smash' }>;
const G = 24, EDGE = { x: 20, near: 9.5, far: -20 };
const spotOf = (x: number, z: number): number => (Math.floor(x) + 64) * 128 + Math.floor(z) + 64;

export class Rubble {
  private bits: (Bit | null)[] = [];
  private piles = new Map<number, number>(); // how many lie on each square
  reset(): void { this.bits = []; this.piles.clear(); }

  /** Cells that were hit fly the way of the push, faster with more power; what hung on them comes down. */
  hit(s: GameState, e: Hit): void {
    const { plan } = s.house;
    const throwOne = (i: number, n: number, fell: boolean): void => {
      const c = plan[i];
      if (!c || this.bits[i]) return;
      const x = c.x + 0.5, y = c.y + 0.5, z = c.z + 0.5, r = hash(i, 1), q = hash(i, 2) - 0.5;
      const away = Math.hypot(x - e.x, z - e.z) || 1, out = fell ? 1.5 + r * 2.5 : (3 + 11 * e.power) * (0.6 + r * 0.7);
      const push = fell ? 0.4 : 0.75;
      this.bits[i] = {
        block: c.block, size: 0.98, x, y, z,
        vx: (e.dx * push + ((x - e.x) / away) * 0.5 + q * 0.7) * out, vz: (e.dz * push + ((z - e.z) / away) * 0.5 + (hash(i, 3) - 0.5) * 0.7) * out,
        vy: fell ? r * 2 : 4 + 9 * e.power * (0.5 + r) + 2 * r,
        rx: 0, ry: 0, rz: 0, spin: (fell ? 3 : 6 + 10 * e.power) * (q > 0 ? 1 : -1), wait: fell ? Math.min(0.5, n * 0.004 + c.y * 0.02) : 0, rest: false,
      };
    };
    e.cells.forEach((i, n) => throwOne(i, n, false));
    e.falls.forEach((i, n) => throwOne(i, n, true));
  }

  update(s: GameState, dt: number, swarm: BlockSwarm): void {
    if (s.phase !== 'smash' && s.phase !== 'party') return;
    const { plan, built } = s.house, c = s.creature, party = s.phase === 'party';
    for (let i = 0; i < plan.length; i++) if (!built[i] && !this.bits[i]) this.bits[i] = this.lying(plan[i].block, i); // a run that begins at the party
    const cs = Math.cos(c.heading), sn = Math.sin(c.heading);
    const feet = party ? [s.grownup, ...s.kids, ...s.smash.riders.filter((r) => r.mode !== 'on')] : [];
    for (const [i, b] of this.bits.entries()) {
      if (!b) continue;
      if (dt > 0) {
        if (b.rest) this.kicked(b, i, c, cs, sn, Math.abs(c.speed) + (party ? 3 : 0), feet);
        if (!b.rest) this.fly(b, dt);
      }
      swarm.add(b.block, b.x, b.y, b.z, b.size, b.rx, b.ry, b.rz);
    }
  }

  private lying(block: Block, i: number): Bit {
    const a = hash(i, 5) * Math.PI * 2, r = 3 + 11 * Math.sqrt(hash(i, 6));
    const b: Bit = { block, size: 0.8, x: Math.cos(a) * r, y: 0, z: -6 + Math.sin(a) * r * 0.75, vx: 0, vy: 0, vz: 0, rx: 0, ry: a, rz: 0, spin: 0, wait: 0, rest: false };
    this.lie(b);
    return b;
  }
  private floor(b: Bit): number { return b.size / 2 + Math.min(3, this.piles.get(spotOf(b.x, b.z)) ?? 0) * b.size * 0.8; }
  private lie(b: Bit): void {
    b.y = this.floor(b);
    b.rest = true;
    b.vx = b.vy = b.vz = 0;
    b.rx = Math.round(b.rx / (Math.PI / 2)) * (Math.PI / 2) + (hash(b.x * 97, b.z * 89) - 0.5) * 0.25;
    b.rz = Math.round(b.rz / (Math.PI / 2)) * (Math.PI / 2);
    const k = spotOf(b.x, b.z);
    this.piles.set(k, (this.piles.get(k) ?? 0) + 1);
  }
  private fly(b: Bit, dt: number): void {
    if (b.wait > 0) { b.wait -= dt; return; }
    b.vy -= G * dt;
    b.x += b.vx * dt; b.y += b.vy * dt; b.z += b.vz * dt;
    b.rx += b.spin * dt; b.rz += b.spin * 0.6 * dt;
    b.size = lerp(b.size, 0.8, clamp(dt * 2)); // a little smaller on the ground, so the heap stays low
    if (Math.abs(b.x) > EDGE.x) { b.x = Math.sign(b.x) * EDGE.x; b.vx *= -0.4; }
    if (b.z > EDGE.near) { b.z = EDGE.near; b.vz *= -0.4; } else if (b.z < EDGE.far) { b.z = EDGE.far; b.vz *= -0.4; }
    const low = this.floor(b);
    if (b.y > low || b.vy > 0) return;
    b.y = low;
    if (b.vy > -4.5) return this.lie(b);
    b.vy *= -0.34; b.vx *= 0.55; b.vz *= 0.55; b.spin *= 0.5;
  }
  /** Out of the way of the creature, and of dancing feet. */
  private kicked(b: Bit, i: number, c: GameState['creature'], cs: number, sn: number, speed: number, feet: readonly { x: number; z: number }[]): void {
    let dx = b.x - c.x, dz = b.z - c.z, hard = speed;
    const along = dx * cs - dz * sn, side = dx * sn + dz * cs;
    if (Math.abs(along) > 5 || Math.abs(side) > 2.3 || speed < 1.5) {
      const f = feet.find((p) => Math.hypot(b.x - p.x, b.z - p.z) < 1.7);
      if (!f) return;
      dx = b.x - f.x; dz = b.z - f.z - 1.5; hard = 4; // away from the camera
    } else { const w = Math.sign(side) || 1; dx = sn * w + cs * 0.6; dz = cs * w - sn * 0.6; }
    const l = Math.hypot(dx, dz) || 1, k = spotOf(b.x, b.z), r = hash(i, Math.floor(b.x * 7));
    this.piles.set(k, Math.max(0, (this.piles.get(k) ?? 1) - 1));
    b.rest = false;
    b.vx = (dx / l) * hard * (0.5 + r * 0.6); b.vz = (dz / l) * hard * (0.5 + r * 0.6); b.vy = 3 + hard * 0.45 * r; b.spin = (r - 0.5) * 20;
  }
}
