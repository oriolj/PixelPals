/** The ride on the finished figure, and the parade of all three. */
import { KIDS, type KidIndex, type Ride, type RideThing, type Seat } from '../contract.ts';
import { MODELS } from '../models/index.ts';
import { PARADE, RIDE } from './tuning.ts';
import { approach, clamp, fade } from './util.ts';
import { newRide, type World } from './world.ts';

export function startRide(w: World): void {
  const { rng } = w, ride = newRide(), things: RideThing[] = [];
  const add = (t: Omit<Extract<RideThing, { type: 'target' }>, 'id'> | Omit<Extract<RideThing, { type: 'star' }>, 'id'> | Omit<Extract<RideThing, { type: 'puddle' }>, 'id'>) =>
    things.push({ id: w.nextId++, ...t } as RideThing);
  const room = RIDE.length - RIDE.first - RIDE.last, step = room / RIDE.targets;
  for (let i = 0; i < RIDE.targets; i++) {
    // Each child's own side; mirrored, so both have exactly the same ride. Every third pair comes together.
    const apart = i % 3 === 2 ? 0 : step * 0.45, first = i % 2, look = Math.floor(rng() * 4) as 0 | 1 | 2 | 3;
    const x = 6.5 + rng() * 2.5, h = 1.5 + rng() * 3.5;
    for (const kid of KIDS) add({ type: 'target', kid, s: RIDE.first + i * step + (kid === first ? 0 : apart), x: kid ? x : -x, h, look, hit: -1 });
  }
  let x = 0;
  for (let i = 0; i < 9; i++) { // rows of stars that wander across the road; every third row is up in the air
    x = clamp(x + (rng() * 2 - 1) * 7, -RIDE.half, RIDE.half);
    const s = 30 + (i * (RIDE.length - 55)) / 9, high = i % 3 === 2;
    for (let j = 0; j < 5; j++) add({ type: 'star', s: s + j * 2.6, x, h: high ? 1 + Math.sin(((j + 0.5) / 5) * Math.PI) * 1.8 : 0.8, taken: false });
  }
  for (let i = 0; i < RIDE.puddles; i++) add({ type: 'puddle', s: 62 + i * 66 + rng() * 14, x: (rng() * 2 - 1) * RIDE.half, r: 2.2, hit: -1 });
  things.sort((a, b) => a.s - b.s || a.id - b.id);
  Object.assign(ride, { length: RIDE.length, speed: 4, things });
  w.state.ride = ride;
  w.lastTrick = [-9, -9];
  w.duetRest = 0;
}

function hit(w: World, t: Extract<RideThing, { type: 'target' }>): void {
  t.hit = w.state.time;
  w.state.stars++;
  w.events.push({ type: 'target', kid: t.kid, s: t.s, x: t.x, h: t.h, look: t.look });
}
const inReach = (w: World, kid: KidIndex) => w.state.ride.things.filter((t): t is Extract<RideThing, { type: 'target' }> =>
  t.type === 'target' && t.kid === kid && t.hit < 0 && t.s - w.state.ride.s > -RIDE.behind && t.s - w.state.ride.s < RIDE.ahead);

/** A child's A. figure = whose voice it is (in the parade each seat has its own beast). */
function trick(w: World, seat: Seat, figure: number): void {
  const { state, events } = w, model = state.figures[figure].model;
  state.ride.trick[seat] = 1;
  events.push({ type: 'trick', seat, figure, kind: MODELS[model].trick, model });
}
function duet(w: World, figure: number): boolean {
  const [a, b] = w.lastTrick, now = w.state.time;
  if (w.duetRest > 0 || Math.abs(a - b) > RIDE.duetWindow || now - Math.max(a, b) > 0.001) return false;
  w.duetRest = RIDE.duetRest;
  w.state.stars += 2;
  w.events.push({ type: 'duet', figure });
  return true;
}
function calmDown(w: World, dt: number): void {
  const { ride, kids } = w.state;
  w.duetRest = Math.max(0, w.duetRest - dt);
  ride.trick = ride.trick.map((t) => fade(t, dt, 0.5)) as typeof ride.trick;
  for (const kid of KIDS) {
    ride.aim[kid] = approach(ride.aim[kid], w.inputs[kid + 1].x, dt * 6);
    kids[kid].cheer = fade(kids[kid].cheer, dt, 1.2);
  }
}

type Star = Extract<RideThing, { type: 'star' }>;
/** Through the stars: for an empty seat, and for the bot. */
export function pilot(ride: Ride): { x: number; jump: boolean } {
  const star = ride.things.find((t): t is Star => t.type === 'star' && !t.taken && t.s > ride.s + 1);
  if (!star) return { x: 0, jump: false };
  return { x: clamp((star.x - ride.x) * 0.6 - ride.vx * 0.12, -1, 1), jump: star.h > 0.9 && star.s - ride.s < 3 };
}

/** True at the end of the road. */
export function updateRide(w: World, dt: number): boolean {
  const { state, events } = w, r = state.ride, i = w.inputs[0];
  const drive = w.here[0] ? { x: i.x, jump: i.aPressed } : pilot(r);
  const slowDown = r.length - r.s < 18;
  r.speed = approach(r.speed, slowDown ? 6 : r.wobble > 0.4 ? RIDE.speed * 0.75 : RIDE.speed, dt * 9);
  r.s += r.speed * dt;
  r.vx = clamp(r.vx + drive.x * RIDE.steer * dt, -RIDE.maxVx, RIDE.maxVx);
  if (Math.abs(drive.x) < 0.1) r.vx *= Math.max(0, 1 - RIDE.drag * dt);
  r.x += r.vx * dt;
  if (Math.abs(r.x) > RIDE.half) { r.x = Math.sign(r.x) * RIDE.half; r.vx *= -0.3; }
  if (drive.jump) {
    if (r.h === 0) { r.vh = RIDE.jump; r.trick[0] = 1; events.push({ type: 'jump' }); }
    else if (w.here[0]) events.push({ type: 'cheer', seat: 0 }); // in the air already: still an answer
  }
  if (r.h > 0 || r.vh > 0) {
    r.vh -= RIDE.gravity * dt;
    r.h += r.vh * dt;
    if (r.h <= 0) { r.h = r.vh = 0; events.push({ type: 'land' }); }
  }
  r.wobble = fade(r.wobble, dt, 1);
  calmDown(w, dt);

  for (const kid of KIDS) {
    if (w.inputs[kid + 1].aPressed) {
      trick(w, (kid + 1) as Seat, state.index);
      w.lastTrick[kid] = state.time;
      const t = inReach(w, kid)[0];
      if (t) { hit(w, t); state.kids[kid].cheer = 1; }
    }
    // Nobody in the seat: the things wave back by themselves.
    if (!w.here[kid + 1]) for (const t of inReach(w, kid)) if (t.s - r.s < 5) hit(w, t);
  }
  if (duet(w, state.index)) for (const kid of KIDS) for (const t of inReach(w, kid)) hit(w, t);

  for (const t of r.things) {
    if (t.type === 'star' && !t.taken && Math.abs(t.s - r.s) < RIDE.starS && Math.abs(t.x - r.x) < RIDE.starX && Math.abs(t.h - 0.8 - r.h) < RIDE.starH) {
      t.taken = true;
      state.stars++;
      events.push({ type: 'star', s: t.s, x: t.x, h: t.h });
    }
    if (t.type === 'puddle' && t.hit < 0 && r.h < 0.4 && Math.hypot(t.s - r.s, t.x - r.x) < t.r + 0.8) {
      t.hit = state.time;
      r.wobble = 1;
      events.push({ type: 'puddle', s: t.s, x: t.x });
    }
  }
  return r.s >= r.length;
}

export function updateParade(w: World, dt: number): void {
  const { state } = w, r = state.ride;
  r.speed = approach(r.speed, PARADE.speed, dt * 5);
  r.s += r.speed * dt;
  calmDown(w, dt);
  w.inputs.forEach((i, seat) => {
    if (!i.aPressed) return;
    trick(w, seat as Seat, seat);
    if (seat > 0) { w.lastTrick[seat - 1] = state.time; state.kids[seat - 1].cheer = 1; }
  });
  duet(w, 1);
  const lead = w.here[0] ? w.inputs[0].startPressed : w.inputs[1].startPressed || w.inputs[2].startPressed;
  const press = w.inputs.some((i) => i.aPressed || i.startPressed);
  const t = state.phaseTime;
  if ((lead && t > PARADE.startAfter) || (press && t > PARADE.pressAfter) || t > PARADE.max) state.done = true;
}
