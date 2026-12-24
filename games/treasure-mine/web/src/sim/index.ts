/** Treasure Mine as a pure, seeded, 60 Hz simulation. The parts are in the modules beside this one. */
import {
  BEDROCK, COLS, DEPTH_ROWS, DEPTHS, DESCEND_SECONDS, GATE_COLS, KIDS, LAMPS, OPEN, PIECES, STRIDE, TICK,
  type GameEvent, type GameState, type Inputs, type Kid, type Phase, type Present, type Seat, type Sim,
} from '../contract.ts';
import { stepBarrels, stepSoot, stepSweep } from './blast.ts';
import { botInput } from './bot.ts';
import { createCartMemory, layRail, stepCart } from './cart.ts';
import { countLamps, createAnimals, createDigMemory, stepAnimals, stepGems, stepKid, stepLight, stepMole, strike } from './dig.ts';
import { createMountain, ENTRY } from './mountain.ts';
import { createRide, createRideMemory, stepRide, sweep } from './ride.ts';
import { createRoom, createRoomMemory, stepParty, stepRoom } from './room.ts';
import { T } from './tuning.ts';
import { at, barrelAt, cellOf, clamp, clean, flood, free, NEUTRAL, pathTo } from './util.ts';

const newKid = (k: 0 | 1): Kid => ({
  x: ENTRY.kids[k] + 0.5, y: 1, vx: 0, vy: 0, facing: k ? -1 : 1, dir: { x: k ? -1 : 1, y: 0 },
  onGround: true, swimming: false, balloon: 0, swing: 0, whack: 0, carried: 0, tumble: 0, soot: 0,
});

export const createSim = (seed: number, present: Present, helper = true): Sim => startAt(seed, present, 'dig', 0, helper);

/** Begin in the middle, as if everything before had been played: for demos and captures. */
export function startAt(seed: number, present: Present, phase: Phase, depth: number, helper = true): Sim {
  const { grid, caves, finds, barrels } = createMountain(seed);
  const s: GameState = {
    seed, time: 0, present: [...present] as Present, helper, phase, phaseTime: 0, depth,
    grid, damage: new Uint8Array(grid.length), rails: new Uint8Array(grid.length), caves, finds, barrels, gems: [], animals: createAnimals(finds),
    bones: Array.from({ length: DEPTHS }, () => Array<boolean>(PIECES).fill(false)), slow: 0, between: 0, kids: [newKid(0), newKid(1)],
    cart: { x: ENTRY.cart + 0.5, y: 1, dir: { x: 0, y: 0 }, facing: 1, speed: 0, combo: 0, work: 0, wheel: 0, tumble: 0, soot: 0 },
    mole: { active: false, x: 0, y: 0, t: 0 }, banked: [0, 0], lamps: 0, gateOpen: 0,
    ride: createRide(seed), room: createRoom(), stars: 0, done: false,
  };
  const dig = createDigMemory();
  let cart = createCartMemory(ENTRY.cart, 0);
  const ride = createRideMemory(), room = createRoomMemory();
  /** During 'descend': where each body goes. */
  let lift: { body: { x: number; y: number }; path: { x: number; y: number }[]; broke: number }[] = [];
  let gateAt = -1, held = 0;

  function arrive(d: number): void {
    const top = d * STRIDE;
    s.depth = d;
    s.lamps = 0; s.gateOpen = 0; gateAt = -1;
    s.mole.active = false;
    dig.sinceFind = dig.sinceWork = dig.sinceMole = 0;
    dig.moleTarget = null;
    cart = createCartMemory(ENTRY.cart, top);
    for (let c = ENTRY.from; c < ENTRY.to; c++) layRail(s, c, top, { x: 1, y: 0 });
    Object.assign(s.cart, { x: ENTRY.cart + 0.5, y: top + 1, dir: { x: 0, y: 0 }, speed: 0, combo: 0 });
    for (const k of KIDS) Object.assign(s.kids[k], { x: ENTRY.kids[k] + 0.5, y: top + 1, vx: 0, vy: 0, balloon: 0, onGround: true, swimming: false });
    if (d > 0) for (const c of GATE_COLS) s.grid[at(c, top - 1)] = BEDROCK; // the hatch closes behind them
  }

  function goPhase(next: Phase, emit: (e: GameEvent) => void): void {
    s.phase = next;
    s.phaseTime = 0;
    if (next === 'descend') planLift();
    if (next === 'ride') for (const g of s.gems) if (g.state !== 'banked') { g.state = 'banked'; s.banked[g.kid]++; } // the last few drop in
    emit({ type: 'phase', phase: next, depth: s.depth });
  }

  /** Everybody bursts through the rock to the gate and drops through it. */
  function planLift(): void {
    const floor = s.depth * STRIDE + DEPTH_ROWS;
    const last = s.depth === DEPTHS - 1;
    for (const c of GATE_COLS) s.grid[at(c, floor)] = OPEN;
    const bottom = last ? floor : floor + 1;
    const goals = [ENTRY.cart, ...ENTRY.kids];
    lift = [s.cart, ...s.kids].map((body, i) => {
      const col = last ? GATE_COLS[i % 2] : goals[i];
      const inside = (n: number): boolean => Math.floor(n / COLS) <= bottom && n >= s.depth * STRIDE * COLS;
      const { prev } = flood(cellOf(body), (cell, n) => (cell === BEDROCK || !inside(n) ? Infinity : free(cell) ? 1 : barrelAt(s, n % COLS, Math.floor(n / COLS)) ? 6 : 2), s.grid);
      const path = pathTo(prev, at(col, bottom)).map((n) => ({ x: (n % COLS) + 0.5, y: Math.floor(n / COLS) + 1 }));
      if (last) path.push({ x: path.at(-1)?.x ?? body.x, y: floor + 4 });
      return { body, path: [{ x: body.x, y: body.y }, ...path], broke: 0 };
    });
  }
  function stepLift(emit: (e: GameEvent) => void): void {
    const t = clamp((s.phaseTime - 0.3) / (DESCEND_SECONDS - 0.9), 0, 1);
    const ease = t * t * (3 - 2 * t);
    lift.forEach(({ body, path }, seat) => {
      const at0 = ease * (path.length - 1), i = Math.min(path.length - 2, Math.floor(at0)), f = at0 - i;
      if (path.length > 1) {
        const [a, b] = [path[i], path[i + 1]];
        for (let n = lift[seat].broke; n <= i + 1; n++) {
          const p = path[n];
          strike(s, dig, Math.floor(p.x), Math.round(p.y) - 1, 99, seat as Seat, emit);
        }
        lift[seat].broke = i + 1;
        body.x = a.x + (b.x - a.x) * f;
        body.y = a.y + (b.y - a.y) * f;
      }
      if (seat) {
        const kid = s.kids[seat - 1], mem = dig.kids[seat - 1];
        kid.balloon = t > 0 && t < 1 ? 1 : 0;
        kid.vx = kid.vy = 0;
        mem.trail.push({ x: kid.x, y: kid.y });
        if (mem.trail.length > 90) mem.trail.shift();
      }
    });
    s.cart.dir = { x: 0, y: 0 };
    s.cart.wheel += t > 0 && t < 1 ? 3 * TICK : 0;
    for (const a of s.animals) if (a.awake && s.phaseTime > 0.5) dig.joined.add(a.id);
  }

  function stepDig(input: ReturnType<typeof clean>[], emit: (e: GameEvent) => void): void {
    stepCart(s, cart, dig, input[0], emit);
    for (const k of KIDS) stepKid(s, dig, k, input[k + 1], emit);
    stepBarrels(s, dig, emit);
    stepGems(s, dig, emit);
    stepAnimals(s, dig);
    stepLight(s, dig, emit);
    if (gateAt < 0) stepMole(s, dig, emit);
    for (const lamps = countLamps(s); s.lamps < lamps;) emit({ type: 'lamp', count: ++s.lamps });
    if (s.lamps >= LAMPS && gateAt < 0) { gateAt = s.phaseTime; emit({ type: 'gate' }); }
    if (gateAt < 0) return;
    s.gateOpen = clamp((s.phaseTime - gateAt) / T.gateOpens, 0, 1);
    const empty = stepSweep(s, dig, emit);
    if (empty && s.phaseTime - gateAt > T.gateOpens + T.admire) goPhase('descend', emit);
  }

  function step(inputs: Inputs): GameEvent[] {
    const events: GameEvent[] = [];
    const emit = (e: GameEvent): void => { events.push(e); };
    if (s.done) return events;
    if (s.slow > 0) { // after a blast only every third tick counts, but a press never waits
      s.slow = Math.max(0, s.slow - TICK);
      held = (held + 1) % 3;
      s.between = held / 3;
      if (held && s.slow > 0 && !inputs.some((i) => i?.aPressed || i?.startPressed)) return events;
    }
    held = s.between = 0;
    // An empty seat is played by a helper; a pad that just died only stands still.
    const input = inputs.map((i, seat) => clean(i ?? (s.present[seat] ? NEUTRAL : botInput(s, seat as Seat))));
    s.time += TICK;
    s.phaseTime += TICK;
    stepSoot(s);
    switch (s.phase) {
      case 'dig': stepDig(input, emit); break;
      case 'descend':
        stepLift(emit);
        stepGems(s, dig, emit, true);
        stepAnimals(s, dig);
        if (s.phaseTime >= DESCEND_SECONDS) {
          if (s.depth < DEPTHS - 1) { arrive(s.depth + 1); goPhase('dig', emit); }
          else goPhase('ride', emit);
        }
        break;
      case 'ride':
        if (stepRide(s, ride, input, emit)) { sweep(s, emit); goPhase('room', emit); }
        break;
      case 'room': if (stepRoom(s, room, input, emit)) goPhase('party', emit); break;
      case 'party': stepParty(s, input, emit); break;
    }
    return events;
  }

  // Pretend the depths before this one were played.
  const played = phase === 'dig' ? depth : phase === 'descend' ? depth + 1 : DEPTHS;
  arrive(Math.min(depth, DEPTHS - 1));
  if (phase === 'descend') planLift();
  for (const f of finds) {
    if (f.depth >= played) continue;
    f.out = f.lit = true;
    grid[at(f.c, f.r)] = OPEN;
    if (f.kind === 'bone') s.bones[f.depth][f.piece] = true;
    if (f.kind === 'vein') s.banked = [s.banked[0] + 1, s.banked[1] + 1];
  }
  for (const b of barrels) if (b.depth < played) { b.state = 'gone'; grid[at(b.c, b.r)] = OPEN; }
  for (const c of caves) if (c.depth < played) { c.found = true; c.foundAt = 0; }
  for (const a of s.animals) {
    if (a.depth >= played) continue;
    Object.assign(a, { awake: true, wokeAt: 0, x: s.kids[a.kid].x, y: s.kids[a.kid].y });
    dig.joined.add(a.id);
  }
  if (phase === 'room' || phase === 'party') {
    for (const g of s.ride.gems) { g.state = 'netted'; s.banked[g.kid]++; }
    s.ride.s = s.ride.length;
  }
  if (phase === 'party') for (const list of s.room.cells) for (const c of list) c.at = 0;
  return { state: s, step };
}
