/** The crane cart and the big pieces: on the pallet, on the rope, and swinging over their place. */
import * as THREE from 'three';
import type { BlockSwarm } from '@shared/blocks/contract.ts';
import { CREATURE_AT, type Cell, type GameEvent, type GameState } from '../contract.ts';
import { approach, lerp, smooth, type Draw } from './draw.ts';

const OK = '#5dff7a', WAIT = '#ffd84a';
const SWING = 3.4;             // how far a sway of 1 is while aiming
const UP = new THREE.Vector3(0, 1, 0), ONE = new THREE.Vector3(1, 1, 1);
interface Box { x0: number; x1: number; y0: number; y1: number; z0: number; z1: number }
interface Piece extends Box { key: string; cells: Cell[]; cx: number; cy: number; cz: number; ox: number; oz: number }

export class CraneView {
  private piece: Piece | null = null;
  private plan: Cell[] | null = null;
  private readonly frame = new THREE.Matrix4();
  private readonly at = new THREE.Vector3();
  private readonly turn = new THREE.Quaternion();
  private aim = 0;               // 0 driving .. 1 the arm is over the building
  private miss = 9;              // seconds since a drop that did not fit
  private x = 0; private z = 0; private facing = 0;
  private rolled = 0;
  private hang = { sway: 0, up: 5 };
  /** The seat of the driver, in the world. */
  readonly seat = { x: 0, y: 0, z: 0, facing: 0 };
  /** Where the camera must also look while a piece is hanging over the building. */
  readonly target = { on: 0, x: 0, y: 0, z: 0 };

  reset(): void { this.piece = this.plan = null; this.aim = this.target.on = 0; this.miss = 9; }

  private current(s: GameState): Piece | null {
    const build = s.phase === 'build', plan = build ? s.creature.plan : s.house.plan;
    const key = `${s.phase}${s.round}:${s.crane.piece}`;
    if (this.piece?.key === key && this.plan === plan) return this.piece;
    this.plan = plan;
    const cells = plan.filter((c) => c.part === `piece${s.crane.piece}` && c.day === (build ? 0 : s.round));
    if (!cells.length || (s.phase !== 'day' && !build)) return this.piece = null;
    const x = cells.map((c) => c.x), y = cells.map((c) => c.y), z = cells.map((c) => c.z);
    const p: Box = { x0: Math.min(...x), x1: Math.max(...x) + 1, y0: Math.min(...y), y1: Math.max(...y) + 1, z0: Math.min(...z), z1: Math.max(...z) + 1 };
    return this.piece = { ...p, key, cells, ox: build ? CREATURE_AT.x : 0, oz: build ? CREATURE_AT.z : 0, cx: (p.x0 + p.x1) / 2, cy: (p.y0 + p.y1) / 2, cz: (p.z0 + p.z1) / 2 };
  }

  /** How the piece hung when it was let go: the cells fall from there. */
  above(): { x: number; y: number } { return { x: this.hang.sway * SWING, y: this.hang.up }; }

  event(e: GameEvent): void { if (e.type === 'dropMiss') this.miss = 0; }

  draw(s: GameState, dt: number, swarm: BlockSwarm, draw: Draw): void {
    const c = s.crane, g = s.grownup, driving = g.mode === 'cart';
    this.miss += dt;
    this.aim = approach(this.aim, c.aiming ? 1 : 0, c.aiming ? 7 : 4, dt);
    if (this.aim < 0.002) this.aim = 0;
    // Off duty the cart waits beside the yard.
    const k = driving ? 1 : 1 - Math.exp(-dt * 3);
    const away = s.phase === 'smash' || s.phase === 'party'; // off the creature's ground
    this.x = lerp(this.x, driving ? g.x : away ? 21 : 11.5, k);
    this.z = lerp(this.z, driving ? g.z : away ? 4 : -1.6, k);
    this.facing = lerp(this.facing, driving ? g.facing : -0.5, k);

    const shake = driving ? Math.abs(Math.sin(s.time * 14)) * 0.02 * Math.min(1, g.speed) : 0;
    const m = this.frame.compose(this.at.set(this.x, shake, this.z), this.turn.setFromAxisAngle(UP, this.facing), ONE);
    const b = draw.solid.at(m);
    const top = 4.7;
    this.rolled += g.speed * dt * 2.6;
    const roll = this.rolled;
    // Body, bumper, a seat, four fat wheels, headlamps.
    b.add('#ffcf3f', 0, 0.62, 0, 1.5, 0.42, 2.2);
    b.add('#ff8f2e', 0, 0.46, 0, 1.6, 0.18, 2.36);
    b.add('#fff3dc', 0, 0.95, 0.86, 1.3, 0.3, 0.36);
    b.add('#7a5bd0', 0, 0.92, -0.05, 0.86, 0.2, 0.7);
    b.add('#7a5bd0', 0, 1.3, -0.42, 0.86, 0.66, 0.16);
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
      b.add('#3a3550', sx * 0.82, 0.36, sz * 0.74, 0.34, 0.72, 0.72, roll);
      b.add('#ffe9b0', sx * 0.98, 0.36, sz * 0.74, 0.08, 0.3, 0.3, roll);
    }
    draw.bright.at(m);
    for (const sx of [-0.5, 0.5]) draw.bright.add('#fff2b0', sx, 0.78, 1.12, 0.24, 0.2, 0.08);
    draw.bright.at(null);
    // The mast stands at the back; the arm reaches over the driver's head.
    b.add('#e8604a', 0, 1.6, -0.86, 0.36, 2.2, 0.36);
    b.add('#fff3dc', 0, 2.9, -0.86, 0.38, 0.4, 0.38);
    b.add('#e8604a', 0, 3.9, -0.86, 0.36, 1.7, 0.36);
    b.add('#7a5bd0', 0, top + 0.1, -0.86, 0.62, 0.5, 0.62);
    b.add('#c9c4dc', 0, top - 0.1, -1.4, 0.6, 0.6, 0.5);
    b.at(null);
    const at = (lx: number, lz: number): [number, number] => [this.x + lx * Math.cos(this.facing) + lz * Math.sin(this.facing), this.z - lx * Math.sin(this.facing) + lz * Math.cos(this.facing)];
    const [mx, mz] = at(0, -0.86), [tx, tz] = at(0, 0.7), [sx, sz] = at(0, -0.02);
    Object.assign(this.seat, { x: sx, y: 0.95, z: sz, facing: this.facing });

    const p = this.current(s);
    let hx = tx, hy = top + 0.35, hz = tz;       // the tip of the arm
    this.target.on = 0;
    if (p && c.holding) {
      const e = smooth(this.aim), boing = this.miss < 0.7 ? Math.sin((this.miss / 0.7) * Math.PI) * 2.1 : 0;
      const up = Math.max(3.4, (p.y1 - p.y0) * 0.5 + 3);
      this.hang.sway = c.sway; this.hang.up = up;
      // While driving a small copy hangs over the bonnet; over its place it is as big as it will be.
      const size = lerp(Math.min(1, 1.7 / Math.max(p.x1 - p.x0, p.y1 - p.y0, p.z1 - p.z0)), 1, e);
      const [rx, rz] = at(c.sway * 0.9, 0.75);
      const px = lerp(rx, p.ox + p.cx + c.sway * SWING, e);
      const py = lerp(3.6, p.cy + up - boing, e), pz = lerp(rz, p.oz + p.cz, e);
      const half = ((p.y1 - p.y0) / 2) * size, tilt = -c.sway * lerp(0.35, 0.1, e);
      const cs = Math.cos(tilt), sn = Math.sin(tilt);
      for (const q of p.cells) {
        const lx = (q.x + 0.5 - p.cx) * size, ly = (q.y + 0.5 - p.cy) * size;
        swarm.add(q.block, px + lx * cs - ly * sn, py + lx * sn + ly * cs, pz + (q.z + 0.5 - p.cz) * size, size * 0.98, 0, 0, tilt, 0.1);
      }
      hx = lerp(tx, p.ox + p.cx, e); hy = lerp(top + 0.35, p.cy + up + half + 2.2, e); hz = lerp(tz, pz, e);
      const ex = px - sn * half, ey = py + cs * half;
      draw.solid.beam('#fff3dc', hx, hy, hz, ex, ey, pz, 0.1);
      draw.solid.add('#5a5470', ex, ey + 0.08, pz, 0.36, 0.2, 0.36);
      if (e > 0.05) {
        const fits = Math.abs(c.sway) <= c.tolerance, tint = fits ? OK : WAIT, pulse = fits ? 1.35 : 1;
        // Its place, two posts beside it, and a bar under the piece that slides across with it.
        for (const q of p.cells) {
          draw.ghostDepth.add('#fff', p.ox + q.x + 0.5, q.y + 0.5, p.oz + q.z + 0.5, 0.96);
          draw.ghost.add(tint, p.ox + q.x + 0.5, q.y + 0.5, p.oz + q.z + 0.5, 0.96, undefined, undefined, 0, 0, 0, 1.6);
        }
        const front = p.oz + p.z1 + 0.35, high = up + p.y1 - p.y0 + 0.6;
        for (const [side, x] of [[-1, p.x0 - 0.3], [1, p.x1 + 0.3]] as const) {
          draw.bright.add(tint, p.ox + x, p.y0 + (high * e) / 2, front, 0.2 * pulse, high * e, 0.2 * pulse);
          draw.bright.add(tint, p.ox + x + side * 0.12, p.y0 + high * e, front, 0.55 * pulse, 0.55 * pulse, 0.55 * pulse, 0, s.time * 2, Math.PI / 4);
        }
        draw.bright.add(tint, px, p.y1 + 0.12, front, p.x1 - p.x0, 0.14, 0.14);
        Object.assign(this.target, { on: e, x: p.ox + p.cx, y: p.cy + up + half + 0.5, z: p.oz + p.cz });
      }
    }
    draw.solid.beam('#e8604a', mx, top + 0.3, mz, hx, hy, hz, 0.3 - 0.08 * this.aim);
    draw.solid.add('#7a5bd0', hx, hy, hz, 0.46);

    if (!p || s.complete || !driving) return;
    if (c.ready && !c.holding) {
      const { x, z } = c.depot, size = Math.min(1, 2 / Math.max(p.x1 - p.x0, p.y1 - p.y0, p.z1 - p.z0));
      const a = Math.sin(s.time * 0.7) * 0.4, cs = Math.cos(a), sn = Math.sin(a);
      for (const dx of [-0.8, 0, 0.8]) draw.solid.add('#d3a25f', x + dx, 0.1, z, 0.6, 0.16, 2.4);
      for (const q of p.cells) {
        const lx = (q.x + 0.5 - p.cx) * size, lz = (q.z + 0.5 - p.cz) * size;
        swarm.add(q.block, x + lx * cs + lz * sn, 0.4 + (q.y + 0.5 - p.y0) * size, z - lx * sn + lz * cs, size * 0.98, 0, a, 0, 0.15);
      }
      this.marker(draw, x, z, 1.9, s.time, 0.4 + (p.y1 - p.y0) * size + 0.6);
    } else if (c.holding && !c.aiming) this.marker(draw, c.dock.x, c.dock.z, 1.5, s.time, 1.2);
  }
  /** The grown-up's spot: yellow like their seat. */
  private marker(draw: Draw, x: number, z: number, r: number, time: number, y: number): void {
    const p = (time * 0.8) % 1;
    draw.round.add('#ffd84a', x, 0.025, z, r);
    draw.ring.add('#ffd84a', x, 0.04, z, r);
    draw.ring.add('#fff6c8', x, 0.045, z, r * (0.3 + 0.7 * p));
    draw.arrow.add('#ffd84a', x, y + Math.abs(Math.sin(time * 4)) * 0.5, z, 1);
  }
}
