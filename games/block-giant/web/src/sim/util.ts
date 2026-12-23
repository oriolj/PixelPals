export const clamp = (n: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, n));
/** Move `from` towards `to` by at most `max`. */
export const approach = (from: number, to: number, max: number) => from + clamp(to - from, -max, max);
/** Frame-size independent easing factor for a rate in 1/s. */
export const ease = (rate: number, dt: number) => 1 - Math.exp(-rate * dt);
/** -1 for the blue kid's side, 1 for the orange one's. */
export const sideOf = (kid: number) => (kid === 0 ? -1 : 1);
