/** A tiny voxel builder: paint boxes into parts, later cells overwrite earlier ones, hidden cells are dropped. */
import type { Block } from '@shared/blocks/contract.ts';
import type { Model, ModelId, Motion, Part, Vec3, Voxel, Gait, TrickKind } from '../contract.ts';

/** Which edges of a box are cut off: columns (seen from above), rails along z (seen from the front) or along x. */
export type Cut = '' | 'xz' | 'xy' | 'yz';
type Range = number | readonly [number, number];

interface Meta {
  id: ModelId; size: 0 | 1 | 2; gait: Gait; trick: TrickKind; mouth: Vec3; riders: readonly [Vec3, Vec3, Vec3];
}

const lo = (r: Range): number => (typeof r === 'number' ? r : r[0]);
const hi = (r: Range): number => (typeof r === 'number' ? r : r[1]);
const key = (x: number, y: number, z: number): string => `${x},${y},${z}`;
const SIDES = [[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1]] as const;
/** These swing away from the figure, so whatever is behind them must be there. */
const SWINGS: ReadonlySet<Motion> = new Set<Motion>(['wingL', 'wingR', 'armL', 'armR', 'legA', 'legB', 'spin', 'scoop']);

export class Builder {
  private readonly cells = new Map<string, Voxel>();
  private readonly parts: Part[] = [];
  private current = 0;

  constructor() { this.part('body', 'none', [0, 0, 0]); }

  /** Everything painted from now on belongs to this part. */
  part(name: string, motion: Motion, pivot: Vec3, special = false): this {
    const known = this.parts.findIndex((p) => p.name === name);
    if (known >= 0) { this.current = known; return this; }
    this.parts.push({ name, motion, pivot, special });
    this.current = this.parts.length - 1;
    return this;
  }

  /** Go back to a part made before. */
  to(name: string): this {
    this.current = this.parts.findIndex((p) => p.name === name);
    if (this.current < 0) throw new Error(`no part ${name}`);
    return this;
  }

  box(x: Range, y: Range, z: Range, block: Block, cut: Cut = ''): this {
    for (let cx = lo(x); cx <= hi(x); cx++) for (let cy = lo(y); cy <= hi(y); cy++) for (let cz = lo(z); cz <= hi(z); cz++) {
      const ex = cx === lo(x) || cx === hi(x), ey = cy === lo(y) || cy === hi(y), ez = cz === lo(z) || cz === hi(z);
      if ((cut === 'xz' && ex && ez) || (cut === 'xy' && ex && ey) || (cut === 'yz' && ey && ez)) continue;
      this.cells.set(key(cx, cy, cz), { x: cx, y: cy, z: cz, block, part: this.current });
    }
    return this;
  }

  /** The same box on both sides (give it for x > 0). */
  pair(x: Range, y: Range, z: Range, block: Block): this {
    return this.box(x, y, z, block).box([-hi(x), -lo(x)], y, z, block);
  }

  /** Recolour existing cells only; the part stays. */
  paint(x: Range, y: Range, z: Range, block: Block): this {
    for (let cx = lo(x); cx <= hi(x); cx++) for (let cy = lo(y); cy <= hi(y); cy++) for (let cz = lo(z); cz <= hi(z); cz++) {
      const v = this.cells.get(key(cx, cy, cz));
      if (v) this.cells.set(key(cx, cy, cz), { ...v, block });
    }
    return this;
  }
  paintPair(x: Range, y: Range, z: Range, block: Block): this {
    return this.paint(x, y, z, block).paint([-hi(x), -lo(x)], y, z, block);
  }

  cut(x: Range, y: Range, z: Range): this {
    for (let cx = lo(x); cx <= hi(x); cx++) for (let cy = lo(y); cy <= hi(y); cy++) for (let cz = lo(z); cz <= hi(z); cz++) {
      this.cells.delete(key(cx, cy, cz));
    }
    return this;
  }

  build(meta: Meta): Model {
    const hidden = (v: Voxel): boolean => SIDES.every(([dx, dy, dz]) => {
      const n = this.cells.get(key(v.x + dx, v.y + dy, v.z + dz));
      return n !== undefined && (n.part === v.part || !SWINGS.has(this.parts[n.part]!.motion));
    });
    const voxels = [...this.cells.values()].filter((v) => !hidden(v));
    // From the bottom up, so that index order is a sensible building order.
    voxels.sort((a, b) => a.y - b.y || a.z - b.z || a.x - b.x);
    return { ...meta, voxels, parts: this.parts };
  }
}
