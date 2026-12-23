/** What the picture holds in the yard: all of it and the house front at work, the whole building when it is finished. */
import { YARD, type GameState } from '../contract.ts';
import { clamp, smooth } from './draw.ts';

interface Spot { x: number; y: number; z: number }
const FRONT = 4;             // how much of the house front shows while they work

/** The yard is small enough to fit whole, so the camera rests while people run about. */
export class Lens {
  static readonly pitch = 0.64;
  static readonly margin = 0.75;
  static readonly nearest = 10;
  private wide = 0;          // 0 at work .. 1 the whole building
  private lift = 0;          // 0 .. 1 the piece over its place is in the picture too

  yard(s: GameState, piece: Spot & { on: number }, roof: number, dt: number, snap: boolean): Spot[] {
    // Pulling back and coming closer: a soft start and a soft end.
    const slide = (now: number, on: boolean): number => (snap ? +on : clamp(now + (on ? dt / 2 : -dt / 2.6)));
    this.wide = slide(this.wide, s.complete && s.phase === 'day');
    this.lift = slide(this.lift, piece.on > 0.05);
    const wide = smooth(this.wide), lift = smooth(this.lift);
    // At work the roof leaves the picture; a finished day shows all of it.
    const y = FRONT + (Math.max(roof, FRONT) - FRONT) * wide, z = -5 * wide;
    const spots = [{ x: YARD.minX, y: 0, z: YARD.maxZ }, { x: YARD.maxX, y: 2.2, z: YARD.maxZ }, { x: YARD.minX, y: 2.2, z: YARD.maxZ }, { x: -3, y, z }, { x: 3, y, z }];
    if (lift > 0.01) spots.push({ x: piece.x * lift, y: FRONT + (piece.y - FRONT) * lift, z: piece.z * lift });
    return spots;
  }
}
