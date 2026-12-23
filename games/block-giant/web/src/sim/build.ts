import { CRANE, KIDS, PIECES, SLOTS, STYLES, type KidIndex, type SeatInput } from '../contract.ts';
import { craneStick, missBy } from './pilot.ts';
import { BUILD, HOOK } from './tuning.ts';
import { approach, clamp, ease } from './util.ts';
import type { World } from './world.ts';

const crateX = (crate: number) => crate / 2 - 1;
const nearestCrate = (x: number) => clamp(Math.round((x + 1) * 2), 0, STYLES.length - 1);

/** True once everything is in place and has been admired. */
export function stepBuild(w: World, inputs: (SeatInput | null)[], dt: number): boolean {
  for (const kid of KIDS) stepBuilder(w, kid, inputs[kid + 1], dt);
  stepCrane(w, inputs[0], dt);
  const { builders, crane } = w.state;
  const complete = crane.piece >= PIECES.length && builders.every((b) => b.placed.length >= SLOTS.length);
  w.built = complete ? w.built + dt : 0;
  return w.built >= BUILD.endWait;
}

function stepBuilder(w: World, kid: KidIndex, input: SeatInput | null, dt: number): void {
  const b = w.state.builders[kid], m = w.kids[kid];
  b.toss = Math.max(0, b.toss - dt / BUILD.tossFade);
  m.gap += dt;
  const active = input !== null && (input.a || input.aPressed || Math.hypot(input.x, input.y) > BUILD.stickDead);
  m.idle = active || !input ? 0 : m.idle + dt;
  if (!input || m.idle >= BUILD.restAfter) {
    m.queued = false;
    autoBuild(w, kid, dt);
    return;
  }
  m.goal = -1;
  if (Math.abs(input.x) > BUILD.stickDead) b.x = clamp(b.x + input.x * BUILD.rowSpeed * dt, -1, 1);
  else b.x += (crateX(nearestCrate(b.x)) - b.x) * ease(BUILD.crateRate, dt);
  b.crate = nearestCrate(b.x);

  if (b.placed.length >= SLOTS.length) {
    m.queued = false;
    if (!input.aPressed) return;
    b.toss = 1;
    w.events.push({ type: 'extra', kid, style: STYLES[b.crate] });
    return;
  }
  const waited = m.gap >= BUILD.minGap;
  if (input.aPressed && !waited) {
    m.queued = true;
    w.events.push({ type: 'tap', kid }); // heard at once, thrown a moment later
  } else if ((waited && (input.aPressed || m.queued)) || (input.a && m.gap >= BUILD.holdEvery)) {
    m.helped = false;
    toss(w, kid);
  } else if (m.gap >= (m.helped ? BUILD.helpEvery : BUILD.helpAfter)) {
    // Only ever moving about: chunks go from wherever they stand.
    m.helped = true;
    toss(w, kid);
  }
}

function autoBuild(w: World, kid: KidIndex, dt: number): void {
  const b = w.state.builders[kid], m = w.kids[kid];
  if (b.placed.length >= SLOTS.length) return;
  if (m.goal < 0) m.goal = Math.floor(w.rng() * STYLES.length);
  b.x = approach(b.x, crateX(m.goal), BUILD.rowSpeed * dt);
  b.crate = nearestCrate(b.x);
  if (m.gap < BUILD.autoEvery || b.crate !== m.goal) return;
  toss(w, kid);
  m.goal = -1;
}

function toss(w: World, kid: KidIndex): void {
  const b = w.state.builders[kid], m = w.kids[kid], style = STYLES[b.crate];
  m.gap = 0;
  m.queued = false;
  b.toss = 1;
  b.placed.push(style);
  w.events.push({ type: 'toss', kid, slot: b.placed.length - 1, style });
  if (b.placed.length === SLOTS.length) w.events.push({ type: 'halfDone', kid });
}

function stepCrane(w: World, input: SeatInput | null, dt: number): void {
  const { crane } = w.state, { hook, hands } = w;
  crane.fitted += dt;
  const pressed = input?.aPressed ?? false;
  const active = input !== null && (input.a || pressed || Math.hypot(input.x, input.y) > BUILD.stickDead);
  hands.idle = active || !input ? 0 : hands.idle + dt;
  const alone = !input || hands.idle >= HOOK.restAfter;
  const hanging = crane.piece < PIECES.length;
  if (hanging) hook.time += dt;
  if (crane.bounce >= 0 && (crane.bounce += dt) >= HOOK.bounce) crane.bounce = -1;

  const own = input ?? { x: 0, y: 0 }, helped = hanging ? craneStick(crane) : { x: 0, y: 0 };
  const magnet = !hanging ? 0 : alone ? 1 : clamp((hook.time - HOOK.magnetFrom) / (HOOK.magnetFull - HOOK.magnetFrom), 0, 1);
  moveHook(w, own.x + (helped.x - own.x) * magnet, own.y + (helped.y - own.y) * magnet, dt);

  const free = hanging && crane.bounce < 0;
  const near = missBy(crane) < HOOK.fit + hook.time * HOOK.fitGrow;
  if (free && near && (pressed || hook.time > (alone ? HOOK.autoDrop : HOOK.dropsAlone))) fit(w);
  else if (pressed) {
    if (free) crane.bounce = 0;
    w.events.push({ type: 'miss' });
  }
}

/** The hook speeds up and slows down smoothly, and the piece swings from that. */
function moveHook(w: World, x: number, y: number, dt: number): void {
  const { crane } = w.state, { hook } = w;
  const before = hook.vx;
  hook.vx = approach(hook.vx, x * HOOK.speedX, HOOK.accel * dt);
  hook.vy = approach(hook.vy, -y * HOOK.speedY, HOOK.accel * dt);
  const nx = clamp(crane.x + hook.vx * dt, CRANE.minX, CRANE.maxX), ny = clamp(crane.y + hook.vy * dt, CRANE.minY, CRANE.maxY);
  if (nx === CRANE.minX || nx === CRANE.maxX) hook.vx = 0;
  if (ny === CRANE.minY || ny === CRANE.maxY) hook.vy = 0;
  crane.x = nx;
  crane.y = ny;
  const stiff = (Math.PI * 2 / HOOK.period) ** 2;
  hook.spin += (-stiff * Math.sin(crane.swing) - HOOK.damping * hook.spin) * dt - (hook.vx - before) / CRANE.cable;
  crane.swing = clamp(crane.swing + hook.spin * dt, -1, 1);
}

function fit(w: World): void {
  const { crane } = w.state;
  w.events.push({ type: 'fit', piece: PIECES[crane.piece] });
  crane.piece++;
  crane.fitted = 0;
  crane.x = CRANE.startX;
  crane.y = CRANE.startY;
  crane.swing = 0;
  crane.bounce = -1;
  Object.assign(w.hook, { vx: 0, vy: 0, spin: 0, time: 0 });
}
