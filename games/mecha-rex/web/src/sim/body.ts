/** Where the mecha is solid: upright cylinders, tail included. Nothing standing may be inside them. */
import { MECHA_SCALE as S, TAIL_NODES, type Mecha } from '../contract.ts';

export interface Volume { x: number; z: number; r: number; y0: number; y1: number }
export const TAIL_STEP = 1.9 * S;

export function bodyVolumes(m: Mecha): Volume[] {
  const sin = Math.sin(m.face), cos = Math.cos(m.face);
  const out: Volume[] = [];
  /** side = to its left, ahead = forward, in the mecha's own (unscaled) units. */
  const add = (side: number, ahead: number, r: number, y0: number, y1: number) =>
    out.push({ x: m.x + (side * cos + ahead * sin) * S, z: m.z + (-side * sin + ahead * cos) * S, r: r * S, y0: Math.floor(y0 * S), y1: Math.ceil(y1 * S) - 1 });
  add(0, -0.2, 3.9, 0, 11.5);                 // hips, chest and legs
  add(0, 4, 3.3, 0, 15);                      // head
  add(0, 6.8, 1.9, 0, 13.5);                  // snout and jaw
  for (const side of [-1, 1]) {
    add(side * 4.4, -0.5, 2.3, 8, 13.5);      // shoulder seats
    add(side * 6, -0.4, 2.1, 8, 11.5);          // rack and dish
    add(side * 3.4, 1.8, 1.4, 4, 9);          // arms
  }
  for (let i = 0; i < TAIL_NODES - 1; i++) {
    const x = (m.tail[i * 2] + m.tail[i * 2 + 2]) / 2, z = (m.tail[i * 2 + 1] + m.tail[i * 2 + 3]) / 2;
    const w = 3.2 - i * 0.5;
    out.push({ x, z, r: (w / 2 + 0.6) * S, y0: 0, y1: Math.ceil((5.6 - i * 0.55 + w * 0.6 + 0.6) * S) });
  }
  return out;
}

/** The hip end stays on the mecha; the rest follows it like a skipping rope, slowly straightening. */
export function moveTail(m: Mecha, dt: number, stiff: boolean): void {
  const sin = Math.sin(m.face), cos = Math.cos(m.face), t = m.tail;
  t[0] = m.x - sin * 2.8 * S; t[1] = m.z - cos * 2.8 * S;
  const k = stiff ? 1 : Math.min(1, dt * (m.speed > 0.2 ? 1.4 : 0.9));
  for (let i = 1; i < TAIL_NODES; i++) {
    const px = t[i * 2 - 2], pz = t[i * 2 - 1];
    let x = t[i * 2] + (px - sin * TAIL_STEP - t[i * 2]) * k, z = t[i * 2 + 1] + (pz - cos * TAIL_STEP - t[i * 2 + 1]) * k;
    const dx = x - px, dz = z - pz, l = Math.hypot(dx, dz);
    if (l < 1e-6) { x = px - sin * TAIL_STEP; z = pz - cos * TAIL_STEP; }
    else { x = px + (dx / l) * TAIL_STEP; z = pz + (dz / l) * TAIL_STEP; }
    t[i * 2] = x; t[i * 2 + 1] = z;
  }
}
