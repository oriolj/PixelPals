/** Night lights: lanterns that burn down, the lamp's circle and flash, fireflies. The only real light is the kit's carried lamp. */
import { LAMP_R, LANTERN_R, type GameState } from '../contract.ts';
import { clamp, hash, type Draw } from './draw.ts';

export function drawNight(s: GameState, dark: number, draw: Draw): void {
  for (const l of s.lanterns) {
    const f = clamp(l.fuel), flick = 1 + Math.sin(s.time * 13 + l.id * 2) * 0.06 * f;
    draw.solid.add('#6d4a86', l.x, 0.12, l.z, 0.7, 0.24, 0.7);
    draw.solid.add('#8a63a8', l.x, 0.8, l.z, 0.2, 1.3, 0.2);
    draw.solid.add('#6d4a86', l.x, 1.42, l.z, 0.66, 0.12, 0.66);
    draw.solid.add('#6d4a86', l.x, 2.2, l.z, 0.76, 0.16, 0.76);
    draw.solid.add('#ffd84a', l.x, 2.36, l.z, 0.3, 0.18, 0.3);
    for (const dx of [-0.28, 0.28]) for (const dz of [-0.28, 0.28]) draw.solid.add('#8a63a8', l.x + dx, 1.8, l.z + dz, 0.07, 0.72, 0.07);
    if (f > 0.01) {
      const h = (0.12 + 0.5 * f) * flick, r = LANTERN_R * Math.sqrt(f);
      draw.bright.add('#ff9a3c', l.x, 1.5 + h / 2, l.z, 0.14 + 0.24 * f, h, 0.14 + 0.24 * f, 0, s.time * 2);
      draw.bright.add('#fff0a8', l.x, 1.5 + h * 0.35, l.z, 0.1 + 0.18 * f, h * 0.6, 0.12 + 0.28 * f, 0, s.time * 2);
      draw.light.add('#ff7a50', l.x, 0.05, l.z, r, 1, r, 0, 0, 0, dark * 0.17);
      draw.glow.add('#ffb060', l.x, 1.8, l.z + 0.4, 1.7 * flick, 1, 1.7 * flick, Math.PI / 2, 0, 0, dark * (0.25 + 0.5 * f));
    }
    if (f < 0.35) { // it wants the grown-up
      draw.ring.add('#ffd84a', l.x, 0.06, l.z, 1.1 * (1 + Math.sin(s.time * 5) * 0.12));
      draw.arrow.add('#ffd84a', l.x, 2.8 + Math.abs(Math.sin(s.time * 4)) * 0.4, l.z, 0.7);
    }
  }
  const g = s.grownup;
  if (s.phase === 'night') {
    const flash = clamp(g.flash / 0.6), r = LAMP_R + flash * 1.5;
    draw.light.add('#ff8a50', g.x, 0.055, g.z, r, 1, r, 0, 0, 0, dark * (0.09 + flash * 0.5));
    if (flash > 0) draw.ring.add('#fff6c8', g.x, 0.06, g.z, r * (1.15 - flash * 0.8));
  }
  if (dark > 0.3) for (let i = 0; i < 40; i++) {
    const a = s.time * (0.15 + hash(i, 1) * 0.2) + i * 9, on = clamp(Math.sin(s.time * 1.4 + i * 1.7) * 1.6);
    if (on <= 0) continue;
    const x = (hash(i, 2) - 0.5) * 44 + Math.sin(a) * 1.6, z = -20 + hash(i, 3) * 32 + Math.cos(a * 1.3) * 1.4, y = 0.8 + hash(i, 4) * 2.6 + Math.sin(a * 2) * 0.3;
    draw.bright.add('#e8ff8a', x, y, z, 0.09 * on * dark);
    draw.glow.add('#c8f060', x, y, z, 0.42, 1, 0.42, Math.PI / 2, 0, 0, on * dark * 0.6);
  }
}
