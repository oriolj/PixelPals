/** Plays the playground for demos, captures and tests: reaches for bubbles, hops, and joins the giant bubble. */
import type { Puppeteer } from '../../../scripted.ts';
import { laneX, type State } from './sim.ts';

export function botMove(state: State, lane: number, lanes: number, t: number): Puppeteer {
  const beat = (t + lane * 0.7) % 9;
  if (t % 14 > 10.5) return { left: { x: -0.2, y: 0.95 }, right: { x: 0.2, y: 0.95 } };
  const lift = beat > 6 && beat < 6.45 ? 0.55 * Math.sin(((beat - 6) / 0.45) * Math.PI) : 0;
  const move: Puppeteer = { lift, step: Math.sin(t * 0.8 + lane) * 0.4 };
  const x0 = laneX(lane, lanes) + move.step!, shoulders = 2.85;
  for (const [side, at] of [['left', -0.35], ['right', 0.35]] as const) {
    const target = state.bubbles.filter((b) => b.lane === lane && Math.sign(b.x - x0) === Math.sign(at)).sort((a, b) => a.id - b.id)[0];
    if (!target) continue;
    const dx = target.x - x0 - at, dy = target.y - shoulders, far = Math.max(1.15, Math.hypot(dx, dy));
    const reach = Math.min(1, target.age / 0.9); // the arm takes its time
    move[side] = { x: (dx / far) * reach, y: (dy / far) * reach - (1 - reach) };
  }
  return move;
}
