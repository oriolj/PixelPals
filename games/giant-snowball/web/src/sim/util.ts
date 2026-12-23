export const clamp = (n: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, n));
export const sideOf = (n: number, fallback: number) => (n === 0 ? fallback : Math.sign(n));
/** Move `from` towards `to` by at most `max`. */
export const approach = (from: number, to: number, max: number) => from + clamp(to - from, -max, max);
/** Frame-size independent easing factor for a rate in 1/s. */
export const ease = (rate: number, dt: number) => 1 - Math.exp(-rate * dt);
export function smooth(t: number): number {
  const c = clamp(t, 0, 1);
  return c * c * (3 - 2 * c);
}
