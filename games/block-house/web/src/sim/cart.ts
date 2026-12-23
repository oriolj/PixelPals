/** The grown-up by day: a heavy cart with a crane that brings the big pieces. */
import { YARD, type SeatInput } from '../contract.ts';
import * as T from './tuning.ts';
import { clamp, dist, turn } from './util.ts';
import { emit, keepIn, minZ, pieces, placeCells, progress, type World } from './world.ts';

const PIECES = ['piece0', 'piece1', 'piece2'] as const;

export function nextPiece(w: World, piece: number): void {
  const { s } = w, c = s.crane;
  const last = piece >= pieces(w);
  c.piece = last ? 3 : piece;
  c.ready = c.holding = c.aiming = false;
  c.sway = 0; c.misses = 0; c.tolerance = T.TOLERANCE;
  w.grownup.swayV = 0;
  if (last) return;
  const build = s.phase === 'build', left = (piece + s.round + s.seed) % 2 === 0;
  c.depot = { x: (left ? -1 : 1) * (build ? 2 : 3.6), z: 7.9 };
  // In front of the place where the piece goes.
  const cells = w.todo[PIECES[piece]].map((i) => (build ? s.creature : s.house).plan[i]);
  const middle = cells.reduce((sum, p) => sum + p.x + 0.5, 0) / Math.max(1, cells.length);
  c.dock = { x: build ? 0 : clamp(middle, -7, 7), z: minZ(w) + 0.9 };
}

export function stepCart(w: World, input: SeatInput, dt: number): void {
  const { s } = w, g = s.grownup, c = s.crane, m = w.grownup;
  g.actionTime += dt;
  m.wait -= dt;
  if (!c.ready && c.piece < pieces(w) && progress(w) >= T.PIECE_READY[c.piece] && s.phaseTime > 1) {
    c.ready = true;
    emit(w, { type: 'pieceReady', piece: c.piece });
  }
  const top = c.aiming ? 0 : c.holding ? T.CART_LOADED : T.CART_SPEED;
  const grip = Math.min(1, T.CART_GRIP * (c.aiming ? 4 : 1) * dt);
  const ax = (input.x * top - g.vx) * grip, az = (input.y * top - g.vz) * grip;
  g.vx += ax; g.vz += az;
  g.x += g.vx * dt; g.z += g.vz * dt;
  const px = g.x, pz = g.z;
  keepIn(w, g, 1);
  if (g.x !== px || g.z !== pz) { // a tree or the fence: a soft bump, sliding along it
    const d = Math.hypot(g.x - px, g.z - pz) || 1, ux = (g.x - px) / d, uz = (g.z - pz) / d;
    const into = Math.min(0, g.vx * ux + g.vz * uz);
    g.vx -= into * ux * 1.3; g.vz -= into * uz * 1.3;
  }
  g.speed = Math.hypot(g.vx, g.vz);
  if (g.speed > 0.4) g.facing = turn(g.facing, Math.atan2(g.vx, g.vz), 5 * dt);

  if (c.aiming) {
    m.aim += dt;
    c.sway = Math.sin(m.aim * T.SWAY_RATE + 1.2);
  } else if (c.holding) { // it swings with the driving
    m.swayV += (-9 * c.sway - 1.1 * m.swayV) * dt - (ax * 0.9);
    c.sway = clamp(c.sway + m.swayV * dt, -1, 1);
    if (dist(g, c.dock) < T.DOCK_R && g.speed < T.DOCK_SPEED) {
      c.aiming = true;
      m.aim = 0; m.wait = 0.35;
      emit(w, { type: 'dock' });
    }
  }
  if (!input.aPressed) return;
  if (c.aiming) {
    if (m.wait > 0) return;
    if (Math.abs(c.sway) <= c.tolerance) return dropPiece(w, 'grownup');
    c.misses++;
    c.tolerance = Math.min(1, c.tolerance + T.TOLERANCE_STEP);
    m.wait = 0.6;
    emit(w, { type: 'dropMiss', sway: c.sway });
  } else if (c.ready && !c.holding && dist(g, c.depot) < T.HOOK_R && g.speed < T.HOOK_SPEED) {
    c.holding = true;
    emit(w, { type: 'hook' });
  } else emit(w, { type: 'honk', seat: 0 });
}

export function dropPiece(w: World, by: 'grownup' | 'rush'): void {
  const { s } = w, c = s.crane, piece = c.piece;
  emit(w, { type: 'dropFit', piece });
  placeCells(w, w.todo[PIECES[piece]], by, { x: c.dock.x, y: s.phase === 'build' ? 9 : 14, z: s.phase === 'build' ? 3 : -4 });
  nextPiece(w, piece + 1);
}

export function parkCart(w: World): void {
  const g = w.s.grownup;
  g.vx = g.vz = g.speed = 0;
  g.x = clamp(g.x, YARD.minX, YARD.maxX);
}
