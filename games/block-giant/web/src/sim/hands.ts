import { CATCH_WINDOW, FLIGHT, type HandTarget, type SeatInput } from '../contract.ts';
import { lampInReach } from './pilot.ts';
import { HANDS } from './tuning.ts';
import { clamp, ease } from './util.ts';
import { isWalking, stepOf, taskOf, type World } from './world.ts';

/** Nobody holds the hands, or nobody has for a long while. */
export const handsRest = (w: World, input: SeatInput | null) => !input || w.hands.asleep || w.hands.quiet >= HANDS.restAfter;

export function stepHands(w: World, input: SeatInput | null, dt: number): void {
  const s = w.state, { giant, job } = s, h = w.hands;
  giant.grip = Math.max(0, giant.grip - dt / HANDS.gripFade);
  job.handAt += dt;
  job.target = currentTarget(w);
  h.targetTime = job.target ? h.targetTime + dt : 0;
  const active = input !== null && (input.a || input.aPressed || Math.hypot(input.x, input.y) > 0.2);
  if (active || !input) { h.quiet = h.idle = 0; h.asleep = false; }
  else {
    h.quiet += dt;
    if (job.target) h.idle += dt;
    if (h.idle >= HANDS.restAfter) h.asleep = true;
  }
  if (input?.aPressed) giant.grip = 1;
  if (job.target) reachTarget(w, job.target, input, dt);
  else if (isWalking(s)) reachLamps(w, input, dt);
  else {
    follow(w, input, dt);
    if (input?.aPressed) w.events.push({ type: 'miss' });
  }
}

/** Where the hand should go now, drift included. */
export function currentTarget(w: World): HandTarget | null {
  const { job, time } = w.state;
  const target = stepOf(w.state)?.hands?.[job.hand];
  if (!target) return null;
  return target.sway ? { ...target, x: target.x + target.sway * Math.sin(time * HANDS.swayRate) } : target;
}

function follow(w: World, input: SeatInput | null, dt: number): void {
  const { aim } = w.state.giant, k = ease(HANDS.stickRate, dt);
  aim.x += ((input?.x ?? 0) - aim.x) * k;
  aim.y += (-(input?.y ?? 0) - aim.y) * k;
}

const offBy = (w: World, x: number, y: number) => Math.hypot(w.state.giant.aim.x - x, w.state.giant.aim.y - y);

function glide(w: World, x: number, y: number, dt: number): void {
  const { aim } = w.state.giant, d = offBy(w, x, y);
  if (d === 0) return;
  const k = Math.min(1, (HANDS.autoSpeed * dt) / d);
  aim.x += (x - aim.x) * k;
  aim.y += (y - aim.y) * k;
}

function reachLamps(w: World, input: SeatInput | null, dt: number): void {
  const lamp = w.state.giant.sit > 0 ? undefined : lampInReach(w.state);
  const rest = handsRest(w, input);
  if (rest && lamp) glide(w, lamp.ax, lamp.ay, dt);
  else follow(w, input, dt);
  const near = lamp !== undefined && offBy(w, lamp.ax, lamp.ay) < (rest ? HANDS.autoNear : HANDS.lampReach);
  if (lamp && near && (rest || input?.aPressed)) {
    lamp.lit = w.state.time;
    w.state.giant.grip = 1;
    w.events.push({ type: 'lamp', x: lamp.ax, y: lamp.ay, s: lamp.s, missed: false });
  } else if (input?.aPressed) w.events.push({ type: 'miss' });
}

function reachTarget(w: World, target: HandTarget, input: SeatInput | null, dt: number): void {
  const { giant, job } = w.state, t = w.hands.targetTime;
  const rest = !input || w.hands.asleep, pressed = input?.aPressed ?? false;
  if (rest) glide(w, target.x, target.y, dt);
  else {
    giant.aim.x = clamp(giant.aim.x + input.x * HANDS.cursor * dt, -1, 1);
    giant.aim.y = clamp(giant.aim.y - input.y * HANDS.cursor * dt, -1, 1);
    // After a while the target helps: it pulls the hand in, harder and harder.
    const pull = ease(Math.max(0, t - HANDS.magnetAfter) * HANDS.magnetRate, dt);
    giant.aim.x += (target.x - giant.aim.x) * pull;
    giant.aim.y += (target.y - giant.aim.y) * pull;
  }
  const off = offBy(w, target.x, target.y);
  if (target.kind === 'catch') {
    const inTime = Math.abs(job.t - FLIGHT) <= CATCH_WINDOW;
    if (inTime && off < HANDS.catchReach && (pressed || (rest && job.t >= FLIGHT))) return endFlight(w, true);
    if (pressed) w.events.push({ type: 'miss' });
    if (job.t >= FLIGHT + CATCH_WINDOW) endFlight(w, false);
    return;
  }
  const reach = HANDS.reach + Math.max(0, t - HANDS.growAfter) * HANDS.grow;
  const byItself = rest ? t >= HANDS.autoAfter && off < HANDS.autoNear : t >= HANDS.aloneAfter;
  if (byItself || (pressed && off < reach)) {
    w.events.push({ type: 'hand', kind: target.kind, task: taskOf(w.state), index: job.hand });
    handDone(w);
  } else if (pressed) w.events.push({ type: 'miss' });
}

function endFlight(w: World, caught: boolean): void {
  w.state.job.caught = caught;
  w.events.push({ type: caught ? 'caught' : 'bonk' });
  handDone(w, caught);
}

function handDone(w: World, grip = true): void {
  const { job, giant } = w.state;
  job.hand++;
  job.handAt = 0;
  if (grip) giant.grip = 1;
  w.hands.targetTime = 0;
  job.target = currentTarget(w);
}
