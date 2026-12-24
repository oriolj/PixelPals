/** Which empty places the blocks of a cube go to. Any cube always finds a home. */
import type { Block } from '@shared/blocks/contract.ts';
import { type KidIndex } from '../contract.ts';
import { BUILD, FLIGHT } from './tuning.ts';
import { figureOf, modelOf, voxelAt, type World } from './world.ts';

/** Small empty cells (the crane's pieces are not for the children). */
export function emptyCells(w: World): number[] {
  const model = modelOf(w), { cells } = figureOf(w);
  return model.voxels.flatMap((v, i) => (cells[i] === 0 && !model.parts[v.part].special ? [i] : []));
}

/** Share of the small cells that are filled. */
export function progress(w: World): number {
  const model = modelOf(w), { cells } = figureOf(w);
  let all = 0, full = 0;
  model.voxels.forEach((v, i) => { if (!model.parts[v.part].special) { all++; if (cells[i] === 2) full++; } });
  return all ? full / all : 1;
}

/** -1..1: how much a cell looks towards the direction (dx, dz). */
function facing(w: World, i: number, dx: number, dz: number): number {
  const p = voxelAt(modelOf(w).voxels[i], w.state.turn), r = Math.hypot(p.x, p.z);
  return r < 0.5 ? 0 : ((p.x * dx + p.z * dz) / r) * Math.min(1, r / 2);
}

export function burst(w: World, kid: KidIndex, cube: { block: Block; count: number; bonus: boolean; x: number; y: number; z: number }, own: boolean): void {
  const { state, events, rng } = w;
  const model = modelOf(w), figure = figureOf(w), d = Math.hypot(cube.x, cube.z) || 1;
  const dx = cube.x / d, dz = cube.z / d;
  const from = { fromX: cube.x, fromY: cube.y + 0.6, fromZ: cube.z };
  if (cube.bonus) {
    for (let i = 0; i < cube.count; i++) {
      state.flights.push({ id: w.nextId++, kid, block: cube.block, voxel: -1, ...from, delay: i * FLIGHT.gap, progress: 0, arc: FLIGHT.arc + 2, finish: 'sparkle', note: i });
    }
    events.push({ type: 'burst', kid, x: cube.x, y: from.fromY, z: cube.z, block: cube.block, count: cube.count, front: true, own, bonus: true });
    return;
  }
  const pool = emptyCells(w);
  const looks = new Map(pool.map((i) => [i, facing(w, i, dx, dz)]));
  const front = pool.filter((i) => looks.get(i)! > 0.25).length >= Math.min(3, pool.length);
  // Bottom first, the child's side first, the right colour first; then neighbours of the first one.
  const base = (i: number) => model.voxels[i].y * 0.6 - looks.get(i)! * 1.5 + (model.voxels[i].block === cube.block ? 0 : 3);
  const first = pool.reduce((best, i) => (best < 0 || base(i) < base(best) ? i : best), -1);
  if (first < 0) return;
  const v0 = model.voxels[first];
  const near = (i: number) => base(i) + 0.7 * Math.hypot(model.voxels[i].x - v0.x, model.voxels[i].y - v0.y, model.voxels[i].z - v0.z);
  const picked = pool.sort((a, b) => near(a) - near(b) || a - b).slice(0, cube.count);
  const area = new Map<Block, number>();
  for (const v of model.voxels) area.set(v.block, (area.get(v.block) ?? 0) + 1);
  const wantStripe = rng() < 0.55;
  picked.forEach((voxel, i) => {
    const block = model.voxels[voxel].block;
    let finish: 'match' | 'stripe' | 'repaint' = 'match';
    if (block !== cube.block) {
      const room = w.stripes < model.voxels.length * BUILD.stripeShare && area.get(block)! >= BUILD.stripeMinColour;
      finish = wantStripe && room ? 'stripe' : 'repaint';
      if (finish === 'stripe') { w.stripes++; figure.colors[voxel] = cube.block; }
    }
    figure.cells[voxel] = 1;
    state.flights.push({
      id: w.nextId++, kid, block: cube.block, voxel, ...from, delay: i * FLIGHT.gap, progress: 0,
      arc: front ? FLIGHT.arc : FLIGHT.backArc, finish, note: i,
    });
  });
  if (front && own) state.stars++;
  events.push({ type: 'burst', kid, x: cube.x, y: from.fromY, z: cube.z, block: cube.block, count: picked.length, front, own, bonus: false });
}

export function updateFlights(w: World, dt: number): void {
  const { state, events } = w, model = modelOf(w), figure = figureOf(w);
  state.flights = state.flights.filter((f) => {
    if (f.delay > 0) { f.delay = Math.max(0, f.delay - dt); return true; }
    f.progress = Math.min(1, f.progress + dt / (f.arc > FLIGHT.arc + 3 ? FLIGHT.backTime : FLIGHT.time));
    if (f.progress < 1) return true;
    const p = f.voxel < 0 ? sparkleAt(w) : voxelAt(model.voxels[f.voxel], state.turn);
    if (f.voxel >= 0) figure.cells[f.voxel] = 2;
    const last = !state.flights.some((o) => o !== f && o.kid === f.kid && o.note > f.note && o.fromX === f.fromX && o.fromZ === f.fromZ);
    events.push({ type: 'click', kid: f.kid, note: f.note, last, ...p, block: f.finish === 'repaint' ? model.voxels[f.voxel].block : f.block, finish: f.finish });
    return false;
  });
}

/** Sparkles land all over the figure. */
function sparkleAt(w: World): { x: number; y: number; z: number } {
  const { voxels } = modelOf(w);
  return voxelAt(voxels[Math.floor(w.rng() * voxels.length)], w.state.turn);
}
