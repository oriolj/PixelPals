/** Plays any seat reasonably: for demos, captures and tests, and as the helper on an empty seat. Pure: state in, input out. */
import { BEDROCK, COLS, DIRT, GATE_COLS, STRIDE, WATER, type Find, type GameState, type Inputs, type KidIndex, type Present, type Seat, type SeatInput } from '../contract.ts';
import { T } from './tuning.ts';
import { at, cellAt, cellOf, clamp, DIRS, flood, free, pathTo } from './util.ts';
import { segmentAt } from './ride.ts';

const press = (over: Partial<SeatInput> = {}): SeatInput => ({ x: 0, y: 0, a: false, aPressed: false, startPressed: false, ...over });
/** True for one tick every `seconds`, at another moment for every seat. */
const every = (s: GameState, seconds: number, seat: number): boolean => {
  const n = Math.round(seconds * 60);
  return (Math.round(s.time * 60) + seat * 17) % n === 0;
};
const hit = { a: true, aPressed: true };

export function botInput(s: GameState, seat: Seat): SeatInput {
  switch (s.phase) {
    case 'dig': return seat === 0 ? drive(s) : digger(s, (seat - 1) as KidIndex);
    case 'ride': return seat === 0 ? steer(s) : grabber(s, (seat - 1) as KidIndex);
    case 'room': return every(s, 0.45, seat) ? press(hit) : press();
    case 'party': return every(s, 1.1, seat) && (seat > 0 || s.phaseTime > 16) ? press(hit) : press();
    default: return press();
  }
}
export const botInputs = (s: GameState, present: Present): Inputs =>
  present.map((p, seat) => (p ? botInput(s, seat as Seat) : null)) as Inputs;

function digger(s: GameState, k: KidIndex): SeatInput {
  const kid = s.kids[k], here = cellOf(kid);
  // It looks around now and then, like a person.
  if ((s.time * 0.37 + ((k + s.seed) % 2) * 0.5 + (s.seed % 7)) % 3 < 1) return press();
  const inDepth = (i: number): boolean => i >= s.depth * STRIDE * COLS && i < (s.depth * STRIDE + STRIDE - 1) * COLS;
  const { dist, prev } = flood(here, (cell, i) => (cell === BEDROCK || !inDepth(i) ? Infinity : free(cell) ? 1 : cell === DIRT ? 3 : 4), s.grid);
  let goal = -1;
  const mine = (id: number): number => (id % 2 === k ? 0 : 12);
  const waiting = s.finds.some((f) => f.depth === s.depth && !f.out && f.kind !== 'bone');
  if (kid.carried >= 3 || (kid.carried > 0 && !waiting)) goal = cellOf(s.cart);
  else {
    // Its own animal, the veins of its number, then whatever is left.
    const cost = (f: Find): number => dist[at(f.c, f.r)] + (f.kind === 'animal' ? mine(f.kid) : mine(f.id)) + (f.kind === 'bone' ? 6 : 0) + (f.lit ? 0 : 4);
    const best = s.finds.filter((f) => f.depth === s.depth && !f.out).sort((a, b) => cost(a) - cost(b))[0];
    // A barrel on the way is hard to resist.
    const fizz = s.barrels.filter((b) => b.depth === s.depth && b.state === 'asleep').map((b) => ({ i: at(b.c, b.r), cost: dist[at(b.c, b.r)] + mine(b.id) + 1 })).sort((a, b) => a.cost - b.cost)[0];
    if (best) goal = at(best.c, best.r);
    if (best && fizz && fizz.cost < cost(best)) goal = fizz.i;
  }
  if (goal < 0 || goal === here) return press(every(s, 1.6, k) ? hit : {});
  const step = pathTo(prev, goal)[0];
  if (step === undefined) return press();
  const x = (step % COLS) - (here % COLS), y = Math.floor(step / COLS) - Math.floor(here / COLS);
  const whack = !free(s.grid[step]) && every(s, 3.1, k);
  return press({ x, y, ...(whack ? hit : {}) });
}

function drive(s: GameState): SeatInput {
  const cart = s.cart;
  const c = Math.floor(cart.x - cart.dir.x * 1e-3), here = cellOf(cart);
  const { dist, prev } = flood(here, (cell, i) => (free(cell) && Math.floor(i / COLS / STRIDE) === s.depth ? 1 : Infinity), s.grid);
  // To the child with the most on their head, else to where the lamp can find something new.
  const [a, b] = s.kids;
  const kid = a.carried === b.carried ? s.kids[Math.floor(s.time / 4) % 2] : a.carried > b.carried ? a : b; // no favourite
  const hidden = s.finds.filter((f) => f.depth === s.depth && !f.out && (!f.lit || f.kind !== 'bone'));
  const wish = kid.carried ? kid : hidden.length ? { x: hidden[0].c + 0.5, y: hidden[0].r + 1 } : { x: GATE_COLS[1], y: (s.depth + 1) * STRIDE - 1 };
  let goal = here, near = Infinity;
  for (let i = 0; i < dist.length; i++) {
    if (dist[i] === Infinity) continue;
    const d = Math.hypot((i % COLS) + 0.5 - wish.x, Math.floor(i / COLS) + 1 - wish.y) + dist[i] * 0.01;
    if (d < near) { near = d; goal = i; }
  }
  const step = pathTo(prev, goal)[0];
  if (step === undefined) {
    // As close as the tunnels go: drill towards it.
    const dx = wish.x - cart.x, dy = wish.y - cart.y;
    const want = DIRS.map((d) => ({ d, score: d.x * dx + d.y * dy }))
      .filter(({ d, score }) => score > 0.6 && ![BEDROCK, WATER].includes(cellAt(s, c + d.x, Math.round(cart.y) - 1 + d.y)))
      .sort((p, q) => q.score - p.score)[0];
    return want && !kid.carried ? press({ x: want.d.x, y: want.d.y, ...(every(s, 0.5, 0) ? hit : {}) }) : press();
  }
  const x = (step % COLS) - (here % COLS), y = Math.floor(step / COLS) - Math.floor(here / COLS);
  // Only when there is a rail to lay, so it does not ring the bell all the time.
  const bare = s.rails[step] === 0;
  return press({ x, y, ...(bare && every(s, 0.2, 0) ? hit : {}) });
}

function steer(s: GameState): SeatInput {
  const r = s.ride, seg = segmentAt(r, r.s + 2);
  const next = r.things.find((t) => t.hit < 0 && t.s > r.s && t.s < r.s + 14);
  const to = next ? (next.type === 'star' ? next.x : -next.x * 0.7) : (s.seed & 1 ? 0.2 : -0.2);
  const against = (seg.curve * r.speed * T.ride.force * 1.6) / T.ride.steer;
  return press({ x: clamp(against + (to - r.x) * 1.8 - r.vx * 0.5, -1, 1) });
}
function grabber(s: GameState, kid: KidIndex): SeatInput {
  const gem = s.ride.gems.find((g) => g.kid === kid && g.state === 'ahead');
  // One in seven slips through to the net.
  const now = gem && gem.id % 7 !== kid && Math.abs(gem.s - s.ride.s) < 0.6;
  return now && s.ride.reach[kid] < 0.4 ? press(hit) : press();
}
