/** Nodes, loose blocks, and the children who mine, carry and place. */
import { safePace } from '@shared/blocks/pace.ts';
import { CARRY_MAX, KIDS, type Block, type Kid, type KidIndex, type MineNode, type SeatInput } from '../contract.ts';
import { shuffled } from '@shared/rng.ts';
import { bump, layCushion, target } from './night.ts';
import * as T from './tuning.ts';
import { clamp, dist, fade, nearest, turn } from './util.ts';
import { act, deliver, emit, keepIn, minZ, type World } from './world.ts';

/** Places for a child's five nodes, on the right side; the left one is its mirror, so both walk the same. */
const SLOTS = [[7.4, 1.8], [5, 2.6], [7.3, 4.2], [5, 5.2], [7.4, 6.6], [5.4, 7.6]] as const;
const ORE: readonly (readonly Block[])[] = [['wood', 'stone'], ['brick', 'coal'], ['gold', 'diamond']];

export function growNodes(w: World): void {
  const { s, rng } = w;
  s.nodes = [];
  s.loose = [];
  const add = (kind: MineNode['kind'], x: number, z: number, r: number, kid: MineNode['kid'], block: Block, need: number): void => {
    s.nodes.push({ id: w.nextId++, kind, x, z, r, kid, block, hits: 0, need, shake: 0, gone: false });
  };
  if (s.phase === 'build') {
    // Blue builds the front, which is on the right, so blue's crates are there too.
    for (const [x, z] of [[4.8, 7.4], [7.3, 5.6], [7.3, 8]]) for (const kid of KIDS) add('crate', kid ? -x : x, z, 0.8, kid, kid ? 'orange' : 'blue', 4);
    return;
  }
  const slots = shuffled(SLOTS, rng).slice(0, 5);
  slots.forEach(([x, z], i) => {
    const tree = i % 2 === 0, jx = rng() * 0.3 - 0.15, jz = rng() * 0.3 - 0.15;
    for (const kid of KIDS) add(tree ? 'tree' : 'rock', (kid ? 1 : -1) * (x + jx), z + jz, tree ? 0.7 : 0.9, kid, tree ? 'wood' : ORE[s.round][1], tree ? 4 : 5);
  });
  add('boulder', 0, 5, 1.4, 2, (['gold', 'ruby', 'emerald'] as const)[s.round], 8);
}

function burst(w: World, n: MineNode): void {
  n.gone = true;
  emit(w, { type: 'burst', kind: n.kind, block: n.block, x: n.x, z: n.z });
  const owners: KidIndex[] = n.kid === 2 ? [0, 0, 0, 1, 1, 1] : [n.kid, n.kid, n.kid];
  for (const [i, kid] of owners.entries()) {
    const a = n.kid === 2 ? (kid ? 0 : Math.PI) + (i % 3 - 1) * 0.6 : (i / owners.length) * Math.PI * 2 + w.rng();
    w.s.loose.push({ id: w.nextId++, block: n.block, kid, x: n.x, y: 1, z: n.z, vx: Math.cos(a) * 2.6, vy: 6 + w.rng(), vz: Math.sin(a) * 2.2, age: 0 });
  }
}

export function hitNode(w: World, n: MineNode, who: KidIndex | 'wolf'): void {
  let together = false;
  if (n.kind === 'boulder' && who !== 'wolf') {
    w.kids[who].lastBoulderHit = w.s.time;
    together = w.s.time - w.kids[1 - who].lastBoulderHit < T.TOGETHER;
  }
  n.hits = Math.min(n.need, n.hits + (together ? 2 : 1));
  n.shake = 1;
  emit(w, { type: 'hit', who, node: n.id, kind: n.kind, block: n.block, x: n.x, z: n.z, together });
  if (n.hits >= n.need) burst(w, n);
}

export function stepLoose(w: World, dt: number): void {
  for (const n of w.s.nodes) n.shake = fade(n.shake, dt, 0.35);
  for (const l of w.s.loose) {
    l.age += dt;
    l.vy -= T.GRAVITY * dt;
    l.y += l.vy * dt;
    if (l.y < 0) { l.y = 0; l.vy = l.vy < -2 ? -l.vy * 0.4 : 0; l.vx *= 0.5; l.vz *= 0.5; }
    if (l.y === 0 && l.vy === 0) l.vx = l.vz = 0;
    l.x += l.vx * dt; l.z += l.vz * dt;
    keepIn(w, l, 0.3);
  }
}

export const nearSite = (w: World, p: { x: number; z: number }): boolean =>
  p.z < minZ(w) + 1.5 && Math.abs(p.x) < (w.s.phase === 'build' ? 7 : 8.5);

const ownNodes = (w: World, i: KidIndex): MineNode[] => {
  const mine = w.s.nodes.filter((n) => !n.gone && n.kid === i);
  return mine.length ? mine : w.s.nodes.filter((n) => !n.gone && n.kid === 2);
};

function hintFor(w: World, i: KidIndex): Kid['hint'] {
  const { s } = w, k = s.kids[i];
  if (s.phase === 'night') { // each towards another visitor, when there are two
    const other = i ? s.kids[0].hint : null;
    const v = target(w, k, Infinity, other) ?? target(w, k, Infinity);
    return v && { x: v.x, z: v.z };
  }
  if ((s.phase !== 'day' && s.phase !== 'build') || s.complete) return null;
  const home = { x: clamp(k.x, -6, 6), z: minZ(w) + 0.6 };
  if (k.carry.length >= CARRY_MAX) return home;
  const loose = nearest(k, s.loose.filter((l) => l.kid === i));
  if (loose) return { x: loose.x, z: loose.z };
  if (k.carry.length) return home;
  const node = nearest(k, ownNodes(w, i));
  return node && { x: node.x, z: node.z };
}

export function stepKid(w: World, i: KidIndex, input: SeatInput, dt: number): void {
  const { s } = w, k = s.kids[i], m = w.kids[i];
  k.actionTime += dt;
  m.cooldown -= dt; m.repeat -= dt; m.placeIn -= dt;
  k.hint = hintFor(w, i);

  // Moving.
  const push = Math.hypot(input.x, input.y);
  const laughing = k.action === 'laugh';
  const fast = T.KID_SPEED * safePace(input.pace);
  let wantX = input.x * fast, wantZ = input.y * fast;
  if (laughing) { wantX *= 0.35; wantZ *= 0.35; }
  if (k.y > 0 && push < 0.2) { wantX = m.dirX; wantZ = m.dirZ; }
  const grip = Math.min(1, T.KID_GRIP * dt);
  const vx = k.speed * Math.sin(k.facing), vz = k.speed * Math.cos(k.facing);
  const nx = vx + (wantX - vx) * grip, nz = vz + (wantZ - vz) * grip;
  k.speed = Math.hypot(nx, nz);
  if (k.speed < 0.05) k.speed = 0; else k.facing = Math.atan2(nx, nz);
  k.x += nx * dt; k.z += nz * dt;
  if (k.action === 'hop' || k.y > 0) {
    k.y = Math.max(0, T.HOP_V * k.actionTime - (T.GRAVITY / 2) * k.actionTime ** 2);
    if (k.y === 0 && k.actionTime > 0.1) { act(k, 'walk'); }
  }
  // The cart and the other child nudge softly; nobody is ever stuck behind them.
  const g = s.grownup, d = dist(k, g);
  if (g.mode === 'cart' && d < 1.7 && d > 1e-4) { k.x += ((k.x - g.x) / d) * (1.7 - d); k.z += ((k.z - g.z) / d) * (1.7 - d); }
  const o = s.kids[1 - i], e = dist(k, o);
  if (o.present && e < 0.8 && k.speed < 1) { const dir = e > 1e-4 ? (k.x - o.x) / e : i ? 1 : -1; k.x += dir * (0.8 - e) * 0.5; } // walking, they pass each other
  keepIn(w, k, 0.35);

  if ((k.action === 'mine' || k.action === 'bump') && k.actionTime > T.SWING) act(k, 'walk');
  if (laughing && k.actionTime > T.TICKLE_TIME) act(k, 'walk');
  if (s.complete) { if (k.y === 0 && k.action !== 'cheer') act(k, 'cheer'); }
  else if (k.action === 'cheer') act(k, 'walk');

  // Picking up and placing need no button.
  for (const l of s.loose) {
    if (l.kid !== i || l.age < 0.35 || k.carry.length >= CARRY_MAX) continue;
    const r = dist(k, l);
    if (r < T.PICK_R) {
      k.carry.push(l.block);
      l.age = -1; // taken
      emit(w, { type: 'pickup', kid: i, block: l.block, x: l.x, y: l.y, z: l.z, count: k.carry.length });
    } else if (r < T.MAGNET_R) { l.x += ((k.x - l.x) / r) * 5 * dt; l.z += ((k.z - l.z) / r) * 5 * dt; }
  }
  s.loose = s.loose.filter((l) => l.age >= 0);
  if (k.carry.length && m.placeIn <= 0 && (s.phase === 'day' || s.phase === 'build') && nearSite(w, k)) {
    m.placeIn = T.PLACE_GAP;
    k.carry.pop();
    deliver(w, i, i, { x: k.x, y: 2.2 + k.carry.length * 0.6, z: k.z });
  }

  // A: the obvious nearest thing. A press always answers; holding keeps going.
  if (input.aPressed || (input.a && m.repeat <= 0)) {
    if (input.aPressed ? m.cooldown <= 0.12 || k.action === 'laugh' : m.cooldown <= 0) pressA(w, i, push);
  }
}

function pressA(w: World, i: KidIndex, push: number): void {
  const { s } = w, k = s.kids[i], m = w.kids[i];
  m.cooldown = T.SWING;
  m.repeat = T.HOLD_REPEAT;
  if (!s.complete && (s.phase === 'day' || s.phase === 'build')) {
    const near = s.nodes.filter((n) => !n.gone && dist(k, n) < n.r + T.REACH);
    // Their own first; helping a friend is fine too, the blocks still belong to the friend.
    const n = k.y === 0 || k.actionTime > 0.2 ? nearest(k, near.filter((n) => n.kid === i)) ?? nearest(k, near.filter((n) => n.kid === 2)) ?? (k.hint ? null : nearest(k, near)) : null;
    if (n && !(k.carry.length >= CARRY_MAX && n.kid === i)) {
      k.facing = turn(k.facing, Math.atan2(n.x - k.x, n.z - k.z), 1);
      k.speed = 0; k.y = 0;
      act(k, 'mine');
      return hitNode(w, n, i);
    }
  }
  if (s.phase === 'night' && !s.complete) {
    const v = target(w, k, T.BUMP_R);
    if (v) {
      k.facing = Math.atan2(v.x - k.x, v.z - k.z);
      k.y = 0;
      act(k, 'bump');
      return bump(w, v, i);
    }
    const far = target(w, k, Infinity);
    // With the stick held they are on their way: leave a cushion. Without it, hop towards the visitor.
    if (push > 0.2 || !far) { if (layCushion(w, i)) return void act(k, 'bump'); }
  }
  const sheep = nearest(k, s.sheep);
  if (sheep && dist(k, sheep) < 1.6 && sheep.bounce < 0.3) {
    sheep.bounce = 1;
    emit(w, { type: 'baa', x: sheep.x, z: sheep.z });
  }
  if (k.y > 0) return;
  act(k, 'hop');
  k.y = 0.01;
  const h = k.hint, d = h ? dist(k, h) : 0;
  const go = h && d > 0.6 ? T.HOP_FORWARD / d : 0;
  m.dirX = go ? (h!.x - k.x) * go : 0;
  m.dirZ = go ? (h!.z - k.z) * go : 0;
  emit(w, { type: 'hop', kid: i });
}

/** A child who goes away leaves their blocks on the grass, for the wolf. */
export function dropCarried(w: World, i: KidIndex): void {
  const k = w.s.kids[i];
  k.hint = null;
  for (const block of k.carry.splice(0)) putDown(w, i, block, k);
}
export function putDown(w: World, kid: KidIndex, block: Block, at: { x: number; z: number }): void {
  w.s.loose.push({ id: w.nextId++, block, kid, x: at.x, y: 1.5, z: at.z, vx: w.rng() * 2 - 1, vy: 3, vz: w.rng(), age: 0 });
}

/** Clears the yard once the day's building stands. */
export function clearYard(w: World): void {
  for (const n of w.s.nodes) n.gone = true;
  w.s.loose = [];
  for (const k of w.s.kids) k.carry = [];
}
