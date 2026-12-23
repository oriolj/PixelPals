/** Night: visitors in pyjamas, the grown-up's lamp and lanterns, cushions. */
import { safePace } from '@shared/blocks/pace.ts';
import { LAMP_R, LANTERN_R, YARD, type KidIndex, type SeatInput, type Visitor, type Walker } from '../contract.ts';
import * as T from './tuning.ts';
import { clamp, dist, fade, nearest, turn } from './util.ts';
import { act, emit, keepIn, type World } from './world.ts';

const DOOR = { x: 0, z: YARD.minZ };
const COLORS = [['blue', 'white', 'purple'], ['orange', 'yellow', 'pink']] as const;

export function startNight(w: World): void {
  const { s } = w;
  s.visitors = []; s.cushions = []; s.guests = 0;
  s.lanterns = [[-7.4, 2.8], [-3.6, 7], [3.6, 7], [7.4, 2.8]].map(([x, z], id) => ({ id, x, z, fuel: 0.35 + 0.2 * w.rng() }));
  w.spawned = 0; w.spawnIn = 2;
}
const count = (w: World): number => T.VISITORS[Math.min(w.s.round, 1)];
const upAndAbout = (v: Visitor): boolean => v.mode === 'walk' || v.mode === 'dance' || v.mode === 'tickle';
export const nightOver = (w: World): boolean =>
  w.spawned >= count(w) && w.s.visitors.every((v) => v.mode === 'guest' || v.mode === 'home');

/** The nearest visitor a child can bounce. */
export function target(w: World, from: { x: number; z: number }, reach: number, but: { x: number; z: number } | null = null): Visitor | null {
  const v = nearest(from, w.s.visitors.filter((v) => upAndAbout(v) && !(but && dist(v, but) < 0.3)));
  return v && dist(from, v) <= reach ? v : null;
}
function mode(v: Visitor, m: Visitor['mode']): void { v.mode = m; v.modeTime = 0; }

export function bump(w: World, v: Visitor, kid: KidIndex | -1, cushion = false): void {
  v.bounces++;
  // Away from the door, whatever the direction of the bump.
  const a = Math.atan2(v.x - DOOR.x, v.z - DOOR.z + 0.5);
  v.facing = a;
  mode(v, 'fly');
  emit(w, { type: 'bounce', kid, x: v.x, z: v.z, cushion });
}

export function layCushion(w: World, kid: KidIndex): boolean {
  const { s } = w, k = s.kids[kid];
  if (s.cushions.some((c) => dist(c, k) < 1.3)) return false;
  const mine = s.cushions.filter((c) => c.kid === kid);
  if (mine.length >= T.CUSHIONS) s.cushions.splice(s.cushions.indexOf(mine[0]), 1);
  const id = w.nextId++;
  s.cushions.push({ id, kid, x: k.x, z: k.z, block: COLORS[kid][id % 3], squash: 1 });
  emit(w, { type: 'cushion', kid, x: k.x, z: k.z });
  return true;
}

export function stepLamp(w: World, input: SeatInput, dt: number): void {
  const { s } = w, g = s.grownup, m = w.grownup;
  g.actionTime += dt;
  g.flash = Math.max(0, g.flash - dt);
  m.flashIn -= dt;
  const slow = (g.action === 'laugh' ? 0.35 : 1) * safePace(input.pace), grip = Math.min(1, 10 * dt);
  g.vx += (input.x * T.LAMP_SPEED * slow - g.vx) * grip;
  g.vz += (input.y * T.LAMP_SPEED * slow - g.vz) * grip;
  g.x += g.vx * dt; g.z += g.vz * dt;
  keepIn(w, g, 0.4);
  g.speed = Math.hypot(g.vx, g.vz);
  if (g.speed < 0.05) g.speed = 0; else g.facing = Math.atan2(g.vx, g.vz);
  if (g.action === 'laugh' && g.actionTime > T.TICKLE_TIME) act(g, 'walk');
  if (!input.aPressed) return;
  const l = nearest(g, s.lanterns);
  if (l && l.fuel < 0.85 && dist(g, l) < T.LIGHT_R) {
    l.fuel = 1;
    emit(w, { type: 'light', lantern: l.id });
  } else if (m.flashIn <= 0) {
    m.flashIn = T.FLASH_GAP;
    g.flash = T.FLASH_TIME;
    emit(w, { type: 'flash', x: g.x, z: g.z });
    for (const v of s.visitors) if (v.mode === 'walk' && dist(v, g) < LAMP_R + 1.5) mode(v, 'dance');
  } else emit(w, { type: 'honk', seat: 0 });
}

function lit(w: World, v: Visitor): boolean {
  const g = w.s.grownup;
  return dist(v, g) < LAMP_R || w.s.lanterns.some((l) => l.fuel > 0 && dist(v, l) < LANTERN_R * Math.sqrt(l.fuel));
}

export function stepVisitors(w: World, dt: number): void {
  const { s, rng } = w;
  for (const l of s.lanterns) l.fuel = fade(l.fuel, dt, T.LANTERN_TIME);
  for (const c of s.cushions) c.squash = fade(c.squash, dt, 0.4);
  w.spawnIn -= dt;
  if (w.spawned < count(w) && w.spawnIn <= 0) {
    // One from each side in turn, so both children get the same.
    const right = (w.spawned + s.round) % 2 === 0, x = (right ? 1 : -1) * YARD.maxX, z = 2.5 + rng() * 5;
    s.visitors.push({ id: w.nextId++, x, y: 0, z, facing: right ? -Math.PI / 2 : Math.PI / 2, speed: 0, mode: 'walk', modeTime: 0, spin: 0, bounces: 0, look: w.spawned % 6 });
    w.spawned++;
    w.spawnIn = 23 / count(w);
    emit(w, { type: 'visitor', x, z });
  }
  for (const v of s.visitors) stepVisitor(w, v, dt);
}

function stepVisitor(w: World, v: Visitor, dt: number): void {
  const { s } = w;
  v.modeTime += dt;
  const was = v.speed;
  v.speed = 0;
  switch (v.mode) {
    case 'walk': {
      const d = dist(v, DOOR);
      v.speed = T.VISITOR_SPEED * (lit(w, v) ? T.IN_LIGHT : 1) * (0.7 + 0.3 * Math.sin(v.modeTime * 6 + v.id)); // a waddle
      const a = Math.atan2(DOOR.x - v.x, DOOR.z - v.z) + 0.35 * Math.sin(v.modeTime * 0.9 + v.id);
      v.facing = turn(v.facing, a, 4 * dt);
      v.x += Math.sin(v.facing) * v.speed * dt;
      v.z = clamp(v.z + Math.cos(v.facing) * v.speed * dt, YARD.minZ, YARD.maxZ);
      if (d < 0.9) return mode(v, 'enter');
      const cushion = s.cushions.find((c) => dist(c, v) < 0.75);
      if (cushion && v.modeTime > 0.3) {
        cushion.squash = 1;
        return bump(w, v, cushion.kid, true);
      }
      return tickle(w, v);
    }
    case 'dance': if (v.modeTime > T.DANCE_TIME) mode(v, 'walk'); return;
    case 'tickle': if (v.modeTime > T.TICKLE_TIME) mode(v, 'walk'); return;
    case 'fly': {
      const k = Math.min(1, v.modeTime / T.FLY_TIME);
      v.x = clamp(v.x + (Math.sin(v.facing) * T.FLY_FAR * dt) / T.FLY_TIME, YARD.minX, YARD.maxX);
      v.z = clamp(v.z + (Math.cos(v.facing) * T.FLY_FAR * dt) / T.FLY_TIME, YARD.minZ, YARD.maxZ);
      v.y = 4 * T.FLY_HIGH * k * (1 - k);
      v.spin = k * Math.PI * 2;
      if (k < 1) return;
      v.y = v.spin = 0;
      if (v.bounces < 2) return mode(v, 'walk');
      emit(w, { type: 'home', x: v.x, z: v.z });
      return mode(v, 'home');
    }
    case 'enter':
      v.facing = Math.PI;
      v.speed = was > 0.5 ? was : 1.6;
      v.x += -v.x * 5 * dt;
      v.z -= v.speed * dt;
      if (v.modeTime > 0.8) letIn(w, v);
  }
}
export function letIn(w: World, v: Visitor): void {
  mode(v, 'guest');
  v.y = v.spin = 0;
  w.s.guests++;
  emit(w, { type: 'enter', guests: w.s.guests });
}

function tickle(w: World, v: Visitor): void {
  const { s } = w;
  const people: [Walker, { tickled: number }, 0 | 1 | 2][] = [[s.grownup, w.grownup, 0], [s.kids[0], w.kids[0], 1], [s.kids[1], w.kids[1], 2]];
  for (const [p, m, seat] of people) {
    if (!p.present || p.y > 0.3 || p.action === 'bump' || s.time < m.tickled || dist(p, v) > T.TICKLE_R) continue;
    m.tickled = s.time + T.TICKLE_GAP;
    act(p, 'laugh');
    mode(v, 'tickle');
    v.facing = Math.atan2(p.x - v.x, p.z - v.z);
    emit(w, { type: 'tickle', seat, x: p.x, z: p.z });
    return;
  }
}
