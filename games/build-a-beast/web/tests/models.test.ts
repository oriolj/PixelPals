import { describe, expect, it } from 'vitest';
import { BLOCKS } from '@shared/blocks/contract.ts';
import { MODEL_IDS } from '../src/contract.ts';
import { MODELS } from '../src/models/index.ts';

const COUNT = [[60, 100], [100, 165], [165, 250]] as const;
const key = (x: number, y: number, z: number): string => `${x},${y},${z}`;

describe.each(MODEL_IDS.map((id, i) => [id, Math.floor(i / 4)] as const))('%s', (id, size) => {
  const m = MODELS[id];
  const at = new Map(m.voxels.map((v) => [key(v.x, v.y, v.z), v]));
  const near = (x: number, y: number, z: number) =>
    [[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1]]
      .map(([a, b, c]) => at.get(key(x + a!, y + b!, z + c!))).filter((v) => v !== undefined);
  /** How many cells hang together with the first one. Blocks round a cut corner share an edge, not a face. */
  const reach = (cells: typeof m.voxels): number => {
    const left = new Set(cells), queue = [cells[0]!];
    left.delete(cells[0]!);
    for (const v of queue) for (const n of left) {
      if (Math.max(Math.abs(n.x - v.x), Math.abs(n.y - v.y), Math.abs(n.z - v.z)) === 1
        && Math.abs(n.x - v.x) + Math.abs(n.y - v.y) + Math.abs(n.z - v.z) <= 2) { left.delete(n); queue.push(n); }
    }
    return queue.length;
  };

  it('has its id, size and a fair number of blocks in several colours', () => {
    expect(m.id).toBe(id);
    expect(m.size).toBe(size);
    expect(m.voxels.length).toBeGreaterThanOrEqual(COUNT[size]![0]);
    expect(m.voxels.length).toBeLessThanOrEqual(COUNT[size]![1]);
    expect(new Set(m.voxels.map((v) => v.block)).size).toBeGreaterThanOrEqual(3);
  });

  it('stands on the ground, in bounds, on whole cells, never two in one', () => {
    expect(at.size).toBe(m.voxels.length);
    expect(Math.min(...m.voxels.map((v) => v.y))).toBe(0);
    for (const v of m.voxels) {
      expect([v.x, v.y, v.z].every(Number.isInteger)).toBe(true);
      expect(Math.abs(v.x)).toBeLessThanOrEqual(6);
      expect(Math.abs(v.z)).toBeLessThanOrEqual(7);
      expect(v.y).toBeGreaterThanOrEqual(0);
      expect(v.y).toBeLessThanOrEqual(12);
      expect(BLOCKS).toContain(v.block);
      expect(m.parts[v.part]).toBeDefined();
    }
  });

  it('is one piece, with and without the crane pieces, and hides no block inside', () => {
    expect(reach(m.voxels)).toBe(m.voxels.length);
    const plain = m.voxels.filter((v) => !m.parts[v.part]!.special);
    expect(reach(plain)).toBe(plain.length);
    m.parts.forEach((p, i) => { const own = m.voxels.filter((v) => v.part === i); if (p.special) expect(reach(own), p.name).toBe(own.length); });
    for (const v of m.voxels) {
      const n = near(v.x, v.y, v.z);
      if (n.length === 6) expect(n.some((o) => o.part !== v.part), `hidden ${key(v.x, v.y, v.z)}`).toBe(true);
    }
  });

  it('has crane pieces that hold on to the plain body and can come down from above', () => {
    expect(m.parts[0]!.special).toBe(false);
    expect(new Set(m.parts.map((p) => p.name)).size).toBe(m.parts.length);
    m.parts.forEach((p, i) => expect(m.voxels.some((v) => v.part === i), p.name).toBe(true));
    const specials = m.parts.flatMap((p, i) => (p.special ? [i] : []));
    expect(specials.length).toBe(size === 2 || id === 'rocket' ? 3 : 2);
    for (const i of specials) {
      const cells = m.voxels.filter((v) => v.part === i);
      expect(cells.length, m.parts[i]!.name).toBeGreaterThanOrEqual(5);
      expect(cells.length, m.parts[i]!.name).toBeLessThanOrEqual(30);
      const plain = m.voxels.filter((v) => !m.parts[v.part]!.special);
      expect(reach([...plain, ...cells]), `${m.parts[i]!.name} holds`).toBe(plain.length + cells.length);
      for (const v of cells) for (const o of m.voxels) {
        if (o.part !== i && o.x === v.x && o.z === v.z) expect(o.y, `${m.parts[i]!.name} under ${m.parts[o.part]!.name}`).toBeLessThan(v.y);
      }
    }
  });

  it('has room for three riders on top', () => {
    m.riders.forEach(([x, y, z], i) => {
      const under = m.voxels.filter((v) => Math.abs(v.x - x) <= 0.5 && Math.abs(v.z - z) <= 0.5 && v.y + 1 <= y && y - v.y - 1 <= 0.3);
      expect(under.length, `rider ${i} stands on something`).toBeGreaterThan(0);
      const blocked = m.voxels.filter((v) => Math.abs(v.x - x) < 0.94 && Math.abs(v.z - z) < 0.94 && v.y + 1 > y + 0.01 && v.y < y + 2.5);
      expect(blocked, `rider ${i} has room`).toEqual([]);
      m.riders.slice(i + 1).forEach((o) => expect(Math.hypot(o[0] - x, o[1] - y, o[2] - z)).toBeGreaterThanOrEqual(1.6));
    });
    expect(m.riders[1][0]).toBeLessThan(0);
    expect(m.riders[2][0]).toBeGreaterThan(m.riders[1][0]);
  });

  it('has only finite numbers, and a mouth outside the blocks', () => {
    for (const v of [m.mouth, ...m.riders, ...m.parts.map((p) => p.pivot)]) expect(v.every(Number.isFinite)).toBe(true);
    expect(at.has(key(Math.round(m.mouth[0]), Math.floor(m.mouth[1]), Math.round(m.mouth[2])))).toBe(false);
  });
});
