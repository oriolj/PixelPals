export const clamp = (v: number, lo: number, hi: number): number => Math.min(hi, Math.max(lo, v));
export const approach = (v: number, to: number, step: number): number => (v < to ? Math.min(to, v + step) : Math.max(to, v - step));
/** The angle as -PI..PI. */
export const wrap = (a: number): number => a - Math.PI * 2 * Math.round(a / (Math.PI * 2));
/** Fades 1 -> 0 in about `seconds`. */
export const fade = (v: number, dt: number, seconds: number): number => Math.max(0, v - dt / seconds);
