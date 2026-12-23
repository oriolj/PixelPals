export const clamp = (v: number, a: number, b: number): number => Math.max(a, Math.min(b, v));
export const lerp = (a: number, b: number, t: number): number => a + (b - a) * t;
export const approach = (v: number, to: number, step: number): number => (v < to ? Math.min(to, v + step) : Math.max(to, v - step));
/** Turns an angle towards another the short way round. */
export function turn(from: number, to: number, share: number): number {
  const d = Math.atan2(Math.sin(to - from), Math.cos(to - from));
  return from + d * share;
}
