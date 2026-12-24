/** The wolf, who fetches forgotten blocks and works for missing children, and two sheep. */
import { CARRY_MAX, KIDS, YARD, type Loose, type MineNode } from '../contract.ts';
import * as T from './tuning.ts';
import { clamp, dist, fade, nearest, turn } from './util.ts';
import { deliver, emit, keepIn, loads, minZ, type World } from './world.ts';
import { hitNode, putDown } from './yard.ts';

/** Each tick, in every phase: is the wolf in the game? Switched off it comes only while a child is missing,
 *  because nobody else can do that child's share, and it leaves the blocks of the others alone. */
export function callWolf(w: World): void {
  const { wolf } = w.s, m = w.wolf;
  if (w.helper) return;
  const missing = KIDS.find((k) => !w.held[k + 1]);
  if (m.bag > 0 && w.held[m.kid + 1]) { // that child is back: their blocks lie on the grass again
    for (; m.bag > 0; m.bag--) putDown(w, m.kid, wolf.carry!, wolf);
    wolf.carry = null;
  }
  if (missing !== undefined && !wolf.here) Object.assign(wolf, { x: missing ? YARD.maxX : YARD.minX, z: 4, speed: 0, happy: 0 }); // from the side
  wolf.here = missing !== undefined;
}

export function stepWolf(w: World, dt: number): void {
  const { s } = w, wolf = s.wolf, m = w.wolf;
  if (!wolf.here) return;
  wolf.happy = fade(wolf.happy, dt, 1);
  m.hitIn -= dt; m.placeIn -= dt;
  const working = (s.phase === 'day' || s.phase === 'build') && !s.complete;
  let goal: { x: number; z: number } = { x: 2.6, z: minZ(w) + 0.7 };
  let near = 0.4;

  if (!working) { m.bag = 0; wolf.carry = null; }
  else {
    const missing = KIDS.filter((k) => !w.held[k + 1] && s.kids[k].delivered + s.kids[k].carry.length < loads(w));
    const loose: Loose | null = m.bag >= CARRY_MAX ? null
      : nearest(wolf, s.loose.filter((l) => (w.helper || !w.held[l.kid + 1]) && l.age > (missing.includes(l.kid) ? 0.5 : T.FORGOTTEN) && (m.bag === 0 || l.kid === m.kid)));
    const nodes = m.bag > 0 ? [] : s.nodes.filter((n) => !n.gone && missing.some((k) => n.kid === k || (n.kid === 2 && !s.nodes.some((o) => !o.gone && o.kid === k))));
    const node: MineNode | null = loose ? null : nearest(wolf, nodes);
    if (loose) {
      goal = loose;
      if (dist(wolf, loose) < 0.9) {
        s.loose.splice(s.loose.indexOf(loose), 1);
        m.kid = loose.kid; m.bag++;
        wolf.carry = loose.block; wolf.carryKid = loose.kid;
        wolf.happy = 1;
        emit(w, { type: 'wolfFetch', x: wolf.x, z: wolf.z });
      }
    } else if (m.bag > 0) {
      goal = { x: clamp(wolf.x, -6, 6), z: minZ(w) + 0.5 };
      if (dist(wolf, goal) < 0.9 && m.placeIn <= 0) {
        m.placeIn = T.PLACE_GAP;
        m.bag--;
        deliver(w, m.kid, 'wolf', { x: wolf.x, y: 1.2, z: wolf.z });
        if (m.bag === 0) { wolf.carry = null; wolf.happy = 1; }
      }
    } else if (node) {
      goal = node; near = node.r + 0.9;
      if (dist(wolf, node) < near + 0.2 && m.hitIn <= 0) { m.hitIn = 0.5; hitNode(w, node, 'wolf'); }
    }
  }
  const d = dist(wolf, goal);
  const want = d > near ? Math.min(T.WOLF_SPEED * (working ? 1 : 0.5), (d - near) * 6 + 0.6) : 0;
  wolf.speed += (want - wolf.speed) * Math.min(1, 10 * dt);
  if (d > near) {
    // A little to the side, so a rock in the way is walked round.
    wolf.facing = turn(wolf.facing, Math.atan2(goal.x - wolf.x, goal.z - wolf.z) + 0.25 * Math.sin(s.time * 1.7), 10 * dt);
    wolf.x += Math.sin(wolf.facing) * wolf.speed * dt;
    wolf.z += Math.cos(wolf.facing) * wolf.speed * dt;
  }
  keepIn(w, wolf, 0.3);
  wolf.y = wolf.happy > 0 ? Math.abs(Math.sin(wolf.happy * Math.PI * 2)) * 0.5 : 0;
}

export function stepSheep(w: World, dt: number): void {
  for (const e of w.s.sheep) {
    e.bounce = fade(e.bounce, dt, 0.8);
    e.y = Math.sin(e.bounce * Math.PI) * 1.2;
    const wander = Math.sin(w.s.time * 0.31 + e.id * 2.4);
    e.speed = e.bounce > 0 ? 3 : wander > 0.45 ? 0.8 : 0;
    e.facing += Math.sin(w.s.time * 0.8 + e.id) * dt * 0.8;
    e.x += Math.sin(e.facing) * e.speed * dt; e.z += Math.cos(e.facing) * e.speed * dt;
    const x = e.x, z = e.z;
    keepIn(w, e, 0.6);
    if (x !== e.x || z !== e.z) e.facing = turn(e.facing, Math.atan2(-e.x, YARD.maxZ / 2 - e.z), 4 * dt);
  }
}
