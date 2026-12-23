import type { Animal } from '../contract.ts';
import { approach, turn } from './util.ts';
import { groundAt, heightOf, homeIsland, type World } from './world.ts';

const SPACING = 4;        // trail points between two sheep
const TRAIL = 0.4;        // metres between trail points

/** Four sheep graze on their island, then trot behind the cart all the way to the party. */
export function stepAnimals(w: World, dt: number): void {
  const { state: s } = w, sheepIsland = s.layout.islands[1], behind = s.cart.grownup;
  const last = w.trail[w.trail.length - 1];
  if (s.cart.mode !== 'fall' && s.cart.mode !== 'cloud' && s.phase !== 'party'
    && (!last || Math.hypot(behind.x - last.x, behind.y - last.y, behind.z - last.z) > TRAIL)) {
    w.trail.push({ x: behind.x, y: behind.y, z: behind.z });
    if (w.trail.length > 80) w.trail.shift();
  }
  w.sheepCall ||= s.leg > 1 || (s.leg === 1 && s.cart.x > sheepIsland.x1 - 2);
  s.animals.forEach((a, i) => {
    a.hop = approach(a.hop, 0, dt * 2);
    if (s.phase === 'party') {
      const isle = homeIsland(s), angle = s.phaseTime * 0.5 + (i * Math.PI) / 2;
      a.mode = 'dance';
      return walkTo(a, isle.cx + Math.sin(angle) * 6.5, isle.cz + Math.cos(angle) * 4.5, isle.top, 14, dt);
    }
    if (!w.sheepCall) {
      // Little walks between two spots.
      a.mode = a.hop > 0 ? 'hop' : 'graze';
      const beat = Math.sin(s.time * 0.35 + i * 1.9);
      const x = sheepIsland.cx + (i - 1.5) * 3 + beat * 1.2, z = sheepIsland.cz + (i % 2 ? 2.7 : -2.7) + Math.cos(s.time * 0.3 + i) * 0.6;
      return walkTo(a, x, z, sheepIsland.top, 1.2, dt);
    }
    a.mode = 'follow';
    const p = w.trail[Math.max(0, w.trail.length - 1 - (i + 1) * SPACING)];
    if (!p) return;
    const g = s.phase === 'slide' || s.cart.mode === 'fly' ? null : groundAt(w, p.x, p.z);
    walkTo(a, p.x, p.z, g ? heightOf(w, g, p.x) : p.y, s.phase === 'slide' ? 30 : 6.5, dt);
  });
}
function walkTo(a: Animal, x: number, z: number, y: number, speed: number, dt: number): void {
  const dx = x - a.x, dz = z - a.z, d = Math.hypot(dx, dz);
  const step = Math.min(d * (1 - Math.exp(-6 * dt)), speed * dt);
  a.speed = dt > 0 ? step / dt : 0;
  if (d > 0.02) {
    a.x += (dx / d) * step;
    a.z += (dz / d) * step;
    if (a.speed > 0.3) a.face = turn(a.face, Math.atan2(dx, dz), 1 - Math.exp(-8 * dt));
  }
  a.y += (y - a.y) * (1 - Math.exp(-14 * dt));
}
