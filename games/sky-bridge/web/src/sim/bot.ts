import type { BotInputs, GameState, KidIndex, SeatInput } from '../contract.ts';
import { CASTLE, KIDS } from '../contract.ts';
import { frontier, middle, NEUTRAL, routeFor, wayTo } from './world.ts';
import { clamp } from './util.ts';

/** Plays any seat from the visible state only, at a person's pace. */
export const botInputs: BotInputs = (state, present) =>
  [present[0] ? driver(state) : null, ...KIDS.map((i) => (present[i + 1] ? child(state, i) : null))] as ReturnType<BotInputs>;

/** True for one tick every `gap` seconds, at a moment of its own per seat. */
const beat = (s: GameState, gap: number, shift: number): boolean => {
  const n = Math.round(gap * 60);
  return (Math.round(s.time * 60) + Math.round(shift * 60)) % n === 0;
};
const press = (x: number, y: number, a: boolean): SeatInput => ({ x, y, a, aPressed: a, startPressed: false });

function driver(s: GameState): SeatInput {
  const c = s.cart, isle = s.layout.islands[s.leg], bridge = s.layout.bridges[s.leg];
  if (s.phase === 'treasure') return press(Math.sin(s.time * 2), 0, beat(s, 1.1, 0));
  if (s.phase === 'slide') return press(0, Math.sin(s.time * 1.3), beat(s, 2.5, 0));
  if (s.phase === 'party') return press(Math.sin(s.time), 0, beat(s, 1.5, 0));
  if (c.mode !== 'walk') return NEUTRAL;
  const up = c.x > s.layout.islands[CASTLE].x0;
  const goalX = up ? s.layout.islands[CASTLE].x0 + 11 : bridge.done ? s.layout.islands[s.leg + 1].x0 + 5
    : Math.max(isle.x1 - 3, frontier(routeFor(s, s.leg, c.x, c.z)) - 4);
  const way = wayTo(s, c.x, c.z, goalX, 0.5);
  const cruise = s.leg === 3 ? 2.6 : 3.1;
  const back = way.x < c.x && goalX > c.x; // a dead end: the other way is finished
  const want = (back ? -2 : clamp((goalX - c.x) * 1.1, -2, cruise)) * (Math.abs(way.z - c.z) > 0.9 ? 0.4 : 1);
  const vz = clamp((way.z - c.z) * 2.6, -3, 3);
  const against = s.gust.phase === 'blow' ? -s.gust.dir * s.gust.strength * 0.4 : 0;
  const x = clamp((want - c.vx) * 0.8 + want * 0.17, -1, 1), y = clamp((vz - c.vz) * 0.8 + vz * 0.17 + against, -1, 1);
  const hold = Math.abs(goalX - c.x) < 0.5 && Math.abs(c.vx) > 0.4;
  return { x: hold ? 0 : x, y, a: hold, aPressed: false, startPressed: false };
}

function child(s: GameState, i: KidIndex): SeatInput {
  const k = s.kids[i], shift = i * 0.17;
  if (s.phase === 'treasure') return press(Math.sin(s.time + i * 2) * 0.6, 0, beat(s, 0.6, shift));
  if (s.phase === 'slide') return press(0, Math.sin(s.time * 1.7 + i * 2.4), beat(s, 1.7, shift));
  if (s.phase === 'party') return press(Math.sin(s.time * 0.9 + i * 3), Math.cos(s.time * 0.7 + i) * 0.7, beat(s, 1.1, shift));
  if (k.mode !== 'walk' || !k.hint) return NEUTRAL;
  const to = (x: number, z: number, a = false): SeatInput => {
    const bridge = s.layout.bridges[s.leg];
    const lane = bridge.routes.length > 1 && !bridge.done ? bridge.routes[0] : undefined;
    const way = wayTo(s, k.x, k.z, x, z, lane), dx = way.x - k.x, dz = way.z - k.z, d = Math.hypot(dx, dz);
    return d < 0.3 ? press(0, 0, a) : press(dx / d, dz / d, a);
  };
  const { hint } = k;
  const isle = s.layout.islands[s.leg];
  const gem = s.gems.find((g) => g.kid === i && !g.taken && g.leg === s.leg);
  if (gem && k.x < isle.x1 && s.layout.bridges[s.leg].done && s.cart.x < isle.x1 + 4) return to(gem.x, gem.z);
  if (hint.near) {
    const now = beat(s, hint.act === 'mine' ? 0.45 : 0.5, shift);
    // Walks on while throwing, as children do.
    const more = hint.act === 'place' && Math.hypot(hint.x - k.x, hint.z - k.z) > 4;
    return more ? to(hint.x - 2.5, hint.z, now) : press(0, 0, now);
  }
  if (k.stack.length) {
    const bridge = s.layout.bridges[s.leg];
    if (bridge.done) return to(hint.x, hint.z);
    // Where the road forks they build the first way together.
    const route = bridge.routes[0], at = frontier(route) - 1.5;
    return to(at, middle(route.rows[clamp(Math.floor(at) - route.rows[0].x, 0, route.rows.length - 1)]));
  }
  const side = hint.z > 0.5 ? -1.8 : 1.8, heap = isle.heaps.some((h) => h.x === hint.x);
  return heap ? to(hint.x + 0.6, hint.z + side) : to(hint.x, hint.z + (i ? 1.2 : -1.2));
}
