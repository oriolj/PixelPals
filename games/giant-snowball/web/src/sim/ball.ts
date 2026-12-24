import { BALL_R_MAX, BALL_R_MIN, BALL_R_START, HALF_WIDTH, ROUND_LENGTH, type SeatInput, type Thing } from '../contract.ts';
import { breakWall } from './obstacles.ts';
import { BALL, GATE, STARS, TURBO } from './tuning.ts';
import { approach, clamp, ease, sideOf } from './util.ts';
import { thingsBetween, type World } from './world.ts';

type Obstacle = Extract<Thing, { type: 'tree' | 'rock' }>;

export function stepBall(w: World, input: SeatInput, dt: number): void {
  const { ball, round, phaseTime } = w.state;
  ball.bump = Math.max(0, ball.bump - dt * 2.5);
  ball.heave = Math.max(0, ball.heave - dt * BALL.heaveFade);
  ball.heaveCooldown = Math.max(0, ball.heaveCooldown - dt);
  if (input.aPressed && ball.heaveCooldown === 0) {
    ball.heave = 1;
    ball.heaveCooldown = BALL.heaveCooldown;
    ball.vs += BALL.heaveBurst;
    w.events.push({ type: 'heave' });
  }

  const cruise = BALL.cruise + round * BALL.roundGain + BALL.cruiseGain * clamp(ball.s / ROUND_LENGTH, 0, 1);
  const lean = input.y < 0 ? -input.y * BALL.leanFast : -input.y * BALL.leanSlow;
  ball.turbo = Math.max(0, ball.turbo - dt / TURBO.seconds);
  const boost = TURBO.extra * clamp(ball.turbo * 2, 0, 1);
  const wanted = BALL.startSpeed + (cruise + lean - BALL.startSpeed) * clamp(phaseTime / BALL.easeIn, 0, 1) + boost;
  ball.vs = approach(ball.vs, wanted, (ball.vs < wanted ? BALL.accel : BALL.brake) * dt);
  const rate = BALL.sideRate / (1 + BALL.sideHeavy * Math.max(0, ball.r - BALL_R_START));
  ball.vx += (input.x * BALL.sideSpeed - ball.vx) * ease(rate, dt);

  const before = ball.s;
  ball.s += ball.vs * dt;
  ball.x += ball.vx * dt;
  touchObstacles(w);
  touchBarriers(w, dt);
  touchEdges(w);
  const rolled = Math.max(0, ball.s - before);
  ball.roll += rolled;
  grow(w, rolled * BALL.rollGain);
  swallowSnow(w);
  touchTurbo(w);
}

function touchTurbo(w: World): void {
  const { ball, things } = w.state;
  if (ball.turbo > 0.3) return;
  for (const t of thingsBetween(things, ball.s - TURBO.halfLength, ball.s + TURBO.halfLength)) {
    if (t.type !== 'turbo' || Math.abs(t.x - ball.x) > TURBO.halfWidth + ball.r * 0.4) continue;
    ball.turbo = 1;
    ball.vs += TURBO.burst;
    w.events.push({ type: 'turbo', who: 'ball', s: t.s, x: t.x });
    return;
  }
}

export function clampBallX(x: number, r: number): number {
  const limit = HALF_WIDTH - r - BALL.edgeGap;
  return clamp(x, -limit, limit);
}

/** Grows the area, so a big ball gains less per heap than a small one. */
function grow(w: World, area: number): void {
  const { ball } = w.state;
  ball.r = clamp(Math.sqrt(ball.r * ball.r + area), BALL_R_MIN, BALL_R_MAX);
}

function swallowSnow(w: World): void {
  const { ball, things } = w.state;
  for (const t of thingsBetween(things, ball.s - 4, ball.s + 4)) {
    if (t.type !== 'snow' || t.taken) continue;
    if (Math.hypot(t.s - ball.s, t.x - ball.x) > ball.r * 0.8 + t.r * 0.8) continue;
    t.taken = true;
    w.state.heaps++;
    grow(w, t.r * BALL.snowGain);
    w.events.push({ type: 'snow', s: t.s, x: t.x, r: t.r });
  }
}

function touchObstacles(w: World): void {
  const { ball, things, time } = w.state;
  for (const t of thingsBetween(things, ball.s - 5, ball.s + 5)) {
    if (t.type !== 'tree' && t.type !== 'rock') continue;
    const reach = ball.r * BALL.contact + t.r;
    const ds = ball.s - t.s, dx = ball.x - t.x, d = Math.hypot(ds, dx);
    if (d >= reach) continue;
    const first = w.contact.get(t.id);
    if (first === undefined) w.contact.set(t.id, time);
    else if (time - first > BALL.ghostAfter) continue; // never stuck behind a tree
    bounceOff(w, t, ds, dx, d, reach);
  }
}

function bounceOff(w: World, t: Obstacle, ds: number, dx: number, d: number, reach: number): void {
  const { ball, time } = w.state;
  const ns = d > 0 ? ds / d : -1, nx = d > 0 ? dx / d : 0;
  ball.s += ns * (reach - d);
  ball.x += nx * (reach - d);
  const into = -(ball.vs * ns + ball.vx * nx);
  if (into <= 0) return;
  const side = sideOf(dx, sideOf(-t.x, 1)); // a dead-centre hit goes towards the middle
  ball.vs += ns * into * (1 + BALL.bounce);
  ball.vx += nx * into * (1 + BALL.bounce);
  if (into < BALL.bumpSpeed || (t.hit >= 0 && time - t.hit < BALL.bumpAgain)) {
    ball.vx += side * 0.1; // keeps sliding round it
    return;
  }
  ball.vx += side * BALL.nudge;
  ball.bump = 1;
  t.hit = time;
  ball.r = Math.max(BALL_R_MIN, ball.r * BALL.shed);
  w.events.push({ type: 'bump', what: t.type, who: 'ball', s: t.s, x: t.x });
}

/** Ice walls and closed gates stop the ball for a moment, never longer. */
function touchBarriers(w: World, dt: number): void {
  const { ball, things } = w.state;
  const nose = ball.r * 0.9;
  for (const t of thingsBetween(things, ball.s - 0.5, ball.s + nose)) {
    if (t.s < ball.s && t.type !== 'gate') continue;
    if (t.type === 'wall' && !t.broken && Math.abs(ball.x - t.x) < t.halfWidth + ball.r * 0.5) {
      if (w.lean === 0) {
        ball.bump = 1;
        w.events.push({ type: 'bump', what: 'wall', who: 'ball', s: t.s, x: ball.x });
      }
      w.lean += dt;
      if (ball.heave > BALL.heaveBreaks || w.lean >= BALL.wallLean) {
        breakWall(w, t);
      } else {
        ball.s = t.s - nose;
        ball.vs = Math.min(ball.vs, 0.5);
      }
    } else if (t.type === 'gate' && t.open < GATE.passable) {
      ball.s = t.s - nose;
      ball.vs = Math.min(ball.vs, 0.5);
      w.gateWait += dt;
      if (w.gateWait >= GATE.wait && t.open === 0) openGate(w, t);
    }
  }
}

export function openGate(w: World, gate: Extract<Thing, { type: 'gate' }>): void {
  if (gate.open > 0) return;
  gate.open = 0.001; // obstacles.ts swings it the rest of the way
  w.gateWait = 0;
  w.state.stars += STARS.gate;
  w.events.push({ type: 'gateOpen', s: gate.s });
}

function touchEdges(w: World): void {
  const { ball, time } = w.state;
  const x = clampBallX(ball.x, ball.r);
  if (x === ball.x) return;
  if (Math.abs(ball.vx) > 3 && time - w.edgeBump > 1) {
    w.edgeBump = time;
    w.events.push({ type: 'bump', what: 'edge', who: 'ball', s: ball.s, x });
  }
  ball.x = x;
  ball.vx *= -0.35;
}
