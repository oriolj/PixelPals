/** Any number a game is handed as a pace, made safe: 1 (everybody) to 1.6 (Zippy). No three.js here: sims import it. */
export const safePace = (v: number | undefined): number => (v !== undefined && Number.isFinite(v) ? Math.min(1.6, Math.max(1, v)) : 1);
