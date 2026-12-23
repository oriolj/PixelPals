import { KIDS, type Thing } from '../contract.ts';
import { openGate } from './ball.ts';
import { GATE, STARS } from './tuning.ts';
import { thingsBetween, type World } from './world.ts';

export function breakWall(w: World, wall: Extract<Thing, { type: 'wall' }>): void {
  if (wall.broken) return;
  wall.broken = true;
  w.lean = 0;
  w.state.stars += STARS.wall;
  w.events.push({ type: 'wallBreak', s: wall.s, x: wall.x });
}

/** Bells ring when their kid is near; a gate swings open once both have rung. */
export function stepGates(w: World, dt: number): void {
  const { ball, sleds, things } = w.state;
  for (const t of thingsBetween(things, ball.s - 8, ball.s + 30)) {
    if (t.type !== 'gate') continue;
    if (t.open > 0) {
      t.open = Math.min(1, t.open + dt / GATE.openTime);
      continue;
    }
    for (const kid of KIDS) {
      if (t.rung[kid]) continue;
      const sled = sleds[kid], away = t.s - sled.s;
      const near = sled.present
        ? Math.abs(sled.x - t.bellX[kid]) < GATE.bellReach && away < GATE.bellAhead
        : t.s - ball.s < GATE.autoBell;
      if (!near) continue;
      t.rung[kid] = true;
      w.events.push({ type: 'bell', kid, s: t.s, x: t.bellX[kid] });
    }
    if (t.rung[0] && t.rung[1]) openGate(w, t);
  }
}
