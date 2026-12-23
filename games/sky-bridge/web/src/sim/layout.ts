import type { Rng } from '@shared/rng.ts';
import {
  LEG_KINDS, THEMES,
  type Block, type Bridge, type Gem, type Heap, type Island, type Layout, type LegKind, type Prop, type PropKind, type Route, type Row, type Star, type Theme, type Toy, type ToyKind,
} from '../contract.ts';
import { GEMS_PER_ISLAND } from './tuning.ts';

/** The middle of the road: every bridge starts and ends around it. */
export const MID = 0.5;
interface Plan { length: number; half: number; top: number; toy: ToyKind | null; heap: Block[]; props: PropKind[]; boxy?: boolean }
const PLANS: Record<Theme, Plan> = {
  meadow: { length: 18, half: 7, top: 0, toy: 'mushroom', heap: ['planks', 'red', 'planks', 'yellow'], props: ['tree', 'bush', 'flower'] },
  sheep: { length: 18, half: 7, top: 1, toy: 'bell', heap: ['wood', 'white', 'pink', 'planks'], props: ['tree', 'flower', 'fence'] },
  waterfall: { length: 18, half: 8, top: 3, toy: 'geyser', heap: ['cobble', 'blue', 'stone', 'emerald'], props: ['tree', 'rock', 'bush'], boxy: true },
  snow: { length: 18, half: 8, top: 3, toy: 'snowman', heap: ['ice', 'white', 'ice', 'purple'], props: ['pine', 'rock', 'pine'], boxy: true },
  grove: { length: 18, half: 7, top: 2, toy: 'mushroom', heap: ['red', 'yellow', 'green', 'blue', 'purple', 'orange'], props: ['mushroom', 'lamp', 'bush'] },
  cloud: { length: 18, half: 7, top: 4, toy: 'spring', heap: ['cloud', 'pink', 'lamp', 'blue'], props: ['puff', 'puff', 'flower'] },
  castle: { length: 28, half: 10, top: 12, toy: 'bell', heap: [], props: ['lamp', 'bush', 'flower'], boxy: true },
  party: { length: 24, half: 10, top: -12, toy: 'spring', heap: [], props: ['puff', 'puff', 'puff'] },
};
/** Rows of each gap. The last leg ends on a spring, then open sky. */
const GAP: Record<LegKind, number> = { plain: 10, bend: 16, branch: 15, ice: 15, dragon: 24, spring: 12 };
const SPRING_FLIGHT = 11;
const SPRING_ROWS = 3;

export function buildLayout(rng: Rng): { layout: Layout; gems: Gem[]; stars: Star[] } {
  const islands: Island[] = [], bridges: Bridge[] = [];
  let x = 0;
  THEMES.forEach((theme, index) => {
    if (theme === 'party') x += 46;
    islands.push(buildIsland(theme, index, x, rng));
    x = islands[index].x1;
    const kind = LEG_KINDS[index];
    if (kind) x += GAP[kind] + (kind === 'spring' ? SPRING_FLIGHT : 0);
  });
  LEG_KINDS.forEach((kind, leg) => bridges.push(buildBridge(kind, leg, islands[leg], islands[leg + 1], rng)));
  const castle = islands[6], party = islands[7];
  const slide = {
    from: { x: castle.x1 - 1, y: castle.top, z: MID },
    to: { x: party.x0 + 7, y: party.top, z: MID },
  };
  return { layout: { islands, bridges, slide }, ...spreadTreats(islands, bridges, rng) };
}

let nextId = 0;
function buildIsland(theme: Theme, index: number, x0: number, rng: Rng): Island {
  const p = PLANS[theme], x1 = x0 + p.length, cx = x0 + p.length / 2, cz = MID;
  if (index === 0) nextId = 1;
  const wave = rng() * 9, power = p.boxy ? 9 : 3.4;
  const columns: { x: number; z: number; edge: number }[] = [];
  for (let x = x0; x < x1; x++) for (let z = Math.floor(cz - p.half) - 1; z <= cz + p.half + 1; z++) {
    const nx = (x + 0.5 - cx) / (p.length / 2), nz = (z + 0.5 - cz) / p.half;
    const far = Math.abs(nx) ** power + Math.abs(nz) ** power + 0.13 * Math.sin(x * 1.3 + wave) * Math.sin(z * 1.1 + wave * 2);
    const road = Math.abs(z + 0.5 - cz) < 2.6; // the road always reaches both rims
    if (far < 1 || road) columns.push({ x, z, edge: Math.max(0.02, Math.min(1, 1 - Math.max(Math.abs(nx), Math.abs(nz)) ** 1.6)) });
  }
  const heaps: Heap[] = p.heap.length ? [-1, 1].map((side) => ({
    id: nextId++, x: cx - 3.5, z: cz + side * 4.4, top: p.top, blocks: p.heap, hit: -99,
  })) : [];
  const toys: Toy[] = p.toy ? [-1, 1].map((side) => ({
    id: nextId++, kind: p.toy!, x: cx + (theme === 'castle' ? 7 : 3), z: cz + side * 4.1, top: p.top, hit: -99,
  })) : [];
  return { index, theme, x0, x1, cx, cz, top: p.top, columns, heaps, toys, props: scatter(theme, p, x0, x1, columns, [...heaps, ...toys], rng) };
}

const SOLID: Partial<Record<PropKind, number>> = { tree: 0.6, pine: 0.6, rock: 0.7, lamp: 0.3, mushroom: 0.5, fence: 0.4 };
const TALL: readonly PropKind[] = ['tree', 'pine', 'lamp', 'mushroom'];
function scatter(theme: Theme, p: Plan, x0: number, x1: number, columns: Island['columns'], taken: readonly { x: number; z: number }[], rng: Rng): Prop[] {
  const ground = new Set(columns.map((c) => `${c.x},${c.z}`));
  const props: Prop[] = [];
  const wanted = theme === 'castle' ? 14 : theme === 'party' ? 12 : 13;
  for (let i = 0; i < 400 && props.length < wanted; i++) {
    const kind = p.props[props.length % p.props.length];
    const x = x0 + 1 + rng() * (x1 - x0 - 2);
    const back = TALL.includes(kind) || rng() < 0.5;
    const z = back ? MID - 3.2 - rng() * (p.half - 3.6) : MID + 3 + rng() * (p.half - 3.6);
    if (theme === 'castle' && back) continue; // the castle stands there
    // The ways on and off an island stay free.
    if (SOLID[kind] && Math.min(x - x0, x1 - x) < (p.boxy ? 5 : 3)) continue;
    if (!ground.has(`${Math.floor(x)},${Math.floor(z)}`)) continue;
    const gap = SOLID[kind] ? 2.5 : 1.4;
    if (taken.some((t) => Math.hypot(t.x - x, t.z - z) < gap + 0.6) || props.some((t) => Math.hypot(t.x - x, t.z - z) < gap)) continue;
    props.push({ kind, x, z, r: SOLID[kind] ?? 0, size: 0.8 + rng() * 0.5 });
  }
  return props;
}

function buildBridge(kind: LegKind, leg: number, a: Island, b: Island, rng: Rng): Bridge {
  const n = GAP[kind];
  /** One route: z offset of each row, its width, and which rows are there from the start. */
  const route = (offset: (i: number) => number, width: (i: number) => number, there: (i: number) => boolean, bumps: number): Route => {
    const rows: Row[] = [];
    for (let i = 0; i < n; i++) {
      const w = width(i), z0 = Math.round(offset(i)) - 1, spring = kind === 'spring' && i >= n - SPRING_ROWS;
      const end = kind === 'spring' ? a.top + 2 : b.top;
      const top = a.top + Math.round((end - a.top) * Math.min(1, Math.max(0, (i - 1) / (n - 4))));
      const x = a.x1 + i, fixed = spring || there(i);
      rows.push({
        x, z0, width: w, top, spring, dragon: kind === 'dragon',
        bump: !fixed && kind !== 'dragon' && i > 1 && i < n - 2 && rng() < bumps,
        cells: Array.from({ length: w }, (_, c) => ({ x, z: z0 + c, top, block: fixed ? 'green' as Block : null, at: fixed ? 0 : -1, coming: false })),
      });
    }
    return { rows, done: false };
  };
  const never = () => false, three = () => 3;
  const side = rng() < 0.5 ? -1 : 1;
  const bend = (size: number) => (i: number) => side * size * Math.sin((Math.PI * 2 * i) / (n - 1));
  const routes = ((): Route[] => {
    switch (kind) {
      case 'plain': return [route(() => 0, three, never, 0.2)];
      case 'bend': return [route(bend(2), three, never, 0.3)];
      case 'branch': return [ // back: straight and bumpy. front: smooth and winding
        route(() => -4, three, never, 0.45),
        route((i) => 4 + 1.6 * Math.sin((Math.PI * i) / (n - 1)), three, never, 0),
      ];
      case 'ice': return [route(bend(1.3), (i) => (i >= 6 && i <= 8 ? 2 : 3), never, 0.15)];
      case 'dragon': return [route(bend(2.4), three, (i) => !((i >= 3 && i <= 5) || (i >= 10 && i <= 13) || (i >= 18 && i <= 20)), 0)];
      case 'spring': return [route(() => 0, three, never, 0.3)];
    }
  })();
  return { leg, kind, routes, done: false };
}

function spreadTreats(islands: Island[], bridges: Bridge[], rng: Rng): { gems: Gem[]; stars: Star[] } {
  const gems: Gem[] = [], stars: Star[] = [];
  bridges.forEach((bridge, leg) => {
    const isle = islands[leg];
    // The same places for both, mirrored; which side is whose changes from island to island.
    const spots = [[-6.5, 2.2], [0.5, 4.6], [6.3, 2.6]];
    for (let i = 0; i < GEMS_PER_ISLAND; i++) for (const kid of [0, 1] as const) {
      const side = (kid === 0 ? -1 : 1) * ((leg + i) % 2 ? 1 : -1);
      gems.push({ id: gems.length, kid, leg, x: isle.cx + spots[i][0], y: isle.top + 0.9, z: MID + side * spots[i][1], taken: false });
    }
    const star = (x: number, y: number, z: number): void => { stars.push({ id: stars.length, leg, x, y, z, taken: false }); };
    for (let i = 0; i < 5; i++) star(isle.cx - 5 + i * 2.6, isle.top + 0.8, MID + Math.sin(i * 1.7 + leg) * 1.6);
    for (const r of bridge.routes) r.rows.forEach((row, i) => {
      if (i % 3 === 1 && !row.spring) star(row.x + 0.5, row.top + 0.8, row.z0 + row.width / 2 + (rng() < 0.5 ? -0.8 : 0.8));
    });
  });
  return { gems, stars };
}
