/** Plays any seat reasonably: demos, captures and tests. It reads the state only. */
import { TABLE_R, type BotInputs, type GameState, type KidIndex, type SeatInput } from '../contract.ts';
import { pilot } from './ride.ts';
import { CRANE, RIDE } from './tuning.ts';
import { clamp, wrap } from './util.ts';

const press = (on: boolean, x = 0, y = 0): SeatInput => ({ x, y, a: on, aPressed: on, startPressed: false });
/** True for one tick every `every` ticks. */
const beat = (s: GameState, every: number, offset = 0): boolean => (Math.round(s.phaseTime * 60) + offset) % every === 0;

function grownup(s: GameState): SeatInput {
  const c = s.crane;
  if (s.phase === 'build') {
    if (c.phase === 'hang' || c.phase === 'bring') {
      const off = wrap(c.yaw - s.turn);
      const ready = c.phase === 'hang' && c.time > 1.2 && Math.abs(off) < CRANE.perfectYaw * 0.8 && Math.abs(c.sway) < CRANE.perfectSway * 0.7;
      return press(ready, clamp(off * 1.8 - s.spin * 0.3, -1, 1));
    }
    return press(false, Math.sin(s.phaseTime * 0.45) > 0 ? 0.35 : -0.2);
  }
  if (s.phase === 'decorate') return { ...press(beat(s, 200, 60), Math.sin(s.phaseTime * 0.6) * 0.5), startPressed: s.phaseTime > 26 };
  if (s.phase === 'ride') {
    const go = pilot(s.ride);
    return press(go.jump && s.ride.h === 0, go.x);
  }
  if (s.phase === 'parade') return press(beat(s, 97));
  return press(beat(s, 80));
}

function child(s: GameState, kid: KidIndex): SeatInput {
  const k = s.kids[kid];
  if (s.phase === 'build') {
    // Straight to the nearest cube, then to the figure; round the turntable if it is in the way.
    const cube = s.cubes.filter((c) => c.kid === kid && c.state === 'rest')
      .sort((a, b) => Math.hypot(a.x - k.x, a.z - k.z) - Math.hypot(b.x - k.x, b.z - k.z))[0];
    const to = k.carrying >= 0 ? { x: 0, z: 0 } : cube;
    if (!to) return press(false);
    const dx = to.x - k.x, dz = to.z - k.z, d = Math.hypot(dx, dz) || 1;
    const grab = k.carrying < 0 && d < 2 && beat(s, 24, kid * 9);
    const pace = d < 1.4 ? 0 : 0.62;
    const r = Math.hypot(k.x, k.z), out = r < TABLE_R + 1.5 && k.carrying < 0 ? 0.6 : 0;
    return press(grab, (dx / d) * pace + (k.x / r) * out, (dz / d) * pace + (k.z / r) * out);
  }
  if (s.phase === 'decorate') {
    const t = s.phaseTime * 0.9 + kid * 2.4;
    return press(beat(s, 100, kid * 50), Math.sin(t) * 0.7, Math.cos(t * 1.3) * 0.7);
  }
  if (s.phase === 'ride') {
    const near = s.ride.things.some((t) => t.type === 'target' && t.kid === kid && t.hit < 0 && t.s - s.ride.s < RIDE.ahead * 0.55 && t.s > s.ride.s);
    return press((near && beat(s, 14, kid * 5)) || beat(s, 110, kid * 55), near ? (kid ? 0.7 : -0.7) : 0);
  }
  return press(beat(s, s.phase === 'parade' ? 58 : 70, kid * 29));
}

export const botInputs: BotInputs = (s, present) =>
  [present[0] ? grownup(s) : null, present[1] ? child(s, 0) : null, present[2] ? child(s, 1) : null];
