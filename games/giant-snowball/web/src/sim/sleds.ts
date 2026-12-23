import { KIDS, RAMP_HEIGHT, type KidIndex, type SeatInput, type Sled, type Thing } from '../contract.ts';
import { collect } from './bag.ts';
import { breakWall } from './obstacles.ts';
import { GATE, SLED, STARS, TURBO } from './tuning.ts';
import { approach, clamp, ease, sideOf, smooth } from './util.ts';
import { thingsBetween, type SledMemory, type World } from './world.ts';

type Ramp = Extract<Thing, { type: 'ramp' }>;

export function stepSleds(w: World, inputs: [SeatInput, SeatInput], dt: number): void {
  for (const kid of KIDS) {
    const sled = w.state.sleds[kid], memory = w.sleds[kid];
    sled.wobble = Math.max(0, sled.wobble - dt * 2);
    sled.turbo = Math.max(0, sled.turbo - dt / TURBO.seconds);
    steer(w, sled, memory, inputs[kid], kid, dt);
    follow(w, sled, memory, inputs[kid], dt);
    if (sled.present) {
      fly(w, kid, inputs[kid], dt);
      touchThings(w, kid, dt);
    }
  }
  separate(w, dt);
  for (const kid of KIDS) keepClearOfBall(w, w.state.sleds[kid], kid, dt);
  countTwinJump(w);
}

function steer(w: World, sled: Sled, m: SledMemory, input: SeatInput, kid: KidIndex, dt: number): void {
  const moving = Math.hypot(input.x, input.y) > 0.2 || input.a;
  m.idle = moving ? 0 : m.idle + dt;
  let wanted = input.x * SLED.sideSpeed;
  if (m.idle > SLED.homeAfter || !sled.present) {
    // Nobody is steering: drift back beside the ball, on the side the sled is on.
    const { ball } = w.state;
    const side = sideOf(sled.x - ball.x, kid === 0 ? -1 : 1);
    const home = clamp(ball.x + side * (ball.r + 2.4), -SLED.maxX, SLED.maxX);
    wanted = clamp((home - sled.x) * 2, -SLED.homeSpeed, SLED.homeSpeed);
  }
  sled.vx += (wanted - sled.vx) * ease(sled.airborne ? SLED.airRate : SLED.sideRate, dt);
  sled.x += sled.vx * dt;
}

/** The sled keeps up by itself: beside the ball, swinging round its nose to cross. */
function follow(w: World, sled: Sled, m: SledMemory, input: SeatInput, dt: number): void {
  const { ball } = w.state;
  const shift = input.y < 0 ? -input.y * SLED.shiftAhead : -input.y * SLED.shiftBehind;
  m.shift += (shift - m.shift) * ease(4, dt);
  const rest = SLED.beside + m.shift + TURBO.ahead * sled.turbo;
  const crossing = 1 - smooth((Math.abs(sled.x - ball.x) - ball.r * 0.6) / (ball.r * 0.6 + 1.5));
  const room = ball.r + SLED.noseGap;
  const around = rest >= 0 ? Math.max(rest, room) : Math.min(rest, -room);
  const target = ball.s + rest + (around - rest) * crossing;
  const pull = clamp((target - sled.s) * SLED.followRate, -SLED.followSpeed, SLED.followSpeed);
  // Relative to the ball, but a sled never slides uphill.
  sled.s = Math.max(sled.s, sled.s + (ball.vs + pull) * dt);
}

function fly(w: World, kid: KidIndex, input: SeatInput, dt: number): void {
  const sled = w.state.sleds[kid], m = w.sleds[kid];
  m.buffer = input.aPressed ? SLED.buffer : Math.max(0, m.buffer - dt);
  m.coyote = sled.airborne ? Math.max(0, m.coyote - dt) : SLED.coyote;
  const ramp = rampUnder(w, sled);
  if (ramp) m.ramp = ramp.id;

  if (!ramp && m.ramp >= 0) {
    // Just left a ramp: over the lip it launches, over the side it only drops.
    const left = w.state.things.find((t): t is Ramp => t.id === m.ramp && t.type === 'ramp');
    m.ramp = -1;
    if (left && sled.s > left.s + left.length && sled.h < SLED.rampCatch && !m.offRamp) {
      launch(w, kid, true);
      return;
    }
  }
  if (m.buffer > 0 && (!sled.airborne || (m.coyote > 0 && sled.vh <= 0))) {
    launch(w, kid, ramp !== null);
    return;
  }
  if (!sled.airborne) {
    const floor = ramp ? rampHeight(ramp, sled.s) : 0;
    if (floor < sled.h - 0.3) { sled.airborne = true; sled.vh = 0; } else sled.h = floor;
    if (!sled.airborne) return;
  }

  sled.vh -= SLED.gravity * dt;
  sled.h += sled.vh * dt;
  const floor = ramp ? rampHeight(ramp, sled.s) : 0;
  const left = (sled.vh + Math.sqrt(sled.vh * sled.vh + 2 * SLED.gravity * Math.max(0, sled.h))) / SLED.gravity;
  if (input.aPressed && left > SLED.minSpinTime && m.spinTarget < Math.PI * 4) m.spinTarget += Math.PI * 2;
  sled.spin += (m.spinTarget - sled.spin) * clamp(dt / Math.max(left, dt), 0, 1);
  if (sled.h > floor || sled.vh > 0) return;
  sled.h = floor;
  sled.vh = 0;
  sled.airborne = false;
  sled.spin = 0;
  m.spinTarget = 0;
  m.offRamp = false;
  w.events.push({ type: 'land', kid, s: sled.s, x: sled.x });
}

function launch(w: World, kid: KidIndex, ramp: boolean): void {
  const sled = w.state.sleds[kid], m = w.sleds[kid];
  if (ramp) sled.h = Math.max(sled.h, 0.2);
  sled.vh = ramp ? SLED.rampV : SLED.jumpV;
  sled.airborne = true;
  m.offRamp = ramp;
  m.spinTarget = Math.max(m.spinTarget, Math.PI * 2);
  if (ramp) m.ramp = -1;
  m.buffer = 0;
  m.coyote = 0;
  w.events.push({ type: 'jump', kid, ramp });
}

const rampHeight = (ramp: Ramp, s: number) => clamp((s - ramp.s) / ramp.length, 0, 1) * RAMP_HEIGHT;

function rampUnder(w: World, sled: Sled): Ramp | null {
  for (const t of thingsBetween(w.state.things, sled.s - 8, sled.s)) {
    if (t.type === 'ramp' && sled.s <= t.s + t.length && Math.abs(sled.x - t.x) < t.halfWidth + SLED.rampMargin) return t;
  }
  return null;
}

function touchThings(w: World, kid: KidIndex, dt: number): void {
  const { things, time } = w.state;
  const sled = w.state.sleds[kid], m = w.sleds[kid];
  for (const t of thingsBetween(things, sled.s - SLED.magnetS, sled.s + SLED.magnetS)) {
    if (t.type === 'item') {
      if (t.taken || t.kid !== kid) continue;
      const near = Math.abs(t.x - sled.x) < SLED.magnetX;
      const reachable = t.h < 1 ? sled.h < SLED.groundItemReach : sled.h > t.h - SLED.airItemReach;
      if (!near || !reachable) continue;
      t.x = approach(t.x, sled.x, SLED.magnetSpeed * dt);
      if (Math.hypot(t.x - sled.x, t.s - sled.s) < SLED.grab) collect(w, t);
    } else if (t.type === 'turbo') {
      if (sled.turbo > 0.3 || sled.h > SLED.clearHeight || Math.abs(t.s - sled.s) > TURBO.halfLength || Math.abs(t.x - sled.x) > TURBO.halfWidth + 0.5) continue;
      sled.turbo = 1;
      // Everybody goes faster with whoever found it.
      const { ball } = w.state;
      if (ball.turbo < 0.3) ball.vs += TURBO.burst;
      ball.turbo = Math.max(ball.turbo, 0.8);
      w.events.push({ type: 'turbo', who: kid, s: t.s, x: t.x });
    } else if (sled.h > SLED.clearHeight) {
      continue;
    } else if (t.type === 'wall') {
      if (t.broken || Math.abs(t.s - sled.s) > 0.7 || Math.abs(sled.x - t.x) > t.halfWidth + 0.3) continue;
      sled.wobble = 1;
      w.events.push({ type: 'bump', what: 'wall', who: kid, s: t.s, x: sled.x });
      breakWall(w, t);
    } else if (t.type === 'tree' || t.type === 'rock') {
      const reach = t.r + SLED.radius, ds = sled.s - t.s;
      if (Math.hypot(ds, sled.x - t.x) >= reach) continue;
      // Slide round it: only sideways, so a tree can never hold a kid back.
      sled.x = t.x + sideOf(sled.x - t.x, kid === 0 ? -1 : 1) * Math.sqrt(reach * reach - ds * ds);
      if (time - m.lastBump < SLED.bumpAgain) continue;
      m.lastBump = time;
      t.hit = time;
      sled.wobble = 1;
      w.events.push({ type: 'bump', what: t.type, who: kid, s: t.s, x: t.x });
    }
  }
}

function separate(w: World, dt: number): void {
  const [a, b] = w.state.sleds;
  if (!a.present || !b.present || Math.abs(a.h - b.h) > 1) return;
  if (Math.hypot(a.x - b.x, a.s - b.s) >= SLED.radius * 2.2) return;
  const side = sideOf(a.x - b.x, -1);
  a.x += side * 2.5 * dt;
  b.x -= side * 2.5 * dt;
}

/** The ball nudges a sled aside. It can never roll over one. */
function keepClearOfBall(w: World, sled: Sled, kid: KidIndex, dt: number): void {
  const { ball, things } = w.state;
  const reach = ball.r * 0.85 + SLED.radius;
  const ds = sled.s - ball.s, dx = sled.x - ball.x, d = Math.hypot(ds, dx);
  if (d < reach && sled.h < ball.r * 2) {
    const side = sideOf(dx, kid === 0 ? -1 : 1);
    sled.x += side * 7 * dt;
    const left = reach * reach - (sled.x - ball.x) ** 2;
    if (left > 0) sled.s = ball.s + sideOf(ds, 1) * Math.sqrt(left);
  }
  for (const t of thingsBetween(things, sled.s - 4, sled.s + 0.8)) {
    if (t.type !== 'gate' || t.open >= GATE.passable || ball.s > t.s) continue;
    sled.s = t.s - 0.8;
    // Between the ball and a closed gate there is only room at the sides.
    const gap = reach * reach - (sled.s - ball.s) ** 2;
    if (gap > 0 && Math.abs(sled.x - ball.x) < Math.sqrt(gap)) {
      sled.x = ball.x + sideOf(sled.x - ball.x, kid === 0 ? -1 : 1) * Math.sqrt(gap);
    }
  }
  sled.x = clamp(sled.x, -SLED.maxX, SLED.maxX);
}

function countTwinJump(w: World): void {
  const [a, b] = w.state.sleds;
  const both = a.airborne && b.airborne && w.sleds[0].offRamp && w.sleds[1].offRamp;
  if (both && !w.twinDone) {
    w.state.stars += STARS.twin;
    w.events.push({ type: 'twinJump', s: (a.s + b.s) / 2 });
  }
  w.twinDone = both;
}
