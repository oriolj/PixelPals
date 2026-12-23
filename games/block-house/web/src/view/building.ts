/**
 * A building (the house, or the creature) from plan + built. Placed cells are in a BlockWorld;
 * cells on their way fly in the swarm. `built` is the truth: whatever the events said or missed,
 * every cell that is built and not flying stands.
 */
import * as THREE from 'three';
import type { BlockSwarm, BlockWorld, Crumbs, Kit } from '@shared/blocks/contract.ts';
import type { Building, Cell } from '../contract.ts';
import { arc, hash, lerp, smooth, type Draw } from './draw.ts';

interface Flight { i: number; t: number; time: number; x: number; y: number; z: number; drop: boolean }
const FLY = 0.62, STAGGER = 0.055;

export class BuildingView {
  /** Move and turn this; the cells are local to it. */
  readonly group = new THREE.Group();
  private readonly world: BlockWorld;
  private plan: Cell[] = [];
  private stands: Uint8Array = new Uint8Array(0); // 0 missing, 1 flying, 2 stands
  private flights: Flight[] = [];
  private windows: number[] = [];
  /** Top of what stands, eased by nobody: for the camera. */
  top = 0;

  /** `loose` cells are drawn by the owner (moving legs), not by the world. */
  constructor(kit: Kit, private readonly loose: (c: Cell) => boolean = () => false) {
    this.world = kit.createWorld();
    this.group.add(this.world.object);
  }

  private load(plan: Cell[]): void {
    this.plan = plan;
    this.world.clear();
    this.stands = new Uint8Array(plan.length);
    this.flights = [];
    this.top = 0;
    this.windows = plan.flatMap((c, i) => (c.block === 'glass' ? [i] : []));
  }
  reset(): void { this.load([]); }

  /** Cells fly in from x,y,z (local), or drop straight down from `above` (one big piece). */
  place(b: Building, cells: readonly number[], x: number, y: number, z: number, above?: { x: number; y: number }): void {
    if (b.plan !== this.plan) this.load(b.plan);
    cells.forEach((i, n) => {
      if (!this.plan[i] || this.stands[i]) return;
      this.stands[i] = 1;
      this.flights.push(above
        ? { i, t: 0, time: 0.34, x: above.x, y: above.y, z: 0, drop: true }
        : { i, t: -n * Math.min(STAGGER, 0.7 / cells.length), time: FLY, x, y, z, drop: false });
    });
  }

  update(b: Building, all: boolean, dt: number, swarm: BlockSwarm, crumbs: Crumbs): void {
    if (b.plan !== this.plan) this.load(b.plan);
    const g = this.group.position;
    for (const f of this.flights) {
      f.t += dt;
      const c = this.plan[f.i], k = Math.min(1, Math.max(0, f.t / f.time));
      const cx = c.x + 0.5, cy = c.y + 0.5, cz = c.z + 0.5;
      if (k >= 1) {
        this.stand(f.i);
        if (!f.drop || f.i % 3 === 0) crumbs.burst({ x: g.x + cx, y: g.y + cy, z: g.z + cz, block: c.block, count: f.drop ? 3 : 5, speed: 2.4 });
      } else if (f.drop) {
        swarm.add(c.block, g.x + cx + f.x * (1 - k), g.y + cy + f.y * (1 - k * k), g.z + cz);
      } else if (f.t >= 0) {
        const e = smooth(k), turn = (1 - e) * (4 + hash(f.i) * 5);
        const pop = k > 0.8 ? 1 + arc((k - 0.8) / 0.2) * 0.22 : lerp(0.45, 1, k / 0.8);
        swarm.add(c.block, g.x + lerp(f.x, cx, e), g.y + lerp(f.y, cy, e) + arc(k) * (2.2 + hash(f.i, 7) * 1.4), g.z + lerp(f.z, cz, e), pop, turn, turn * 0.7, 0);
      }
    }
    if (this.flights.length) this.flights = this.flights.filter((f) => this.stands[f.i] === 1);
    for (let i = 0; i < this.plan.length; i++) {
      const want = all || b.built[i], is = this.stands[i];
      if (want && !is) this.stand(i);
      else if (!want && is) {
        this.stands[i] = 0;
        this.world.set(this.plan[i].x, this.plan[i].y, this.plan[i].z, null);
      }
    }
    this.world.update(dt);
  }
  private stand(i: number): void {
    const c = this.plan[i];
    this.stands[i] = 2;
    if (!this.loose(c)) this.world.set(c.x, c.y, c.z, c.block);
    this.top = Math.max(this.top, c.y + 1);
  }
  isUp(i: number): boolean { return this.stands[i] === 2; }

  /** The outline of what this day still wants. `only` picks one part. */
  ghost(draw: Draw, wanted: (c: Cell) => string | null): void {
    const g = this.group.position;
    this.plan.forEach((c, i) => {
      if (this.stands[i]) return;
      const tint = wanted(c);
      if (!tint) return;
      draw.ghostDepth.add('#fff', g.x + c.x + 0.5, g.y + c.y + 0.5, g.z + c.z + 0.5, 0.94);
      draw.ghost.add(tint, g.x + c.x + 0.5, g.y + c.y + 0.5, g.z + c.z + 0.5, 0.94);
    });
  }

  /** Light behind the glass: warm, and a disco when guests are in. */
  glow(draw: Draw, night: number, guests: number, time: number): void {
    if (night < 0.02) return;
    const party = ['#ff7bd0', '#7be3ff', '#ffe14d', '#9dff7b', '#c49bff', '#ff9a5c'];
    const g = this.group.position;
    const lit = this.windows.length * Math.min(1, 0.4 + guests * 0.12);
    this.windows.forEach((i, n) => {
      if (this.stands[i] !== 2) return;
      const c = this.plan[i], on = hash(n, 3) * this.windows.length < lit;
      const beat = Math.floor(time * 2 + hash(n) * 6);
      const tint = guests > 0 && on ? party[(beat + n) % party.length] : '#ffcf7a';
      draw.bright.add(tint, g.x + c.x + 0.5, g.y + c.y + 0.5, g.z + c.z + 0.5, 0.9, 0.9, 0.9, 0, 0, 0, night * (on ? 0.95 : 0.35));
      if (on) draw.glow.add(tint, g.x + c.x + 0.5, g.y + c.y + 0.5, g.z + c.z + 1.06, 1.5, 1, 1.5, Math.PI / 2, 0, 0, night * 0.5);
    });
  }
}
