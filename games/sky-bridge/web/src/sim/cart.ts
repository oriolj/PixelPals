import { CASTLE, KIDS, type SeatInput } from '../contract.ts';
import { passBlock, room } from './build.ts';
import { carry, pushOut } from './kids.ts';
import { CART, FALL, LAUNCH_SECONDS } from './tuning.ts';
import { approach, clamp, turn } from './util.ts';
import { bridgeNow, follow, frontier, groundAt, heightOf, homeIsland, middle, routeFor, wayTo, type World } from './world.ts';

/** Where the cart may go now: up to the last finished row, or on to the next island. */
export function cartGoal(w: World): { x: number; z: number } {
  const { state: s } = w, isle = homeIsland(s), bridge = bridgeNow(s);
  if (isle.index === CASTLE) return { x: isle.x0 + 11, z: isle.cz };
  if (bridge.done) return { x: s.layout.islands[s.leg + 1].x0 + 5, z: isle.cz };
  const route = routeFor(s, s.leg, s.cart.x, s.cart.z);
  return { x: Math.max(isle.x1 - 3, frontier(route) - 3.5), z: isle.cz };
}
/** The speed a careful driver would want here. */
export function drive(w: World, speed: number): { vx: number; vz: number } {
  const { state: s } = w, c = s.cart, goal = cartGoal(w);
  const left = goal.x - c.x;
  if (Math.abs(left) < 0.4) return { vx: 0, vz: 0 };
  const way = wayTo(s, c.x, c.z, goal.x, goal.z);
  const vx = (way.x < c.x === left < 0 ? clamp(left * 1.2, -speed, speed) : -speed * Math.sign(left)) * (Math.abs(way.z - c.z) > 0.8 ? 0.45 : 1);
  return { vx, vz: clamp((way.z - c.z) * 2.4, -speed, speed) };
}

export function stepCart(w: World, input: SeatInput, dt: number): void {
  const { state: s, events } = w, c = s.cart, m = w.cart;
  c.modeTime += dt;
  c.hop = approach(c.hop, 0, dt * 2.5);
  m.shake -= dt;
  m.bump -= dt;
  c.brake = false;
  if (c.mode === 'slide' || s.phase === 'party') return;
  if (c.mode === 'fall') return fall(w, dt);
  if (c.mode === 'cloud' || c.mode === 'fly') {
    c.tilt *= 1 - dt * 3;
    if (m.arc && !follow(m.arc, c.modeTime, c)) return place(w, dt);
    const cloud = c.mode === 'cloud';
    c.mode = 'walk';
    c.modeTime = 0;
    c.vx = c.vz = c.vy = 0;
    m.arc = null;
    if (cloud) events.push({ type: 'back', seat: 0 });
    else { c.hop = 1; events.push({ type: 'bump', hard: 1, x: c.x, y: c.y, z: c.z }); }
    return place(w, dt);
  }

  const speed = Math.hypot(c.vx, c.vz);
  if (input.aPressed && s.phase === 'travel') events.push({ type: speed > 0.8 ? 'brake' : 'ding' });
  c.brake = input.a;
  const push = s.phase === 'travel' ? input : { x: 0, y: 0 };
  help(w, Math.hypot(push.x, push.y), dt);

  const here = groundAt(w, c.x, c.z), row = here?.row ?? null, bridge = bridgeNow(s);
  const drag = c.brake || s.phase !== 'travel' ? CART.brake : bridge.kind === 'ice' && row ? CART.iceDrag : CART.drag;
  let ax = push.x * CART.accel - c.vx * drag, az = push.y * CART.accel - c.vz * drag;
  if (c.help > 0) {
    const want = drive(w, CART.autoSpeed);
    ax += (want.vx - c.vx) * 5 * c.help;
    az += (want.vz - c.vz) * 6 * c.help;
  }
  const free = 1 - c.help;
  let lean = c.vz * 0.05;
  if (row) {
    const off = c.z - middle(row), rim = row.width / 2;
    az += Math.sin(s.time * 0.9 + c.x * 0.5) * CART.camber * free * Math.min(1, speed / 2);
    // Two wheels past the rim: it teeters outwards. There is time to pull it back.
    const over = Math.abs(off) - (rim - 0.55);
    if (over > 0) az += Math.sign(off) * CART.teeter * Math.min(1, over * 2) * free;
    lean += (off / rim) ** 3 * 0.8;
  }
  if (s.gust.phase === 'blow' && row) {
    az += s.gust.dir * s.gust.strength * CART.gust * free * (c.brake ? 0.5 : 1);
    lean += s.gust.dir * 0.25;
  }
  c.vx = clamp(c.vx + ax * dt, -CART.max, CART.max);
  c.vz = clamp(c.vz + az * dt, -CART.max, CART.max);
  c.tilt += (clamp(lean, -1, 1) - c.tilt) * (1 - Math.exp(-7 * dt));

  let nx = c.x + c.vx * dt, nz = c.z + c.vz * dt;
  [nx, nz] = ram(w, nx, nz, speed);
  const isle = homeIsland(s);
  const back = isle.x0 + 1.5;
  if (nx < back) { nx = back; c.vx = Math.max(0, c.vx); }
  if (isle.index === CASTLE) {
    nx = Math.min(nx, isle.x1 - 3);
    nz = clamp(nz, isle.cz - 3, isle.cz + 6);
  }
  const holds = (x: number, z: number): boolean => !!groundAt(w, x, z - CART.margin) || !!groundAt(w, x, z + CART.margin);
  // After two falls on one leg, or with the helper driving, the rim holds.
  if (!holds(nx, nz) && (m.falls >= 2 || c.help > 0.5)) {
    if (holds(nx, c.z)) { nz = c.z; c.vz *= -0.3; }
    else if (holds(c.x, nz)) { nx = c.x; c.vx *= -0.3; }
    else { nx = c.x; nz = c.z; c.vx *= -0.3; c.vz *= -0.3; }
  }
  c.roll += Math.hypot(nx - c.x, nz - c.z) * Math.sign(c.vx || 1);
  c.x = nx;
  c.z = nz;
  c.heading = turn(c.heading, Math.PI / 2 - clamp(c.vz / (Math.abs(c.vx) + 2.5), -0.7, 0.7), 1 - Math.exp(-6 * dt));

  const under = groundAt(w, c.x, c.z) ?? groundAt(w, c.x, c.z - CART.margin) ?? groundAt(w, c.x, c.z + CART.margin);
  if (!under) {
    c.mode = 'fall';
    c.modeTime = 0;
    c.vy = 0;
    m.falls++;
    events.push({ type: 'fall', seat: 0, x: c.x, y: c.y, z: c.z });
    return;
  }
  bumps(w, under.top, under.row?.bump ?? false);
  c.y += (heightOf(w, under, c.x) - c.y) * (1 - Math.exp(-14 * dt));
  place(w, dt);
  if (under.row?.spring && s.phase === 'travel' && bridge.done) launch(w);
  else if (s.phase === 'travel') arrive(w);
}

/** The grown-up walks behind the cart, on whatever is there. */
function place(w: World, dt: number): void {
  const c = w.state.cart, p = c.grownup;
  p.x = c.x - Math.sin(c.heading) * CART.pusher;
  p.z = c.z - Math.cos(c.heading) * CART.pusher;
  const g = c.mode === 'walk' ? groundAt(w, p.x, p.z) : null;
  p.y += ((g ? heightOf(w, g, p.x) : c.y) - p.y) * (c.mode === 'walk' ? 1 - Math.exp(-16 * dt) : 1);
  p.face = c.heading;
}

/** Crooked rows and steps: slow is smooth, fast is a jump sideways. */
function bumps(w: World, top: number, crooked: boolean): void {
  const { state: s } = w, c = s.cart, m = w.cart;
  const column = Math.floor(c.x), step = Math.abs(top - c.y) > 0.5;
  if (column === m.row) return;
  m.row = column;
  const speed = Math.abs(c.vx);
  if ((!crooked && !step) || m.bump > 0 || speed < 1) return;
  const hard = clamp((speed - CART.bumpSpeed) / 2.4, 0, 1);
  m.bump = 0.25;
  c.hop = 0.35 + hard * 0.65;
  if (c.help < 0.5) c.vz += (w.rng() < 0.5 ? -1 : 1) * hard * CART.kick;
  c.vx *= 1 - 0.18 - hard * 0.15;
  w.events.push({ type: 'bump', hard, x: c.x, y: c.y, z: c.z });
}

/** Ramming a heap shakes blocks loose for the children. */
function ram(w: World, x: number, z: number, speed: number): [number, number] {
  const { state: s } = w, c = s.cart, m = w.cart;
  const [ox, oz] = pushOut(w, x, z, CART.radius);
  if (ox === x && oz === z) return [x, z];
  c.vx *= 0.6;
  c.vz *= 0.6;
  const heap = homeIsland(s).heaps.find((h) => Math.hypot(h.x - ox, h.z - oz) < 2.2);
  if (heap && speed > 1.8 && m.shake <= 0 && !bridgeNow(s).done) {
    m.shake = 1.2;
    c.hop = 0.8;
    heap.hit = s.time;
    w.events.push({ type: 'shake', x: heap.x, y: heap.top + 1, z: heap.z });
    for (const kid of KIDS) if (room(w, kid) > 0) {
      passBlock(w, { x: heap.x, y: heap.top + 2, z: heap.z }, kid, heap.blocks[kid % heap.blocks.length], kid);
    }
  }
  return [ox, oz];
}

/** Nobody steers, or no way forward for a while: the helper pushes along. */
function help(w: World, push: number, dt: number): void {
  const { state: s, present } = w, c = s.cart, m = w.cart;
  m.idle = push > 0.3 ? 0 : m.idle + dt;
  const open = cartGoal(w).x - c.x > 1.5;
  if (c.x > m.best + 0.5 || !open) { m.best = Math.max(m.best, c.x); m.stuck = 0; } else m.stuck += dt;
  // Lost once, helped to the next island.
  m.lost ||= m.stuck > CART.stuckAfter || m.falls >= 3;
  const want = s.phase !== 'travel' ? 0 : !present[0] ? 1 : m.idle > CART.idleAfter && open ? 0.8
    : m.lost ? 0.75 : 0;
  // It fades slowly, so a driver who is lost gets a proper push.
  c.help = approach(c.help, want, dt * (want > c.help ? 0.8 : push > 0.3 ? 0.4 : 0.1));
}

function fall(w: World, dt: number): void {
  const { state: s, events } = w, c = s.cart, m = w.cart;
  c.vy -= 19 * dt;
  c.x += c.vx * dt * 0.5;
  c.z += c.vz * dt * 0.5;
  c.y += c.vy * dt;
  c.tilt = approach(c.tilt, Math.sign(c.vz || 1) * 0.8, dt * 2);
  place(w, dt);
  const isle = homeIsland(s);
  if (c.y > isle.top - FALL.depth) return;
  events.push({ type: 'boing', seat: 0, x: c.x, y: c.y, z: c.z });
  // Back to the middle of the road, a little before the place it left.
  let x = Math.max(isle.x0 + 4, Math.min(c.x, m.best) - 2), z = isle.cz;
  if (x >= isle.x1) {
    const route = routeFor(s, s.leg, x, c.z);
    while (x >= isle.x1 && route.rows[Math.floor(x) - route.rows[0].x].cells.some((k) => k.at < 0)) x--;
    if (x >= isle.x1) z = middle(route.rows[Math.floor(x) - route.rows[0].x]);
  }
  const g = groundAt(w, x, z);
  c.mode = 'cloud';
  c.modeTime = 0;
  m.arc = { from: { x: c.x, y: c.y, z: c.z }, to: { x, y: g ? heightOf(w, g, x) : isle.top, z }, seconds: FALL.back, height: 2.6, wait: 0 };
}

function arrive(w: World): void {
  const { state: s, events } = w, next = s.layout.islands[s.leg + 1];
  if (s.leg >= CASTLE - 1 || s.cart.x < next.x0 + 2.5) return;
  s.leg++;
  s.legTime = 0;
  w.cart.falls = 0;
  w.cart.lost = false;
  events.push({ type: 'arrive', island: s.leg });
}

/** The big spring throws everybody up to the castle. */
function launch(w: World): void {
  const { state: s, events } = w, c = s.cart, castle = s.layout.islands[CASTLE];
  events.push({ type: 'launch' });
  c.mode = 'fly';
  c.modeTime = 0;
  w.cart.arc = { from: { x: c.x, y: c.y, z: c.z }, to: { x: castle.x0 + 6, y: castle.top, z: castle.cz }, seconds: LAUNCH_SECONDS, height: 4, wait: 0 };
  for (const i of KIDS) {
    const k = s.kids[i];
    if (!k.present) continue;
    const from = { x: k.x, y: k.y, z: k.z };
    carry(w, i, { x: castle.x0 + 8, y: castle.top, z: castle.cz + (i ? 2.4 : -2.4) });
    k.mode = 'fly';
    w.kids[i].arc = { ...w.kids[i].arc!, from, seconds: LAUNCH_SECONDS, height: 5, wait: 0.2 + i * 0.25 };
  }
}
