/** Plays all three seats, for demos, covers and tests. No randomness: it reads the state. */
import type { GameState, Inputs, Present, SeatInput } from '../contract.ts';

export function botInputs(s: GameState, present: Present = s.present): Inputs {
  const m = s.mecha, tick = Math.round((s.time + s.partyTime) * 60);
  const still: SeatInput = { x: 0, y: 0, a: false, aPressed: false, bPressed: false };
  const toward = (x: number, z: number, fx: number, fz: number) => {
    const dx = x - fx, dz = z - fz, l = Math.hypot(dx, dz) || 1;
    return { x: dx / l, y: dz / l, l };
  };
  // The driver: the fattest building that is not too far, preferring what lies north.
  let goal = { x: 106, z: 90 }, best = 0;
  for (const st of s.structures) {
    if (st.kind === 'deck' || st.alive < 60) continue;
    const x = (st.x0 + st.x1) / 2, z = (st.z0 + st.z1) / 2;
    const v = (st.alive / (120 + (x - m.x) ** 2 + (z - m.z) ** 2)) * (z < m.z ? 1.6 : 1);
    if (v > best) { best = v; goal = { x, z }; }
  }
  const d = toward(goal.x, goal.z, m.x, m.z);
  // It stops to admire its work, as people do.
  const beat = tick % 600;
  const driver: SeatInput = beat > 340
    ? { ...still, bPressed: beat === 430, aPressed: beat === 520 }
    : { x: d.x * 0.7, y: d.y * 0.7, a: false, aPressed: tick % 210 === 30, bPressed: tick % 1230 === 100 };
  const kid = (n: 0 | 1): SeatInput => {
    const w = s.weapons[n], side = n ? 1 : -1, k = Math.floor((tick + n * 90) / 120);
    const c = toward(m.x + side * (8 + (k % 3) * 6), m.z - 8 - ((k * 7) % 22), w.cx, w.cz);
    return { x: c.l > 3 ? c.x : 0, y: c.l > 3 ? c.y : 0, a: tick % 300 < 170, aPressed: tick % 90 === n * 45, bPressed: false };
  };
  return [present[0] ? driver : null, present[1] ? kid(0) : null, present[2] ? kid(1) : null];
}
