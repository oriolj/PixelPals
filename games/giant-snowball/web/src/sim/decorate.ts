import { KIDS, type Inputs, type KidIndex, type SeatInput, type Snowman, type Stuck } from '../contract.ts';
import { topUp } from './bag.ts';
import { DECORATE } from './tuning.ts';
import { clamp, ease } from './util.ts';
import { noKids, type World } from './world.ts';

const active = (i: SeatInput | null) => i !== null && (i.a || i.aPressed || Math.hypot(i.x, i.y) > 0.35);

/** Every bag starts with something in it, also for a friend who joins right now. */
export function fillBags(w: World): void {
  const alone = noKids(w.state);
  for (const kid of KIDS) {
    const sled = w.state.sleds[kid];
    if (w.welcomed[kid] || !(sled.present || alone)) continue;
    w.welcomed[kid] = true;
    topUp(sled.bag);
  }
}

/** Returns true when decorating is over. */
export function stepDecorate(w: World, inputs: Inputs, dt: number): boolean {
  const { snowman, sleds, phaseTime } = w.state;
  const grownup = inputs[0], alone = noKids(w.state);
  fillBags(w);

  const wanted = grownup ? grownup.x * DECORATE.turnSpeed : DECORATE.autoTurn;
  w.turnSpeed += (wanted - w.turnSpeed) * ease(DECORATE.turnRate, dt);
  snowman.turn += w.turnSpeed * dt;

  for (const kid of KIDS) {
    const cursor = snowman.cursor[kid];
    if (alone) {
      // Nobody holds these cursors: they wander, and the grown-up picks the moment.
      cursor.x = 0.7 * Math.sin(phaseTime * 0.9 + kid * 2.4);
      cursor.v = 0.55 + 0.4 * Math.sin(phaseTime * 0.63 + kid * 1.7);
    }
    const input = inputs[kid + 1];
    if (!input || !sleds[kid].present) continue;
    cursor.x = clamp(cursor.x + input.x * DECORATE.cursorX * dt, -1, 1);
    cursor.v = clamp(cursor.v - input.y * DECORATE.cursorV * dt, DECORATE.vMin, DECORATE.vMax);
    if (input.aPressed) ask(w, kid);
  }
  if (alone && grownup?.aPressed) ask(w, sleds[0].bag.length >= sleds[1].bag.length ? 0 : 1);
  for (const kid of KIDS) {
    const queue = w.stickQueue[kid];
    queue.wait = Math.max(0, queue.wait - dt);
    if (!queue.asked || queue.wait > 0) continue;
    queue.asked = false;
    queue.wait = DECORATE.stickEvery;
    stick(w, kid);
  }

  w.idleFor = inputs.some(active) ? 0 : w.idleFor + dt;
  // An absent kid may still own things the ball picked up; nobody can stick those on.
  w.emptyFor = sleds.every((s) => s.bag.length === 0 || !(s.present || alone)) ? w.emptyFor + dt : 0;
  return w.emptyFor >= DECORATE.endAfterEmpty
    || w.idleFor >= DECORATE.idleEnd
    || phaseTime >= DECORATE.hardEnd
    || (grownup !== null && grownup.startPressed && phaseTime > DECORATE.startGuard);
}

function ask(w: World, kid: KidIndex): void {
  if (w.state.sleds[kid].bag.length) w.stickQueue[kid].asked = true;
  else w.events.push({ type: 'emptyBag', kid });
}

function stick(w: World, kid: KidIndex): void {
  const { sleds, snowman, time } = w.state;
  const kind = sleds[kid].bag.shift();
  if (!kind) return;
  const { x, v } = snowman.cursor[kid];
  const spot = freeSpot(snowman, Math.asin(clamp(x, -1, 1)) - snowman.turn, v);
  snowman.stuck.push({ kind, kid, ...spot, at: time });
  w.events.push({ type: 'stick', kid, kind });
}

const wrap = (u: number) => Math.atan2(Math.sin(u), Math.cos(u));

/** Mashing A in one place makes a little cluster instead of a pile inside itself. */
function freeSpot(snowman: Snowman, u: number, v: number): Pick<Stuck, 'u' | 'v'> {
  for (let i = 0; i < 24; i++) {
    const far = Math.sqrt(i) * 0.9, angle = i * 2.4;
    const spot = {
      u: wrap(u + Math.cos(angle) * far * DECORATE.spotU),
      v: clamp(v + Math.sin(angle) * far * DECORATE.spotV, DECORATE.vMin, DECORATE.vMax),
    };
    const free = snowman.stuck.every((o) =>
      Math.hypot(wrap(o.u - spot.u) / DECORATE.spotU, (o.v - spot.v) / DECORATE.spotV) >= 0.85);
    if (free) return spot;
  }
  return { u: wrap(u), v };
}
