import { STACK_MAX, type Block, type Cell, type KidIndex, type Route, type Vec } from '../contract.ts';
import { COMBO, FLIGHT, HELP_BY_KIDS, HELPER_COSTS } from './tuning.ts';
import { bridgeNow, homeIsland, middle, openRow, putGround, type Flying, type World } from './world.ts';
import { clamp } from './util.ts';

const other = (kid: KidIndex): KidIndex => (kid === 0 ? 1 : 0);
export interface Target { cell: Cell; route: Route; away: number }

/** The hole a block thrown from here goes to: the nearest route's first open row, its nearest hole. */
export function targetFrom(w: World, x: number, z: number): Target | null {
  const { routes, done } = bridgeNow(w.state);
  if (done) return null;
  let best: Target | null = null;
  for (const route of routes) {
    const row = openRow(route);
    if (!row) continue;
    for (const cell of row.cells) {
      if (cell.at >= 0 || cell.coming) continue;
      const away = Math.hypot(cell.x + 0.5 - x, cell.z + 0.5 - z);
      if (!best || away < best.away) best = { cell, route, away };
    }
  }
  return best;
}

function launch(w: World, from: Vec, to: Vec, block: Block, by: KidIndex | 'helper', seconds: number, more: Partial<Flying>): void {
  w.flying.push({
    id: ++w.ids, block, by, gold: false, ...from, t: 0,
    from: { x: from.x, y: from.y, z: from.z }, to, seconds, cell: null, route: null, kid: null, ...more,
  });
}
export function throwBlock(w: World, from: Vec, target: Target, block: Block, by: KidIndex | 'helper', gold = false): void {
  const { cell, route } = target;
  cell.coming = true;
  launch(w, from, { x: cell.x + 0.5, y: cell.top - 0.5, z: cell.z + 0.5 }, block, by,
    gold ? FLIGHT.gold : by === 'helper' ? FLIGHT.helper : FLIGHT.cell, { cell, route, gold });
  if (!gold) w.events.push({ type: 'throw', by });
}

/** Both children place within a moment of each other: gold blocks come flying for free. */
export function maybeCombo(w: World, kid: KidIndex): void {
  const { state: s } = w, friend = w.kids[other(kid)];
  if (!s.kids[0].present || !s.kids[1].present) return;
  if (s.time - friend.placedAt > COMBO.window || s.time - w.comboAt < COMBO.gap) return;
  const [a, b] = s.kids;
  const at = { x: (a.x + b.x) / 2, y: Math.max(a.y, b.y) + 4, z: (a.z + b.z) / 2 };
  let given = 0;
  for (; given < COMBO.gold; given++) {
    const target = targetFrom(w, at.x, at.z);
    if (!target) break;
    throwBlock(w, at, target, 'gold', kid, true);
  }
  if (given) {
    w.comboAt = s.time;
    w.events.push({ type: 'combo', ...at });
  }
}

/** Room on a child's stack, counting what is already flying there. */
export const room = (w: World, kid: KidIndex): number => {
  const k = w.state.kids[kid];
  return k.present ? STACK_MAX - k.stack.length - w.flying.filter((f) => f.kid === kid).length : 0;
};
export function passBlock(w: World, from: Vec, to: KidIndex, block: Block, by: KidIndex): void {
  launch(w, from, w.state.kids[to], block, by, FLIGHT.pass, { kid: to });
}

export function stepFlights(w: World, dt: number): void {
  const { state: s, events } = w;
  for (const f of w.flying) {
    f.t = Math.min(1, f.t + dt / f.seconds);
    const lift = f.kid === null ? 0 : 1.8 + s.kids[f.kid].stack.length * 0.4; // onto the head
    f.x = f.from.x + (f.to.x - f.from.x) * f.t;
    f.z = f.from.z + (f.to.z - f.from.z) * f.t;
    f.y = f.from.y + (f.to.y + lift - f.from.y) * f.t + (f.gold ? 1 : 2.4) * 4 * f.t * (1 - f.t);
    if (f.t < 1) continue;
    if (f.kid !== null) {
      const { stack } = s.kids[f.kid];
      if (stack.length < STACK_MAX) stack.push(f.block);
      events.push({ type: 'catch', kid: f.kid, count: stack.length });
    } else if (f.cell && f.route) snap(w, f, f.cell, f.route);
  }
  w.flying = w.flying.filter((f) => f.t < 1);
  s.flights = w.flying;
}

function snap(w: World, f: Flying, cell: Cell, route: Route): void {
  const { state: s, events } = w, bridge = s.layout.bridges.find((b) => b.routes.includes(route))!;
  const row = route.rows[cell.x - route.rows[0].x];
  cell.block = f.block;
  cell.at = s.time;
  cell.coming = false;
  if (!(row.dragon && s.dragon.mode !== 'asleep')) putGround(w, cell.x, cell.z, { top: row.top, row });
  const cells = route.rows.flatMap((r) => r.cells);
  const own = cells.filter((c) => c.at !== 0).length, left = cells.filter((c) => c.at < 0).length;
  events.push({ type: 'snap', by: f.by, block: f.block, gold: f.gold, progress: 1 - left / own, x: cell.x + 0.5, y: cell.top, z: cell.z + 0.5 });
  if (row.dragon) s.dragon.tickle = 1;
  if (f.by === 'helper' && s.phase === 'travel') s.clock += HELPER_COSTS;
  if (left === 0 && !route.done) {
    route.done = bridge.done = true;
    events.push({ type: 'bridge', leg: bridge.leg, route: bridge.routes.indexOf(route) });
  }
}

/** The little bird: it fills in when a bridge falls behind its schedule, and otherwise flies along.
 *  Switched off it stays away, but with no child here nobody else can build: then it comes all the same. */
export function stepHelper(w: World, dt: number): void {
  const { state: s } = w, h = s.helper, bridge = bridgeNow(s);
  const kids = s.kids.filter((k) => k.present).length, plan = HELP_BY_KIDS[kids];
  w.helperWait -= dt;
  const wanted = w.helper || kids === 0;
  if (wanted && !h.here) Object.assign(h, { here: true, x: s.cart.x - 6, y: s.cart.y + 14, z: s.cart.z - 6 }); // flies in from above
  h.here = wanted;
  if (!wanted) { h.active = false; h.block = null; return; }
  const share = Math.max(...bridge.routes.map((r) => {
    const cells = r.rows.flatMap((x) => x.cells).filter((c) => c.at !== 0);
    return cells.filter((c) => c.at > 0 || c.coming).length / cells.length;
  }));
  const working = s.phase === 'travel' && !bridge.done && s.cart.x < s.layout.islands[s.leg + 1].x0
    && share < clamp((s.legTime - plan.wait) / plan.span, 0, 1);
  // With two ways across it goes on with the one that is further along.
  const lead = bridge.routes.reduce((a, b) => (doneCells(b) > doneCells(a) ? b : a));
  const row = working ? openRow(lead) : null;
  h.active = !!row;
  const goal = row
    ? { x: row.x - 0.6, y: row.top + 2.6, z: middle(row) }
    : { x: s.cart.x - 1.2, y: s.cart.y + 4 + Math.sin(s.time * 2) * 0.3, z: s.cart.z - 2.2 };
  const share2 = 1 - Math.exp(-(row ? 5 : 2.2) * dt), dx = goal.x - h.x;
  h.x += dx * share2;
  h.y += (goal.y - h.y) * share2;
  h.z += (goal.z - h.z) * share2;
  h.face = dx > -0.4 ? Math.PI / 2 : -Math.PI / 2;
  const blocks = homeIsland(s).heaps[0]?.blocks;
  h.block = row && blocks ? blocks[w.helperBlock % blocks.length] : null;
  if (!row || !h.block || w.helperWait > 0 || Math.hypot(goal.x - h.x, goal.z - h.z) > 2) return;
  const cell = row.cells.find((c) => c.at < 0 && !c.coming)!;
  throwBlock(w, { x: h.x, y: h.y - 0.6, z: h.z }, { cell, route: lead, away: 0 }, h.block, 'helper');
  w.helperBlock++;
  w.helperWait = 0.45;
}
const doneCells = (r: Route): number => r.rows.reduce((n, row) => n + row.cells.filter((c) => c.at >= 0).length, 0);
