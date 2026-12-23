/** The free minute: anything sticks anywhere. */
import type { Block } from '@shared/blocks/contract.ts';
import { DECO_KINDS, KIDS, type Cursor, type DecoKind, type Model, type Seat } from '../contract.ts';
import { turnTable } from './crane.ts';
import { DECORATE } from './tuning.ts';
import { clamp } from './util.ts';
import { figureOf, modelOf, voxelAt, type World } from './world.ts';

const PAINTS: Block[] = ['pink', 'yellow', 'blue', 'green', 'purple', 'orange', 'red'];
const SIDES = [[1, 0, 0], [-1, 0, 0], [0, 0, 1], [0, 0, -1]] as const;

/** Faces with nothing in front of them, per voxel: x+, x-, z+, z-, y+. Worked out once per figure. */
const FACES = [...SIDES, [0, 1, 0]] as const;
const faces = new Map<Model, boolean[][]>();
function openFaces(model: Model): boolean[][] {
  let open = faces.get(model);
  if (!open) {
    const cell = new Set(model.voxels.map((v) => `${v.x},${v.y},${v.z}`));
    open = model.voxels.map((v) => FACES.map(([a, b, c]) => !cell.has(`${v.x + a},${v.y + b},${v.z + c}`)));
    faces.set(model, open);
  }
  return open;
}

type Spot = { voxel: number; nx: number; ny: number; nz: number };

/** The face a person in front of the figure points at. x -1..1 across the figure, y 0..1 up. */
export function pointAt(w: World, x: number, y: number, kind: DecoKind): Spot {
  const model = modelOf(w), { decos } = figureOf(w), { turn } = w.state;
  const taken = new Set(decos.map((d) => d.voxel));
  const open = openFaces(model);
  const reach = Math.max(...model.voxels.map((v) => Math.hypot(v.x, v.z)));
  const top = Math.max(...model.voxels.map((v) => v.y)) + 1;
  const wx = x * reach, wy = y * top;
  // Hats and crowns sit on top; everything else looks at the camera.
  const up = kind === 'hat' || kind === 'crown';
  let best: Spot = { voxel: 0, nx: 0, ny: 1, nz: 0 }, least = Infinity;
  const sides = SIDES.map((n, side) => ({ n, side, look: -n[0] * Math.sin(turn) + n[2] * Math.cos(turn) })).sort((a, b) => b.look - a.look);
  model.voxels.forEach((v, i) => {
    if (taken.has(i)) return;
    const n = up ? (open[i][4] ? ([0, 1, 0] as const) : null) : sides.slice(0, 2).find((s) => open[i][s.side])?.n ?? null;
    if (!n) return;
    const p = voxelAt(v, turn);
    const score = Math.max(0, Math.abs(p.x - wx) - 0.4) * 3 + Math.max(0, Math.abs(v.y + 0.5 - wy) - 0.4) * (up ? 1.5 : 3) - p.z * 0.8;
    if (score < least) { least = score; best = { voxel: i, nx: n[0], ny: n[1], nz: n[2] }; }
  });
  return best;
}

export function stick(w: World, seat: Seat, spot: Spot, kind: DecoKind): void {
  const model = modelOf(w), figure = figureOf(w), v = model.voxels[spot.voxel];
  const paint = PAINTS[Math.floor(w.rng() * PAINTS.length)];
  if (kind === 'paint') {
    model.voxels.forEach((o, i) => {
      if (Math.hypot(o.x - v.x, o.y - v.y, o.z - v.z) <= DECORATE.paintRadius) figure.colors[i] = paint;
    });
  } else {
    const own = figure.decos.filter((d) => d.seat === seat);
    if (own.length >= DECORATE.perSeat) figure.decos.splice(figure.decos.indexOf(own[0]), 1);
    figure.decos.push({ kind, seat, ...spot, at: w.state.time });
  }
  w.events.push({ type: 'deco', seat, kind, ...voxelAt(v, w.state.turn), block: kind === 'paint' ? paint : figure.colors[spot.voxel] });
}

/** The next thing in the hand. Both children get the same things in the same order. */
function nextKind(bag: DecoKind[]): DecoKind {
  bag.push(bag.shift()!);
  return bag[0];
}
export function aim(w: World, c: Cursor): void { Object.assign(c, pointAt(w, c.x, c.y, c.next)); }

/** True when everybody is happy with it. */
export function updateDecorate(w: World, dt: number): boolean {
  const { state } = w;
  turnTable(w, dt, w.here[0] ? null : Math.sin(state.phaseTime * 0.25) * 1.2);
  for (const kid of KIDS) {
    const i = w.inputs[kid + 1], c = state.cursors[kid], k = state.kids[kid];
    c.x = clamp(c.x + i.x * DECORATE.cursorSpeed * dt, -1, 1);
    c.y = clamp(c.y - i.y * DECORATE.cursorSpeed * dt, 0, 1);
    if (i.aPressed && w.cooldown[kid + 1] <= 0) {
      aim(w, c);
      stick(w, (kid + 1) as Seat, c, c.next);
      c.next = nextKind(w.bags[kid]);
      k.cheer = 1;
      w.cooldown[kid + 1] = DECORATE.cooldown;
    }
    aim(w, c);
  }
  if (w.inputs[0].aPressed && w.cooldown[0] <= 0) {
    const kind = DECO_KINDS[Math.floor(w.rng() * DECO_KINDS.length)];
    stick(w, 0, pointAt(w, w.rng() * 1.4 - 0.7, 0.15 + w.rng() * 0.8, kind), kind);
    w.cooldown[0] = DECORATE.cooldown;
  }
  w.cooldown = w.cooldown.map((c) => Math.max(0, c - dt)) as typeof w.cooldown;
  const boss = w.here[0] ? w.inputs[0].startPressed : w.inputs[1].startPressed || w.inputs[2].startPressed;
  return state.phaseTime > DECORATE.max || Math.min(...w.quiet) > DECORATE.idle || (boss && state.phaseTime > DECORATE.minStart);
}
