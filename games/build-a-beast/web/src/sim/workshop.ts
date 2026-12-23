/** The children's half of building: cubes that fall, get carried, get called and get impatient. */
import type { Block } from '@shared/blocks/contract.ts';
import { shuffled } from '@shared/rng.ts';
import { FLOOR, KIDS, TABLE_R, type Cube, type KidIndex } from '../contract.ts';
import { burst, emptyCells } from './cells.ts';
import { BUILD, IMPATIENT, KID } from './tuning.ts';
import { approach, clamp, fade, wrap } from './util.ts';
import { modelOf, type World } from './world.ts';

const SILLY: Block[] = ['pink', 'purple', 'yellow', 'orange', 'green', 'blue', 'red'];

/** Deals a new figure's blocks into cubes: the same number of cubes and (to within one per cube) blocks each. */
export function dealCubes(w: World): void {
  const model = modelOf(w), { state, rng } = w;
  const perKid = BUILD.cubesPerKid[state.index], n = perKid * 2;
  const colours = emptyCells(w).map((i) => model.voxels[i].block).sort();
  const own = new Set(colours), silly = SILLY.filter((b) => !own.has(b));
  const cubes = Array.from({ length: n }, (_, i) => {
    const part = colours.slice(Math.round((i * colours.length) / n), Math.round(((i + 1) * colours.length) / n));
    const block = part[Math.floor(part.length / 2)] ?? 'white';
    return { block: silly.length && rng() < BUILD.silly ? silly[Math.floor(rng() * silly.length)] : block, count: part.length, bonus: false };
  });
  // Largest first, one each in turn, so neither child gets more.
  const sorted = shuffled(cubes, rng).sort((a, b) => b.count - a.count);
  for (const kid of KIDS) {
    w.queue[kid] = shuffled(sorted.filter((_, i) => i % 2 === ((Math.floor(i / 2) % 2) ^ kid)), rng).map((c) => ({ ...c, kid }));
    w.spawnIn[kid] = BUILD.spawnFirst;
    w.patience[kid] = w.near[kid] = 0;
    Object.assign(state.kids[kid], { left: perKid, carrying: -1, target: -1 });
  }
  state.cubes = [];
  state.flights = [];
  w.fall.clear();
  w.stripes = 0;
}

const mine = (w: World, kid: KidIndex) => w.state.cubes.filter((c) => c.kid === kid);

function spawn(w: World, kid: KidIndex, dt: number): void {
  const { state, rng } = w, queue = w.queue[kid], k = state.kids[kid];
  w.spawnIn[kid] -= dt;
  if (w.spawnIn[kid] > 0) return;
  const lying = mine(w, kid);
  const done = queue.length === 0 && k.left === 0;
  if (done ? !w.here[kid + 1] || lying.length >= 2 : lying.length >= BUILD.onFloor || !queue.length) return;
  const next = queue.shift() ?? { kid, block: SILLY[Math.floor(rng() * SILLY.length)], count: BUILD.bonusCount, bonus: true };
  // A free spot on the child's own half, away from the turntable.
  let x = 0, z = 0;
  for (let i = 0; i < 12; i++) {
    const a = 0.12 + rng() * 1.25, r = TABLE_R + 4.6 + rng() * 3.5;
    x = clamp(Math.sin(a) * r, 1.5, FLOOR.maxX - 1) * (kid ? 1 : -1);
    z = clamp(Math.cos(a) * r, FLOOR.minZ + 1, FLOOR.maxZ - 1);
    if (Math.hypot(x, z) > TABLE_R + KID.reach + 0.8 && state.cubes.every((c) => Math.hypot(c.x - x, c.z - z) > 2.2)) break;
  }
  const cube: Cube = { id: w.nextId++, ...next, x, y: BUILD.fallFrom, z, state: 'falling', wiggle: 0 };
  state.cubes.push(cube);
  w.fall.set(cube.id, { v: 0 });
  w.spawnIn[kid] = queue.length > BUILD.cubesPerKid[state.index] - 2 ? BUILD.spawnSoon : BUILD.spawnEvery;
}

function moveCubes(w: World, dt: number): void {
  for (const c of w.state.cubes) {
    const f = w.fall.get(c.id)!;
    if (c.state === 'falling') {
      f.v += BUILD.gravity * dt;
      c.y -= f.v * dt;
      if (c.y <= 0) {
        c.y = 0;
        c.state = 'rest';
        w.events.push({ type: 'cubeLand', kid: c.kid, x: c.x, z: c.z, block: c.block });
      }
    } else if (c.state === 'hop' && f.hop) {
      const h = f.hop;
      h.t = Math.min(1, h.t + dt / KID.callTime);
      c.x = h.x0 + (h.x1 - h.x0) * h.t;
      c.z = h.z0 + (h.z1 - h.z0) * h.t;
      c.y = Math.sin(h.t * Math.PI) * 1.8;
      if (h.t >= 1) { c.y = 0; c.state = 'rest'; }
    }
  }
}

function deliver(w: World, cube: Cube, own: boolean): void {
  const k = w.state.kids[cube.kid];
  w.state.cubes = w.state.cubes.filter((c) => c !== cube);
  w.fall.delete(cube.id);
  if (k.carrying === cube.id) k.carrying = -1;
  if (!cube.bonus) k.left--;
  w.alone[cube.kid] = own ? 0 : w.alone[cube.kid] + 1;
  if (own) k.cheer = 1;
  w.patience[cube.kid] = 0;
  burst(w, cube.kid, cube, own);
}

export function moveKid(w: World, kid: KidIndex, dt: number): void {
  const k = w.state.kids[kid], i = w.inputs[kid + 1];
  const push = Math.min(1, Math.hypot(i.x, i.y)), len = Math.hypot(i.x, i.y) || 1;
  k.vx = approach(k.vx, (i.x / len) * push * KID.speed * (i.pace ?? 1), KID.accel * dt);
  k.vz = approach(k.vz, (i.y / len) * push * KID.speed * (i.pace ?? 1), KID.accel * dt);
  k.x = clamp(k.x + k.vx * dt, FLOOR.minX, FLOOR.maxX);
  k.z = clamp(k.z + k.vz * dt, FLOOR.minZ, FLOOR.maxZ);
  const r = Math.hypot(k.x, k.z), min = TABLE_R + KID.radius;
  if (r < min) { k.x *= min / (r || 1); k.z = r ? k.z * (min / r) : min; }
  if (k.z < FLOOR.minZ) { k.z = FLOOR.minZ; k.x = Math.sign(k.x) * Math.max(Math.abs(k.x), Math.sqrt(min * min - k.z * k.z)); }
  if (Math.hypot(k.vx, k.vz) > 0.5) k.facing += wrap(Math.atan2(k.vx, k.vz) - k.facing) * Math.min(1, dt * 14);
  if (k.hop > 0 || w.hopV[kid] > 0) {
    w.hopV[kid] -= KID.hopGravity * dt;
    k.hop = Math.max(0, k.hop + w.hopV[kid] * dt);
    if (k.hop === 0) w.hopV[kid] = 0;
  }
  k.cheer = fade(k.cheer, dt, 1.2);
}
export function hopKid(w: World, kid: KidIndex): void {
  if (w.state.kids[kid].hop === 0) w.hopV[kid] = KID.hopSpeed;
}

function pressA(w: World, kid: KidIndex, held: Cube | undefined, target: Cube | undefined): void {
  const k = w.state.kids[kid];
  w.alone[kid] = 0;
  if (held) return deliver(w, held, true);
  if (target) return grab(w, target);
  const far = mine(w, kid).filter((c) => c.state === 'rest')
    .sort((a, b) => Math.hypot(a.x - k.x, a.z - k.z) - Math.hypot(b.x - k.x, b.z - k.z))[0];
  hopKid(w, kid);
  if (!far) { w.events.push({ type: 'hop', kid }); return; }
  const d = Math.hypot(k.x - far.x, k.z - far.z), step = Math.min(KID.callStep, d - 1.2) / d;
  far.state = 'hop';
  w.fall.get(far.id)!.hop = { x0: far.x, z0: far.z, x1: far.x + (k.x - far.x) * step, z1: far.z + (k.z - far.z) * step, t: 0 };
  w.patience[kid] = 0;
  w.events.push({ type: 'call', kid, id: far.id });
}
function grab(w: World, cube: Cube): void {
  cube.state = 'held';
  cube.wiggle = 0;
  w.state.kids[cube.kid].carrying = cube.id;
  w.patience[cube.kid] = w.near[cube.kid] = 0;
  w.events.push({ type: 'grab', kid: cube.kid });
}

export function updateWorkshop(w: World, dt: number): void {
  const { state } = w;
  moveCubes(w, dt);
  for (const kid of KIDS) {
    const k = state.kids[kid];
    spawn(w, kid, dt);
    moveKid(w, kid, dt);
    const own = mine(w, kid), held = own.find((c) => c.id === k.carrying);
    const dist = (c: Cube) => Math.hypot(c.x - k.x, c.z - k.z);
    const target = !held && k.present
      ? own.filter((c) => c.state === 'rest' && dist(c) < KID.grab).sort((a, b) => dist(a) - dist(b))[0] : undefined;
    k.target = target?.id ?? -1;
    if (w.inputs[kid + 1].aPressed) pressA(w, kid, held, target);
    else if (target && dist(target) < KID.autoGrab) {
      w.near[kid] += dt;
      if (w.near[kid] > KID.autoGrabTime) grab(w, target);
    } else w.near[kid] = 0;

    const carried = state.cubes.find((c) => c.id === k.carrying);
    w.patience[kid] += dt;
    if (carried) {
      Object.assign(carried, { x: k.x, y: k.hop + 2.1, z: k.z });
      if (Math.hypot(k.x, k.z) < TABLE_R + KID.reach || w.patience[kid] > KID.carryLimit) deliver(w, carried, true);
    } else jumpAlone(w, kid);
  }
}

/** A cube nobody comes for jumps to the figure by itself. */
function jumpAlone(w: World, kid: KidIndex): void {
  const waiting = mine(w, kid).filter((c) => c.state === 'rest' && !c.bonus)[0];
  const limit = !w.here[kid + 1] ? IMPATIENT.absent : w.alone[kid] >= IMPATIENT.idleAfter ? IMPATIENT.idle : IMPATIENT.busy;
  for (const c of mine(w, kid)) c.wiggle = c === waiting ? clamp((w.patience[kid] - limit + IMPATIENT.wiggle) / IMPATIENT.wiggle, 0, 1) : 0;
  if (waiting && w.patience[kid] >= limit) deliver(w, waiting, false);
}
