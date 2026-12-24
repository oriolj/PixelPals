import { safePace } from '@shared/blocks/pace.ts';
import type { Rng } from '@shared/rng.ts';
import {
  CASTLE, PARTY, breath,
  type Block, type Cell, type GameEvent, type GameState, type Inputs, type KidIndex, type Present, type Route, type Row, type SeatInput, type Vec,
} from '../contract.ts';
import { clamp } from './util.ts';

export interface Ground { top: number; row: Row | null }
/** A block on its way to a hole or to a child's stack. The state shows the first fields. */
export interface Flying {
  id: number; block: Block; x: number; y: number; z: number; t: number; by: KidIndex | 'helper'; gold: boolean;
  from: Vec; to: Vec; seconds: number; cell: Cell | null; route: Route | null; kid: KidIndex | null;
}
/** A path through the air: on a cloud, or thrown by the big spring. */
export interface Arc { from: Vec; to: Vec; seconds: number; height: number; wait: number }
export interface KidMemory { edge: number; auto: number; sinceA: number; hold: number; arc: Arc | null; safe: Vec; mined: number; placedAt: number }
export interface World {
  state: GameState; present: Present; helper: boolean; rng: Rng; events: GameEvent[];
  ground: Map<number, Ground>;
  flying: Flying[]; ids: number;
  kids: [KidMemory, KidMemory];
  cart: { idle: number; stuck: number; best: number; falls: number; lost: boolean; arc: Arc | null; row: number; shake: number; bump: number };
  comboAt: number; helperWait: number; helperBlock: number; gustWait: number;
  trail: Vec[]; fireworkWait: number; rockets: number; stripes: number[]; sheepCall: boolean; atCastle: boolean;
}

const key = (x: number, z: number): number => (Math.floor(x) + 50) * 128 + Math.floor(z) + 64;
export function putGround(w: World, x: number, z: number, g: Ground | null): void {
  if (g) w.ground.set(key(x, z), g); else w.ground.delete(key(x, z));
}
/** What is under a point, or null over open sky. */
export const groundAt = (w: World, x: number, z: number): Ground | null => w.ground.get(key(x, z)) ?? null;
export const heightOf = (w: World, g: Ground, x: number): number =>
  g.top + (g.row?.dragon ? breath(w.state.time, x) : 0);

export function fillGround(w: World): void {
  const { islands, bridges } = w.state.layout;
  for (const isle of islands) for (const c of isle.columns) putGround(w, c.x, c.z, { top: isle.top, row: null });
  for (const b of bridges) for (const r of b.routes) for (const row of r.rows) for (const c of row.cells) {
    if (c.at >= 0) putGround(w, c.x, c.z, { top: row.top, row });
  }
}

export const middle = (row: Row): number => row.z0 + row.width / 2;
export const rowFull = (row: Row): boolean => row.cells.every((c) => c.at >= 0);
export const bridgeNow = (s: GameState) => s.layout.bridges[s.leg];
/** x of the first thing missing on a route (its far end when finished). */
export function frontier(route: Route): number {
  const row = route.rows.find((r) => !rowFull(r));
  return row ? row.x : route.rows[route.rows.length - 1].x + 1;
}
/** The first hole of a route that no block is flying to. */
export function openRow(route: Route): Row | null {
  return route.rows.find((r) => r.cells.some((c) => c.at < 0 && !c.coming)) ?? null;
}
export const holesLeft = (route: Route): number =>
  route.rows.reduce((n, r) => n + r.cells.filter((c) => c.at < 0 && !c.coming).length, 0);

/** The route to take over bridge `leg` from a point: the one underfoot, else a finished one, else the furthest along. */
export function routeFor(s: GameState, leg: number, x: number, z: number): Route {
  const { routes } = s.layout.bridges[leg];
  if (routes.length === 1) return routes[0];
  const first = routes[0].rows[0].x;
  if (x >= first) return nearestRoute(routes, x, z);
  const done = routes.filter((r) => r.done);
  if (done.length) return nearestRoute(done, first, z);
  return routes.reduce((a, b) => (frontier(b) > frontier(a) ? b : a));
}
export function nearestRoute(routes: readonly Route[], x: number, z: number): Route {
  const away = (r: Route): number => Math.abs(middle(r.rows[clamp(Math.floor(x) - r.rows[0].x, 0, r.rows.length - 1)]) - z);
  return routes.reduce((a, b) => (away(b) < away(a) ? b : a));
}

/** Where to walk next to get from a point to a target, along the islands and bridges. */
export function wayTo(s: GameState, x: number, z: number, tx: number, tz: number, want?: Route): { x: number; z: number } {
  const { islands, bridges } = s.layout;
  let dir = tx > x ? 1 : -1;
  const isle = islands.findIndex((i) => x < i.x1 && x >= i.x0);
  if (isle >= 0) {
    const here = islands[isle];
    if (tx >= here.x0 && tx <= here.x1) return { x: tx, z: tz };
    const bridge = bridges[dir > 0 ? isle : isle - 1];
    if (!bridge) return { x: tx, z: tz };
    // Round the heaps: along the middle of the road until they are behind.
    if (dir > 0 && here.heaps.some((h) => x < h.x + 2.2)) return { x: x + 1.5, z: Math.abs(z - here.cz) > 1.8 ? here.cz : z };
    const edge = dir > 0 ? here.x1 : here.x0;
    const route = want && bridge.routes.includes(want) ? want : routeFor(s, bridge.leg, dir > 0 ? x : edge - 1, z);
    const mouth = middle(route.rows[dir > 0 ? 0 : route.rows.length - 1]);
    return Math.abs(z - mouth) < 0.8 ? { x: edge + dir * 1.2, z: mouth } : { x: edge - dir * 1.2, z: mouth };
  }
  const leg = bridges.findIndex((b) => x >= islands[b.leg].x1 && x < islands[b.leg + 1].x0);
  if (leg < 0) return { x: tx, z: tz };
  const route = nearestRoute(bridges[leg].routes, x, z), { rows } = route;
  // On a dead end while the other way is finished: turn back.
  const back = bridges[leg].done && !route.done && tx >= islands[leg + 1].x0;
  if (back) dir = -1;
  const ahead = Math.abs(tx - x) < 1.4 && !back ? tx : x + dir * 1.4;
  return { x: ahead, z: middle(rows[clamp(Math.floor(ahead) - rows[0].x, 0, rows.length - 1)]) };
}

export const NEUTRAL: SeatInput = { x: 0, y: 0, a: false, aPressed: false, startPressed: false };
/** A seat's input made safe: no NaN, no longer than 1. */
export function read(inputs: Inputs, seat: number): SeatInput {
  const i = inputs?.[seat];
  if (!i) return NEUTRAL;
  const x = Number.isFinite(i.x) ? i.x : 0, y = Number.isFinite(i.y) ? i.y : 0, n = Math.max(1, Math.hypot(x, y));
  return { x: x / n, y: y / n, a: !!i.a, aPressed: !!i.aPressed, startPressed: !!i.startPressed, pace: safePace(i.pace) };
}
/** The island everybody is on or leaving from. */
export const homeIsland = (s: GameState) =>
  s.layout.islands[s.phase === 'party' ? PARTY : s.phase === 'travel' && s.cart.x < s.layout.islands[CASTLE].x0 ? s.leg : CASTLE];

/** Moves a point along an arc; true when it has arrived. */
export function follow(arc: Arc, time: number, body: Vec): boolean {
  const t = clamp((time - arc.wait) / arc.seconds, 0, 1);
  body.x = arc.from.x + (arc.to.x - arc.from.x) * t;
  body.z = arc.from.z + (arc.to.z - arc.from.z) * t;
  body.y = arc.from.y + (arc.to.y - arc.from.y) * t + arc.height * 4 * t * (1 - t);
  return t >= 1;
}
