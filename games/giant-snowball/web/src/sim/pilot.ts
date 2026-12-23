import type { GameState } from '../contract.ts';
import { clampBallX } from './ball.ts';
import { BALL } from './tuning.ts';
import { clamp } from './util.ts';
import { thingsBetween } from './world.ts';

/** Steers the ball for the bot, and for a run without a grown-up. Returns stick x. */
export function steerBall(state: GameState): number {
  const { ball, things } = state;
  let best = ball.x, bestScore = -Infinity;
  const ahead = [...thingsBetween(things, ball.s + 1, ball.s + 24)];
  for (let x = -8; x <= 8; x += 1) {
    const goal = clampBallX(x, ball.r);
    let score = -Math.abs(goal - ball.x) * 0.06;
    for (const t of ahead) {
      const away = t.s - ball.s, weight = 1 / (4 + away);
      // Where the ball will be when it gets there, if it heads for x now.
      const at = ball.x + clamp(goal - ball.x, -away * 0.45, away * 0.45);
      if (t.type === 'snow' && !t.taken) {
        if (Math.abs(t.x - at) < ball.r * 0.75) score += 6 * weight * t.r;
      } else if (t.type === 'tree' || t.type === 'rock') {
        const gap = Math.abs(t.x - at) - ball.r * BALL.contact - t.r;
        if (gap < 0.5) score -= (gap < 0 ? 26 : 9) * weight;
      }
    }
    if (score > bestScore) { bestScore = score; best = goal; }
  }
  return clamp((best - ball.x) * 0.7 - ball.vx * 0.12, -1, 1);
}
