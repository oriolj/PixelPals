/** The building place: two rows of crates, the crane, and everything that says "put it here". */
import { SEAT_COLORS, type BlockSwarm } from '@shared/blocks/index.ts';
import { CRANE, KIDS, PIECES, SOCKETS, STYLES, type GameState, type KidIndex } from '../contract.ts';
import { folk, type Boxes } from './boxes.ts';
import { styleBlock } from './rig.ts';

export const HANG_Z = 4.5;             // pieces hang in front of the giant, where everybody sees them
const CRATE_Z = 8.6, STEP = 1.95, MID = 8.2;
export const crateX = (kid: KidIndex, along: number): number => (kid ? MID : -MID) + along * STEP * 2;
export const BUILDER_Z = 6.5, BUILDER_Y = 1.7; // on a step behind the crates, so the crates never hide them
const BOOM_Y = 24.5;
export const trolleyY = BOOM_Y + 0.9;

/** The centre of the piece on the hook. */
export function hanging(s: GameState): { x: number; y: number; z: number } {
  const c = s.crane;
  const up = c.bounce >= 0 ? Math.abs(Math.sin(Math.min(1, c.bounce / 0.7) * Math.PI)) * 2.2 : 0;
  return { x: c.x + Math.sin(c.swing) * CRANE.cable, y: c.y - Math.cos(c.swing) * CRANE.cable + up, z: HANG_Z };
}

export function drawWorkshop(s: GameState, swarm: BlockSwarm, solid: Boxes, glow: Boxes, time: number, busy: boolean): void {
  for (const kid of KIDS) {
    const b = s.builders[kid], color = SEAT_COLORS[kid + 1];
    STYLES.forEach((style, i) => {
      const x = crateX(kid, -1 + i / 2), on = busy && b.crate === i;
      solid.add('#8a5a34', x, 0.45, CRATE_Z, 1.65, 0.9, 1.5);
      solid.add(on ? color : '#b98550', x, 0.92, CRATE_Z, 1.78, 0.16, 1.62);
      const lift = on ? 0.55 + Math.sin(time * 7) * 0.14 : 0;
      swarm.add(styleBlock(style, 0), x, 1.45 + lift, CRATE_Z, on ? 1.25 : 1.05, 0, on ? time * 1.4 : 0.2, 0, on ? 0.12 : 0);
      if (on) glow.ring(color, x, 0.06, CRATE_Z, 1.1, 0.16);
    });
  }
  for (const side of [-1, 1]) {
    solid.add('#a9744a', side * MID, BUILDER_Y / 2, BUILDER_Z - 0.1, 10, BUILDER_Y, 1.7);
    const x = side * 14.2;
    solid.add('#e8b83a', x, BOOM_Y / 2, HANG_Z, 0.9, BOOM_Y, 0.9);
    solid.add('#5a6072', x, 0.4, HANG_Z, 2.6, 0.8, 2.6);
  }
  solid.add('#e8b83a', 0, BOOM_Y, HANG_Z, 29.3, 0.8, 0.9);
  for (let i = -6; i <= 6; i++) solid.add('#5a6072', i * 2, BOOM_Y, HANG_Z + 0.47, 0.35, 0.82, 0.04, 0, 0, 0.6);
  if (busy) {
    const c = s.crane, at = hanging(s);
    solid.add('#5a6072', c.x, BOOM_Y + 0.6, HANG_Z, 2.6, 0.5, 2);
    solid.add('#3b3d49', c.x, (BOOM_Y + c.y) / 2, HANG_Z, 0.16, Math.max(0.1, BOOM_Y - c.y), 0.16);
    glow.add(SEAT_COLORS[0], c.x, c.y, HANG_Z, 0.7, 0.7, 0.7, 0, 0, Math.PI / 4);
    const piece = PIECES[c.piece];
    if (piece) {
      const top = piece === 'heart' ? 1.4 : piece === 'head' ? 2.7 : 3;
      const dx = at.x - c.x, dy = at.y + top - c.y;
      if (dy < 0) solid.add('#3b3d49', (c.x + at.x) / 2, c.y + dy / 2, HANG_Z, 0.14, Math.hypot(dx, dy), 0.14, 0, 0, Math.atan2(dx, -dy));
      const goal = SOCKETS[piece], near = Math.hypot(at.x - goal.x, at.y - goal.y) < 1.3;
      const half = piece === 'heart' ? 1.7 : piece === 'head' ? 3 : 2.2;
      glow.ring(near ? '#ffffff' : SEAT_COLORS[0], goal.x, goal.y, HANG_Z, half + Math.sin(time * 6) * 0.15, near ? 0.36 : 0.22, true);
    }
  }
  for (let i = 0; i < 6; i++) folk(solid, i, (i % 2 ? 1 : -1) * (17.6 + (i % 3) * 1.1), 0, 3 + i * 1.3, i % 2 ? -0.7 : 0.7, time, s.crane.fitted < 1.6 ? 1 : 0);
}
