import { CASTLE, STACK_MAX, type Hint, type Kid, type KidIndex, type SeatInput, type Vec } from '../contract.ts';
import { maybeCombo, passBlock, room, targetFrom, throwBlock, type Target } from './build.ts';
import { FALL, KID, TOY_KICK } from './tuning.ts';
import { clamp, turn } from './util.ts';
import { bridgeNow, follow, frontier, groundAt, heightOf, holesLeft, homeIsland, wayTo, type World } from './world.ts';

const other = (kid: KidIndex): KidIndex => (kid === 0 ? 1 : 0);
const seatOf = (kid: KidIndex) => (kid + 1) as 1 | 2;

export function stepKid(w: World, i: KidIndex, input: SeatInput, dt: number): void {
  const { state: s } = w, k = s.kids[i], m = w.kids[i];
  if (!k.present) return;
  k.modeTime += dt;
  k.actTime += dt;
  m.sinceA += dt;
  m.hold = input.a ? m.hold + dt : 0;
  if (k.mode === 'fall') return fall(w, i, dt);
  if (k.mode === 'cloud' || k.mode === 'fly') {
    if (!m.arc || follow(m.arc, k.modeTime, k)) land(w, i, k.mode === 'cloud');
    return;
  }
  if (k.mode === 'slide') return;
  if (s.phase === 'travel' && k.x < leftBehind(w)) return carry(w, i, nearCart(w, i));

  // Every press is answered; holding A goes on at a calm pace.
  if ((input.aPressed && m.sinceA >= KID.minGap) || (input.a && m.hold > KID.repeat && m.sinceA >= KID.repeat)) {
    m.sinceA = 0;
    act(w, i, input);
  }
  walk(w, i, input, dt);
  touch(w, i);
  k.hint = s.phase === 'travel' ? think(w, i).hint : null;
}

/** Left of this nobody can walk any more (the dragon flew off, the team was thrown up to the castle). */
function leftBehind(w: World): number {
  const { state: s } = w, isle = homeIsland(s);
  return isle.index >= 5 || s.legTime > 6 ? isle.x0 : isle.x0 - 12;
}
export function nearCart(w: World, i: KidIndex): Vec {
  const { cart, layout } = w.state, isle = homeIsland(w.state);
  const x = clamp(cart.x - 1, isle.x0 + 1.5, isle.x1 - 1.5);
  return { x: isle.index === CASTLE ? Math.max(x, isle.x0 + 3) : x, y: layout.islands[isle.index].top, z: isle.cz + (i ? 2.2 : -2.2) };
}

function walk(w: World, i: KidIndex, input: SeatInput, dt: number): void {
  const { state: s } = w, k = s.kids[i], m = w.kids[i];
  let { x, y: z } = input;
  if (Math.hypot(x, z) > 0.2) m.auto = 0;
  else if (m.auto > 0) {
    m.auto -= dt;
    const goal = think(w, i).goal;
    if (goal) {
      const way = wayTo(s, k.x, k.z, goal.x, goal.z, goal.route), dx = way.x - k.x, dz = way.z - k.z, d = Math.hypot(dx, dz);
      if (d > 0.25) { x = dx / d; z = dz / d; }
    }
  }
  const push = Math.hypot(x, z);
  const grip = KID.accel * dt * (k.air ? 0.5 : 1);
  const steer = (v: number, to: number): number => v + clamp(to - v, -grip, grip);
  k.vx = steer(k.vx, x * KID.speed * (input.pace ?? 1));
  k.vz = steer(k.vz, z * KID.speed * (input.pace ?? 1));
  if (push > 0.2) k.face = turn(k.face, Math.atan2(x, z), 1 - Math.exp(-14 * dt));

  let nx = k.x + k.vx * dt, nz = k.z + k.vz * dt;
  [nx, nz] = pushOut(w, nx, nz);
  [nx, nz] = makeRoom(w, i, nx, nz, dt);
  if (s.phase !== 'travel') {
    const isle = homeIsland(s);
    nx = clamp(nx, isle.x0 + 0.8, isle.x1 - 0.8);
    // In front of the castle, and in the party in front of the cart and the curled-up dragon.
    nz = clamp(nz, isle.cz - (isle.index === CASTLE ? 3.5 : 0), isle.cz + (isle.index === CASTLE ? 7 : 5.5));
  } else nx = Math.min(nx, s.layout.islands[s.leg + 1].cx);
  if (!groundAt(w, nx, nz) && groundAt(w, k.x, k.z)) {
    // The rim holds for a moment, also in the middle of a hop. Who insists steps off, onto a cloud.
    m.edge += push > 0.2 ? dt : 0;
    if (m.edge < KID.edgeHold) {
      if (groundAt(w, nx, k.z)) nz = k.z;
      else if (groundAt(w, k.x, nz)) nx = k.x;
      else { nx = k.x; nz = k.z; }
    }
  } else m.edge = Math.max(0, m.edge - dt * 2);
  k.x = nx;
  k.z = nz;

  const g = groundAt(w, k.x, k.z), floor = g ? heightOf(w, g, k.x) : -Infinity;
  if (k.air) {
    k.vy -= KID.gravity * dt;
    k.y += k.vy * dt;
    if (k.vy <= 0 && g && k.y <= floor && k.y > floor - 1.2) {
      k.y = floor;
      k.vy = 0;
      k.air = false;
      w.events.push({ type: 'land', kid: i, x: k.x, y: k.y, z: k.z });
    } else if (k.vy < 0 && k.y < m.safe.y - 0.8) startFall(w, i);
    return;
  }
  if (!g) return startFall(w, i);
  k.y += (floor - k.y) * (1 - Math.exp(-22 * dt));
  if (m.edge === 0) { m.safe.x = Math.floor(k.x) + 0.5; m.safe.y = g.top; m.safe.z = Math.floor(k.z) + 0.5; }
}

/** Out of heaps, trees and rocks. */
export function pushOut(w: World, x: number, z: number, radius: number = KID.radius): [number, number] {
  for (const isle of w.state.layout.islands) {
    if (x < isle.x0 - 1 || x > isle.x1 + 1) continue;
    const round = (cx: number, cz: number, r: number): void => {
      const dx = x - cx, dz = z - cz, d = Math.hypot(dx, dz) || 1e-3, min = r + radius;
      if (d < min) { x = cx + (dx / d) * min; z = cz + (dz / d) * min; }
    };
    for (const h of isle.heaps) round(h.x, h.z, 1.2);
    for (const p of isle.props) if (p.r) round(p.x, p.z, p.r * p.size);
    for (const t of isle.toys) if (t.kind === 'bell' || t.kind === 'snowman') round(t.x, t.z, 0.6);
  }
  return [x, z];
}

/** Gently apart from the friend, and out of the parked cart, so nobody hides anybody. */
function makeRoom(w: World, i: KidIndex, x: number, z: number, dt: number): [number, number] {
  const { state: s } = w, friend = s.kids[other(i)];
  const from = (ox: number, oz: number, room: number, speed: number): void => {
    const dx = x - ox, dz = z - oz || (i ? 0.01 : -0.01), d = Math.hypot(dx, dz);
    if (d >= room) return;
    const step = Math.min(room - d, speed * dt), nx = x + (dx / d) * step, nz = z + (dz / d) * step;
    if (groundAt(w, nx, nz)) { x = nx; z = nz; } // never over the rim
  };
  if (friend.present && friend.mode === 'walk') from(friend.x, friend.z, 1, 2);
  if (s.phase !== 'travel') from(s.cart.x, s.cart.z, 1.7, 8);
  return [x, z];
}

function startFall(w: World, i: KidIndex): void {
  const k = w.state.kids[i];
  k.mode = 'fall';
  k.modeTime = 0;
  k.air = true;
  k.hint = null;
  k.vy = Math.min(k.vy, 0);
  w.events.push({ type: 'fall', seat: seatOf(i), x: k.x, y: k.y, z: k.z });
}
function fall(w: World, i: KidIndex, dt: number): void {
  const k = w.state.kids[i], { safe } = w.kids[i];
  k.vy -= KID.gravity * dt;
  k.y += k.vy * dt;
  if (k.y > safe.y - FALL.depth) return;
  k.y = safe.y - FALL.depth;
  w.events.push({ type: 'boing', seat: seatOf(i), x: k.x, y: k.y, z: k.z });
  const spot = groundAt(w, safe.x, safe.z) ? safe : nearCart(w, i);
  carry(w, i, { ...spot });
}
/** A cloud takes a child somewhere. */
export function carry(w: World, i: KidIndex, to: Vec): void {
  const k = w.state.kids[i];
  k.mode = 'cloud';
  k.modeTime = 0;
  k.air = true;
  k.hint = null;
  k.vx = k.vy = k.vz = 0;
  w.kids[i].arc = { from: { x: k.x, y: k.y, z: k.z }, to, seconds: FALL.back, height: 2.4, wait: 0 };
}
function land(w: World, i: KidIndex, cloud: boolean): void {
  const k = w.state.kids[i], m = w.kids[i];
  k.mode = 'walk';
  k.modeTime = 0;
  k.air = false;
  k.vx = k.vy = k.vz = 0;
  m.arc = null;
  m.edge = 0;
  m.safe = { x: k.x, y: k.y, z: k.z };
  w.events.push(cloud ? { type: 'back', seat: seatOf(i) } : { type: 'land', kid: i, x: k.x, y: k.y, z: k.z });
}

const nearHeap = (w: World, k: Kid) => homeIsland(w.state).heaps
  .map((h) => ({ h, d: Math.hypot(h.x - k.x, h.z - k.z) })).sort((a, b) => a.d - b.d)[0];
function nearToy(w: World, k: Kid) {
  return homeIsland(w.state).toys.find((t) => !TOY_KICK[t.kind] && Math.hypot(t.x - k.x, t.z - k.z) < KID.reachPlay);
}
const nearSheep = (w: World, k: Kid) => w.state.animals.find((a) => Math.hypot(a.x - k.x, a.z - k.z) < 1.7 && Math.abs(a.y - k.y) < 1.5);

export interface Goal { x: number; z: number; route?: Target['route'] }
/** What this child should do next: the hint they see, and where the assist (and the bot) walks. */
export function think(w: World, i: KidIndex): { hint: Hint | null; goal: Goal | null } {
  const { state: s } = w, k = s.kids[i], bridge = bridgeNow(s);
  if (s.cart.x > s.layout.islands[s.leg + 1].x0) return { hint: null, goal: null };
  const go = (x: number, y: number, z: number, goal: Goal): { hint: Hint; goal: Goal } => ({ hint: { act: 'go', near: false, x, y, z }, goal });
  if (bridge.done) {
    const next = s.layout.islands[s.leg + 1];
    const x = s.leg === 5 ? bridge.routes[0].rows.at(-1)!.x - 2.5 : next.x0 + 4.5;
    return go(x, next.top, next.cz, { x, z: next.cz + (i ? 1.5 : -1.5) });
  }
  const target = targetFrom(w, k.x, k.z), heap = nearHeap(w, k);
  if (k.stack.length && target && target.away <= KID.reachPlace) {
    const { cell, route } = target;
    return { hint: { act: 'place', near: true, x: cell.x + 0.5, y: cell.top, z: cell.z + 0.5 }, goal: { x: cell.x - 1.5, z: cell.z + 0.5, route } };
  }
  const enough = target ? k.stack.length >= holesLeft(target.route) : true;
  if (heap && heap.d < KID.reachHeap && (k.stack.length < STACK_MAX) && !(enough && k.stack.length)) {
    return { hint: { act: 'mine', near: true, x: heap.h.x, y: heap.h.top + 2, z: heap.h.z }, goal: { x: k.x, z: k.z } };
  }
  if (target && k.stack.length && (enough || k.stack.length === STACK_MAX || !heap || heap.d > 4)) {
    return go(target.cell.x + 0.5, target.cell.top, target.cell.z + 0.5, { x: frontier(target.route) - 1.5, z: target.cell.z + 0.5, route: target.route });
  }
  if (!heap) return { hint: null, goal: null };
  // Each child prefers the heap on their own side, so they do not stand in each other's way.
  const own = homeIsland(s).heaps[i] ?? heap.h, h = heap.d < 5 ? heap.h : own;
  return go(h.x, h.top + 1, h.z, { x: h.x + 0.6, z: h.z + (h.z > 0.5 ? -1.8 : 1.8) });
}

function act(w: World, i: KidIndex, input: SeatInput): void {
  const { state: s, events } = w, k = s.kids[i], m = w.kids[i];
  const did = (what: NonNullable<Kid['act']>, at?: Vec): void => {
    k.act = what;
    k.actTime = 0;
    m.edge = 0;
    if (at && Math.hypot(input.x, input.y) < 0.2) k.face = Math.atan2(at.x - k.x, at.z - k.z);
  };
  const hop = (): void => {
    did('hop');
    if (!k.air) { k.air = true; k.vy = KID.hop; }
    events.push({ type: 'hop', kid: i, x: k.x, y: k.y, z: k.z });
  };
  if (s.phase === 'treasure') return hop(); // the firework itself is in finale.ts
  if (s.phase === 'party') { events.push({ type: 'dance', seat: seatOf(i) }); return hop(); }

  const target = targetFrom(w, k.x, k.z);
  if (k.stack.length && target && target.away <= KID.reachPlace) {
    did('place', { x: target.cell.x + 0.5, y: 0, z: target.cell.z + 0.5 });
    throwBlock(w, { x: k.x, y: k.y + 2, z: k.z }, target, k.stack.pop()!, i);
    m.placedAt = s.time;
    return maybeCombo(w, i);
  }
  const heap = nearHeap(w, k);
  if (heap && heap.d < KID.reachHeap && !bridgeNow(s).done) {
    const { h } = heap, block = h.blocks[m.mined % h.blocks.length], friend = other(i);
    did('mine', { x: h.x, y: 0, z: h.z });
    h.hit = s.time;
    if (k.stack.length < STACK_MAX) {
      k.stack.push(block);
      m.mined++;
      events.push({ type: 'mine', kid: i, block, count: k.stack.length, x: h.x, y: h.top + 1.2, z: h.z });
    } else if (room(w, friend) > 0) {
      m.mined++;
      events.push({ type: 'mine', kid: i, block, count: STACK_MAX, x: h.x, y: h.top + 1.2, z: h.z }, { type: 'pass', from: i, to: friend });
      passBlock(w, { x: h.x, y: h.top + 2, z: h.z }, friend, block, i);
    } else {
      events.push({ type: 'full', kid: i });
      m.auto = KID.autoWalk;
    }
    return;
  }
  const toy = nearToy(w, k);
  if (toy) {
    did('play', { x: toy.x, y: 0, z: toy.z });
    toy.hit = s.time;
    events.push({ type: 'toy', kid: i, kind: toy.kind, x: toy.x, y: toy.top + 1, z: toy.z });
    return;
  }
  const sheep = nearSheep(w, k);
  if (sheep) {
    did('play', sheep);
    sheep.hop = 1;
    events.push({ type: 'sheep', kid: i, x: sheep.x, y: sheep.y, z: sheep.z });
    m.auto = KID.autoWalk;
    return;
  }
  hop();
  m.auto = KID.autoWalk;
}

/** Things that happen by walking into them. */
function touch(w: World, i: KidIndex): void {
  const { state: s, events } = w, k = s.kids[i];
  for (const isle of s.layout.islands) {
    if (k.air || k.x < isle.x0 || k.x > isle.x1) continue;
    for (const t of isle.toys) {
      if (!TOY_KICK[t.kind] || Math.hypot(t.x - k.x, t.z - k.z) > 0.9) continue;
      kick(w, i, TOY_KICK[t.kind]);
      t.hit = s.time;
      events.push({ type: 'toy', kid: i, kind: t.kind, x: t.x, y: t.top + 0.5, z: t.z });
    }
  }
  if (!k.air && groundAt(w, k.x, k.z)?.row?.spring) {
    kick(w, i, 10);
    events.push({ type: 'toy', kid: i, kind: 'spring', x: k.x, y: k.y, z: k.z });
  }
  for (const g of s.gems) {
    if (!g.taken && g.kid === i && Math.hypot(g.x - k.x, g.z - k.z) < 1.1) takeGem(w, i, g);
  }
}
function kick(w: World, i: KidIndex, speed: number): void {
  const k = w.state.kids[i];
  k.air = true;
  k.vy = speed;
}
export function takeGem(w: World, i: KidIndex, g: { x: number; y: number; z: number; taken: boolean }): void {
  g.taken = true;
  const count = ++w.state.kids[i].gems;
  w.events.push({ type: 'gem', kid: i, count, x: g.x, y: g.y, z: g.z });
}
