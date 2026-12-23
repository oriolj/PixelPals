export const clamp = (v: number, lo: number, hi: number): number => Math.max(lo, Math.min(hi, v));
/** NaN and infinities from a broken pad count as nothing. */
export const sane = (v: number): number => (Number.isFinite(v) ? clamp(v, -1, 1) : 0);
export const dist = (a: { x: number; z: number }, b: { x: number; z: number }): number => Math.hypot(a.x - b.x, a.z - b.z);
export const fade = (v: number, dt: number, seconds: number): number => Math.max(0, v - dt / seconds);
export function nearest<T extends { x: number; z: number }>(from: { x: number; z: number }, list: Iterable<T>): T | null {
  let best: T | null = null, d = Infinity;
  for (const t of list) { const e = dist(from, t); if (e < d) { d = e; best = t; } }
  return best;
}
/** Turns towards an angle the short way. */
export function turn(from: number, to: number, amount: number): number {
  const d = Math.atan2(Math.sin(to - from), Math.cos(to - from));
  return from + d * Math.min(1, amount);
}
