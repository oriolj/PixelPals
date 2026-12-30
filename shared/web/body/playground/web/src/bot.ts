/** Plays the playground for demos, captures and tests: reaches for bubbles, hops, and joins the giant bubble. */
import type { Face } from '../../../face.ts';
import type { Puppeteer } from '../../../scripted.ts';
import { laneX, type State } from './sim.ts';

/** What a face goes through: at rest, a smile, a laugh, surprise, cross, glum, a wink. Seconds each. */
const MOODS: readonly [number, Partial<Face>][] = [
  [2.5, {}], [2, { smile: 1 }], [1.6, { smile: 1, mouth: 0.8 }], [1.4, {}], [1.6, { brows: 1, mouth: 0.6 }], [1.2, {}], [1.6, { brows: -1 }], [1.6, { smile: -1, brows: 0.3 }], [1.2, { smile: 0.6 }], [0.6, { smile: 0.6, left: 1 }],
];
const ROUND = MOODS.reduce((sum, [long]) => sum + long, 0);
function mood(t: number): Partial<Face> {
  let at = t % ROUND;
  const [, face] = MOODS.find(([long]) => (at -= long) < 0)!, blink = t % 3.1 < 0.14;
  return blink ? { ...face, left: 1, right: 1 } : face;
}

/** Each hand shuts for a while, now and then, not both together. */
const fists = (t: number): { left: number; right: number } => ({ left: t % 3.4 < 1.3 ? 1 : 0, right: (t + 1.9) % 4.1 < 1.5 ? 1 : 0 });

export function botMove(state: State, lane: number, lanes: number, t: number): Puppeteer {
  const beat = (t + lane * 0.7) % 9;
  const known = { face: mood(t + lane * 4), fists: fists(t + lane) };
  if (t % 14 > 10.5) return { ...known, left: { x: -0.2, y: 0.95 }, right: { x: 0.2, y: 0.95 } };
  if (t % 28 > 20 && t % 28 < 23.4) return { fists: { left: 0, right: 0 }, left: { x: 0.33, y: 0.45 }, right: { x: 0.25, y: 1.1 } }; // a finger on the nose
  if (t % 28 > 24 && t % 28 < 25.2) return { bent: t % 56 > 28 ? -1 : 1 };
  const lift = beat > 6 && beat < 6.45 ? 0.55 * Math.sin(((beat - 6) / 0.45) * Math.PI) : 0;
  const move: Puppeteer = { ...known, lift, step: Math.sin(t * 0.8 + lane) * 0.4 };
  const x0 = laneX(lane, lanes) + move.step!, shoulders = 2.44;
  for (const [side, at] of [['left', -0.35], ['right', 0.35]] as const) {
    const target = state.bubbles.filter((b) => b.lane === lane && Math.sign(b.x - x0) === Math.sign(at)).sort((a, b) => a.id - b.id)[0];
    if (!target) continue;
    const dx = target.x - x0 - at, dy = target.y - shoulders, far = Math.max(1.15, Math.hypot(dx, dy));
    const reach = Math.min(1, target.age / 0.9); // the arm takes its time
    move[side] = { x: (dx / far) * reach, y: (dy / far) * reach - (1 - reach) };
  }
  return move;
}
