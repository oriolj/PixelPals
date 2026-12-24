/**
 * The end: the visitors climb on the creature, and everybody drives it into the castle together.
 * Walls push the creature out softly and every hit takes some of them away, so it stays in sight and cannot get stuck.
 * Whoever does nothing is driven by the creature itself, slowly.
 */
import { ARENA, CREATURE_AT, SMASH_SPEED, type Creature, type Inputs, type Rider, type Seat, type SeatInput, type Smash } from '../contract.ts';
import * as T from './tuning.ts';
import { clamp, dist, fade, turn } from './util.ts';
import { act, emit, NEUTRAL, type World } from './world.ts';

const SEATS: Seat[] = [0, 1, 2];
const { sin, cos, hypot, atan2 } = Math;
const DECK = 4;                   // top of the creature's back
/** Local places of the six visitors: on the back, on the rail, and holding on at both sides. */
const PLACES = [[-1.6, 0.9], [-2.9, -1.4], [-2.9, 1.4], [-3.5, 0], [1.1, 2.75], [1.1, -2.75]] as const;

export const newSmash = (): Smash => ({ total: 1, left: 1, time: 0, power: 0, slow: 0, butt: 0, swipe: 0, stomp: 0, flown: [0, 0, 0], stars: 0, riders: [] });

interface Spot { x: number; y: number; z: number }
/** Where a visitor's feet go, local to the creature: on top of whatever part is there. */
function riderSeat(c: Creature, i: number): Spot {
  const [x, z] = PLACES[i];
  if (Math.abs(z) > 2) return { x, y: 2.1, z };
  const top = c.plan.reduce((y, p) => (p.x === Math.floor(x) && p.z === Math.floor(z) ? Math.max(y, p.y + 1) : y), DECK);
  return { x, y: top, z };
}
const toWorld = (c: Creature, p: Spot): Spot =>
  ({ x: c.x + p.x * cos(c.heading) + p.z * sin(c.heading), y: p.y, z: c.z - p.x * sin(c.heading) + p.z * cos(c.heading) });

export function startSmash(w: World): void {
  const { s } = w, total = s.house.built.filter(Boolean).length;
  Object.assign(s.creature, { alive: true, ...CREATURE_AT, heading: 0, speed: 0, bounce: 0 });
  s.smash = { ...newSmash(), total, left: total };
  s.smash.riders = PLACES.map((_, i): Rider => {
    const side = i % 2 ? 1 : -1;
    return { look: i, seat: riderSeat(s.creature, i), mode: 'wait', t: -0.25 * i, x: side * (1.6 + 1.9 * (i >> 1)), y: 0, z: 7 - 0.5 * (i >> 1), facing: Math.PI, spin: 0 };
  });
  Object.assign(w.smash, { kx: 0, kz: 0, hitIn: 0, coolIn: [0, 0, 0], helpIn: [1, 1.8], slowIn: 0, offIn: 0, crumbleIn: 0, over: 0, stars: 0 });
  seatPlayers(w);
}

function seatPlayers(w: World): void {
  const { s } = w, c = s.creature;
  for (const seat of SEATS) {
    const p = seat ? s.kids[seat - 1] : s.grownup;
    Object.assign(p, toWorld(c, c.seats[seat]), { facing: c.heading + Math.PI / 2, speed: 0 });
  }
}

// ---- the castle ----------------------------------------------------------------
const middle = (w: World, i: number): Spot => { const c = w.s.house.plan[i]; return { x: c.x + 0.5, y: c.y + 0.5, z: c.z + 0.5 }; };
function* standing(w: World): Generator<number> {
  const { built } = w.s.house;
  for (let i = 0; i < built.length; i++) if (built[i]) yield i;
}
/** The nearest cell, from the front, that the creature can reach, or any cell when only high ones are left. */
function goal(w: World): Spot | null {
  const c = w.s.creature;
  let best: Spot | null = null, d = Infinity;
  for (const i of standing(w)) {
    const p = middle(w, i), e = dist(p, c) - p.z * 0.8 + (p.y > 5 ? 50 : 0); // the front first
    if (e < d) { d = e; best = p; }
  }
  return best;
}

/** What no longer touches the ground through its neighbours, corners included. */
export function hanging(plan: readonly Spot[], built: readonly boolean[]): number[] {
  const key = (x: number, y: number, z: number): number => (x + 32) + (z + 32) * 64 + (y + 1) * 4096;
  const loose = new Map<number, number>(), open: number[] = [];
  plan.forEach((c, i) => { if (built[i]) { if (c.y === 0) open.push(i); else loose.set(key(c.x, c.y, c.z), i); } });
  while (open.length && loose.size) {
    const { x, y, z } = plan[open.pop()!];
    for (let dx = -1; dx <= 1; dx++) for (let dy = -1; dy <= 1; dy++) for (let dz = -1; dz <= 1; dz++) {
      const k = key(x + dx, y + dy, z + dz), n = loose.get(k);
      if (n !== undefined) { loose.delete(k); open.push(n); }
    }
  }
  return [...loose.values()];
}

/** Sends the `n` cells nearest to a point flying, and whatever hung on them. */
function knock(w: World, by: Seat | 'body' | 'crumble', at: Spot, n: number, dx: number, dz: number, power: number): void {
  const { s } = w, m = s.smash, m2 = w.smash, { plan, built } = s.house;
  const near = [...standing(w)].map((i) => { const p = middle(w, i); return { i, d: hypot(p.x - at.x, (p.y - at.y) * 0.8, p.z - at.z) }; })
    .sort((a, b) => a.d - b.d || a.i - b.i).slice(0, Math.round(n)).map(({ i }) => i);
  if (!near.length) return;
  for (const i of near) built[i] = false;
  let falls = hanging(plan, built);
  // The last few come down with the rest: nobody has to hunt for one block.
  if (m.left - near.length - falls.length <= m.total * 0.04) falls = [...standing(w)];
  for (const i of falls) built[i] = false;
  const count = near.length + falls.length;
  m.left -= count;
  if (typeof by === 'number') m.flown[by] += count;
  const last = m.left <= 0, big = last || (m2.slowIn <= 0 && count >= T.SLOW_CELLS && power > 0.4);
  if (big) { m.slow = last ? T.SLOW_TIME * 2 : T.SLOW_TIME; m2.slowIn = T.SLOW_GAP; }
  emit(w, { type: 'smash', by, cells: near, falls, ...at, dx, dz, power, big });
  // A good jolt throws a visitor off. It thinks that is the best part.
  const on = m.riders.filter((r) => r.mode === 'on');
  if (power <= 0.4 || m2.offIn > 0 || on.length < 4) return;
  const r = on[Math.floor(w.rng() * on.length)], i = m.riders.indexOf(r);
  Object.assign(r, toWorld(s.creature, r.seat), { mode: 'fly', t: 0, facing: s.creature.heading + (w.rng() < 0.5 ? 0 : Math.PI) });
  m2.offIn = 1.3;
  emit(w, { type: 'tumble', rider: i });
}

// ---- the visitors --------------------------------------------------------------
function stepRider(w: World, r: Rider, i: number, dt: number): void {
  const c = w.s.creature;
  const go = (mode: Rider['mode']): void => { r.mode = mode; r.t = 0; r.spin = 0; };
  r.t += dt;
  switch (r.mode) {
    case 'wait': if (r.t > 0.35) go('jump'); return;
    case 'jump': {
      const to = toWorld(c, r.seat), k = Math.min(1, r.t / 0.55), part = Math.min(1, dt / Math.max(dt, 0.55 - r.t + dt));
      r.facing = atan2(to.x - r.x, to.z - r.z);
      r.x += (to.x - r.x) * part; r.z += (to.z - r.z) * part;
      r.y = to.y * k + 8.8 * k * (1 - k);
      if (k < 1) return;
      go('on');
      return emit(w, { type: 'climb', rider: i });
    }
    case 'on': Object.assign(r, toWorld(c, r.seat), { facing: c.heading + Math.PI / 2 }); return;
    case 'fly': {
      const k = Math.min(1, r.t / 0.9);
      r.x += sin(r.facing) * 6 * dt; r.z += cos(r.facing) * 6 * dt;
      r.y = 4 * (1 - k) + 10.4 * k * (1 - k);
      r.spin = k * Math.PI * 2;
      if (k >= 1) { r.y = 0; go('run'); }
      return;
    }
    case 'run': {
      if (r.t < 0.5) return; // a moment to laugh
      if (dist(r, c) < 4) return go('jump');
      r.facing = atan2(c.x - r.x, c.z - r.z);
      r.x += sin(r.facing) * 14 * dt; r.z += cos(r.facing) * 14 * dt; // faster than the creature, always
    }
  }
}

// ---- driving ---------------------------------------------------------------------
const powerAt = (speed: number): number => clamp((speed - 3) / (SMASH_SPEED - 3), 0, 1);
const amount = ([least, more]: readonly [number, number], power: number): number => least + more * power;

/** One seat's A: a burst of speed, and its own move at whatever stands in reach. */
function move(w: World, seat: Seat): void {
  const { s } = w, m = s.smash, c = s.creature;
  const early = w.smash.coolIn[seat] > 0; // every press counts: between two moves it is still a push
  c.speed = Math.min(SMASH_SPEED, c.speed + T.DASH * (early ? 0.2 : 1) * (1.25 - c.speed / SMASH_SPEED));
  emit(w, { type: 'dash', seat, move: !early });
  if (early) return;
  if (seat === 0) { m.stomp = 1; w.smash.coolIn[0] = T.STOMP_GAP; return; } // it hits when it lands
  w.smash.coolIn[seat] = T.MOVE_GAP;
  if (seat === 1) m.butt = 1; else m.swipe = 1;
  // Blue's head likes what is in front, orange's tail what is behind; both reach the same distance.
  const way = seat === 1 ? 1 : -1, fx = cos(c.heading) * way, fz = -sin(c.heading) * way;
  let best: Spot | null = null, d = Infinity;
  for (const i of standing(w)) {
    const p = middle(w, i), away = dist(p, c);
    if (away > T.MOVE_REACH || p.y > 8) continue;
    const e = away + p.y * 0.3 - ((p.x - c.x) * fx + (p.z - c.z) * fz > 0 ? 4 : 0);
    if (e < d) { d = e; best = p; }
  }
  if (!best) return;
  const l = dist(best, c) || 1;
  knock(w, seat, best, amount(T.MOVE, m.power), (best.x - c.x) / l, (best.z - c.z) / l, 0.25 + 0.75 * m.power);
}

function drive(w: World, inputs: Inputs, dt: number): void {
  const { s } = w, c = s.creature;
  let x = 0, z = 0;
  for (const seat of SEATS) {
    const i = inputs[seat] ?? NEUTRAL, weight = seat && w.held[0] ? 0.6 : 1;
    x += i.x * weight; z += i.y * weight;
  }
  const push = Math.min(1, hypot(x, z)), to = goal(w);
  const home = to ? atan2(-(to.z - c.z), to.x - c.x) : c.heading;
  let want = home;
  if (push > 0.2) { // roughly towards the castle is good enough
    want = atan2(-z, x);
    const off = atan2(sin(home - want), cos(home - want));
    want += off * 0.85 * Math.max(0, 1 - Math.abs(off) / 1.9); // sideways is their own idea
  }
  c.heading = turn(c.heading, want, 5 * dt);
  const ahead = Math.max(0, cos(want - c.heading));
  const cruise = T.CRUISE * (push > 0.2 ? 0.55 + 0.45 * push : 0.6) * (0.35 + 0.65 * ahead);
  c.speed += c.speed < cruise ? Math.min(9 * dt, cruise - c.speed) : (cruise - c.speed) * Math.min(1, 0.9 * dt);
  roll(w, dt);
}
function roll(w: World, dt: number): void {
  const c = w.s.creature, m2 = w.smash, calm = Math.exp(-5 * dt);
  c.x = clamp(c.x + (cos(c.heading) * c.speed + m2.kx) * dt, ARENA.minX, ARENA.maxX);
  c.z = clamp(c.z + (-sin(c.heading) * c.speed + m2.kz) * dt, ARENA.minZ, ARENA.maxZ);
  m2.kx *= calm; m2.kz *= calm;
}

/** The standing cells inside the creature's body: how many, and their middle. */
function touch(w: World): { n: number; x: number; y: number; z: number } {
  const c = w.s.creature, dx = cos(c.heading), dz = -sin(c.heading);
  let n = 0, x = 0, y = 0, z = 0;
  for (const i of standing(w)) {
    const p = middle(w, i), rx = p.x - c.x, rz = p.z - c.z;
    const along = rx * dx + rz * dz, side = Math.abs(rx * dz - rz * dx);
    if (p.y > 7 || side > 2.6 || along > 6.2 || along < -5.5) continue;
    n++; x += p.x; y += p.y; z += p.z;
  }
  return { n, x: x / (n || 1), y: y / (n || 1), z: z / (n || 1) };
}
/** Out of a wall, and rather towards the camera than into the castle. */
function yieldTo(w: World, dt: number): void {
  const c = w.s.creature, at = touch(w);
  if (!at.n) return;
  const x = c.x - at.x, z = c.z - at.z + 1.5, l = hypot(x, z) || 1, push = Math.min(13, 5 + at.n * 0.8) * dt;
  c.x = clamp(c.x + (x / l) * push, ARENA.minX, ARENA.maxX);
  c.z = clamp(c.z + (z / l) * push, ARENA.minZ, ARENA.maxZ);
}

/** The body runs into something: blocks fly, and it bounces back for the next run-up. */
function ram(w: World): void {
  const { s } = w, c = s.creature, m2 = w.smash, dx = cos(c.heading), dz = -sin(c.heading), at = touch(w), { power } = s.smash;
  m2.hitIn = T.RAM_GAP;
  knock(w, 'body', at, amount(T.RAM, power), dx, dz, power);
  if ((at.x - c.x) * dx + (at.z - c.z) * dz < 1.5) return; // only brushing past
  c.bounce = Math.max(c.bounce, 0.4 + 0.6 * power);
  m2.kx = -dx * (9 + 11 * power); m2.kz = -dz * (9 + 11 * power);
  c.speed *= 0.6;
}

/** True when it is time for the party. */
export function stepSmash(w: World, inputs: Inputs, real: number): boolean {
  const { s } = w, m = s.smash, m2 = w.smash, c = s.creature;
  m.slow = Math.max(0, m.slow - real);
  const dt = m.slow > 0 ? real * 0.35 : real, up = m.stomp;
  m.butt = fade(m.butt, dt, 0.4); m.swipe = fade(m.swipe, dt, 0.4); m.stomp = fade(m.stomp, dt, 0.55);
  c.bounce = fade(c.bounce, dt, 0.6);
  m2.hitIn -= dt; m2.slowIn -= dt; m2.offIn -= dt;
  for (const seat of SEATS) m2.coolIn[seat] -= dt;
  m.riders.forEach((r, i) => stepRider(w, r, i, dt));

  if (s.phaseTime < T.SMASH_INTRO || m.left <= 0) { // climbing on, or cheering
    for (const seat of SEATS) if (inputs[seat]?.aPressed) { c.bounce = 1; emit(w, { type: 'honk', seat }); }
    c.speed *= Math.exp(-4 * dt);
    m.power = 0;
    roll(w, dt);
    seatPlayers(w);
    if (m.left > 0) return false;
    if (!m.stars) m.stars = 5 - T.STAR_TIMES.filter((t) => m.time > t).length;
    m2.over += real;
    return m2.over > T.SMASH_REST;
  }

  m.time += dt; s.work += dt;
  drive(w, inputs, dt);
  m.power = powerAt(c.speed);
  for (const seat of SEATS) {
    const input: SeatInput = inputs[seat] ?? NEUTRAL;
    let helped = false; // the wolf leans in for a child who is not there
    if (seat && !w.held[seat] && (m2.helpIn[seat - 1] -= dt) <= 0) { m2.helpIn[seat - 1] = 1.7; helped = true; }
    if (input.aPressed || helped || (input.a && m2.coolIn[seat] < -0.3)) move(w, seat);
  }
  if (up > 0.25 && m.stomp <= 0.25) {
    emit(w, { type: 'land', x: c.x, z: c.z });
    const to = goal(w);
    if (to && dist(to, c) < T.STOMP_REACH) knock(w, 0, to, amount(T.STOMP, m.power), 0, 0, 0.35 + 0.65 * m.power);
  }
  if (m2.hitIn <= 0 && touch(w).n) ram(w);
  yieldTo(w, dt);
  // Nobody has to finish: after a while the rest comes down by itself.
  m2.crumbleIn -= dt;
  if (s.phaseTime > T.SMASH_MAX && m2.crumbleIn <= 0) {
    m2.crumbleIn = 0.4;
    const to = goal(w);
    if (to) knock(w, 'crumble', to, m.total * 0.05, 0, 0, 0.3);
  }
  seatPlayers(w);
  return false;
}

// ---- the dance on the rubble -------------------------------------------------------
export function startParty(w: World): void {
  const { s } = w, m = s.smash;
  Object.assign(s.creature, { x: 0, z: -5.5, heading: 0, speed: 0, bounce: 0, alive: true });
  Object.assign(m, { left: 0, stars: m.stars || 3, power: 0, slow: 0, butt: 0, swipe: 0, stomp: 0 });
  m.riders = PLACES.map((_, i): Rider => ({ look: i, seat: riderSeat(s.creature, i), t: 0, y: 0, spin: 0, mode: i < 2 ? 'on' : 'run', x: (i % 2 ? 1 : -1) * (i < 4 ? 4.6 : 6.7), z: i < 4 ? 3.4 : 1.8, facing: 0 }));
  SEATS.forEach((seat) => Object.assign(seat ? s.kids[seat - 1] : s.grownup, { x: [0, -2.4, 2.4][seat], y: 0, z: seat ? 4.6 : 3, facing: 0, speed: 0 }));
  w.smash.stars = 0;
}

export function stepParty(w: World, inputs: Inputs, dt: number): void {
  const { s } = w, m = s.smash, c = s.creature;
  c.bounce = fade(c.bounce, dt, 0.6);
  if (w.smash.stars < m.stars && s.phaseTime > 0.7 + w.smash.stars * 0.45) emit(w, { type: 'star', n: ++w.smash.stars });
  for (const seat of SEATS) {
    const p = seat ? s.kids[seat - 1] : s.grownup, i = inputs[seat] ?? NEUTRAL;
    p.actionTime += dt;
    p.speed = Math.min(1, hypot(i.x, i.y)) * 4;
    p.facing = p.speed > 0.3 ? turn(p.facing, atan2(i.x, i.y), 12 * dt) : turn(p.facing, 0, 4 * dt);
    p.x = clamp(p.x + i.x * 4 * dt, -6.5, 6.5); p.z = clamp(p.z + i.y * 4 * dt, 2, 6);
    if (p.action === 'hop') {
      p.y = Math.max(0, 6 * p.actionTime - (T.GRAVITY / 2) * p.actionTime ** 2);
      if (p.y === 0 && p.actionTime > 0.1) act(p, 'walk');
    }
    if (i.aPressed && p.action !== 'hop') { act(p, 'hop'); p.y = 0.01; c.bounce = 1; emit(w, { type: 'honk', seat }); }
  }
  const lead = w.held[0] ? [0] : [1, 2];
  if (s.phaseTime > T.PARTY_TIME || (s.phaseTime > 3 && lead.some((i) => inputs[i]?.startPressed))) s.done = true;
}
