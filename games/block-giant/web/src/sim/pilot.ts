import { CRANE, LAMP_REACH, PIECES, SOCKETS, type Crane, type GameState, type Lamp } from '../contract.ts';
import { clamp } from './util.ts';

/** Shared by the game (for an empty seat) and the bot. */

export const pieceAt = (c: Crane) => ({ x: c.x + Math.sin(c.swing) * CRANE.cable, y: c.y - Math.cos(c.swing) * CRANE.cable });
export const socketOf = (c: Crane) => SOCKETS[PIECES[Math.min(c.piece, PIECES.length - 1)]];
export function missBy(c: Crane): number {
  const piece = pieceAt(c), socket = socketOf(c);
  return Math.hypot(piece.x - socket.x, piece.y - socket.y);
}
/** The stick (y down) that brings the hook over the socket. */
export function craneStick(c: Crane): { x: number; y: number } {
  const socket = socketOf(c);
  return { x: clamp((socket.x - c.x) * 0.9, -1, 1), y: clamp((c.y - socket.y - CRANE.cable) * 0.9, -1, 1) };
}

/** The lamp the hands could light now. */
export const lampInReach = (s: GameState): Lamp | undefined =>
  s.lamps.find((l) => l.lit < 0 && s.giant.s >= l.s - LAMP_REACH && s.giant.s <= l.s);
