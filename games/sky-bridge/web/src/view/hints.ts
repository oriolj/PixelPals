/** What a child can do now: a bouncing arrow over the target, or a small one at their feet that shows the way. */
import { SEAT_COLORS } from '@shared/blocks/index.ts';
import { KIDS, breath, type GameState } from '../contract.ts';
import type { Paint } from './paint.ts';

export function drawHints(s: GameState, p: Paint, time: number): void {
  for (const i of KIDS) {
    const k = s.kids[i], h = k.hint, color = SEAT_COLORS[i + 1];
    if (!k.present || !h) continue;
    if (h.near) {
      const bob = Math.abs(Math.sin(time * 4.5 + i)) * 0.35, y = h.y + 0.55 + bob, twin = s.kids[1 - i].hint;
      const side = twin?.near && Math.hypot(twin.x - h.x, twin.z - h.z) < 1.1 ? (i ? 0.62 : -0.62) : 0;
      // an arrow of three steps, dark behind so it reads on snow and on clouds
      for (const [c, grow, back] of [['#1d2a4a', 0.13, -0.12], [color, 0, 0]] as const) {
        const glow = c === color ? 0.65 : 0;
        [0.28, 0.66, 1.04].forEach((w, j) => p.box.add(c, h.x + side, y + j * 0.2, h.z + back, w + grow, 0.2 + grow, 0.2, 0, 0, 0, glow));
        p.box.add(c, h.x + side, y + 0.78, h.z + back, 0.42 + grow, 0.56 + grow, 0.2, 0, 0, 0, glow);
      }
    } else if (k.mode === 'walk' && !k.air) {
      const a = Math.atan2(h.x - k.x, h.z - k.z), r = 1.15 + Math.sin(time * 6) * 0.1, y = k.y + 0.09 + (s.leg === 4 && s.dragon.mode === 'asleep' ? Math.abs(breath(s.time, k.x)) * 0.1 : 0);
      if (Math.hypot(h.x - k.x, h.z - k.z) < 1.4) continue;
      const sn = Math.sin(a), cs = Math.cos(a);
      for (const [c, grow, dy] of [['#1d2a4a', 0.1, 0], [color, 0, 0.06]] as const) for (const d of [-1, 1]) {
        const lx = d * 0.27, lz = r;
        p.box.add(c, k.x + lx * cs + lz * sn, y + dy, k.z - lx * sn + lz * cs, 0.28 + grow, 0.08, 0.85 + grow, 0, a - d * 0.75, 0, c === color ? 0.7 : 0);
      }
    }
  }
}
