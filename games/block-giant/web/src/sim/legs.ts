import {
  KIDS, NUDGE, STOMP_SECONDS, roadX,
  type KidIndex, type SeatInput,
} from '../contract.ts';
import { footX, passThings, treadOn } from './road.ts';
import { GROOVE, LEAN, LEG, WALK } from './tuning.ts';
import { approach, clamp, ease, sideOf } from './util.ts';
import { isWalking, stepOf, walkLimit, type World } from './world.ts';

export function stepLegs(w: World, inputs: (SeatInput | null)[], dt: number): void {
  for (const kid of KIDS) {
    const m = w.kids[kid], input = inputs[kid + 1], { legs, sit } = w.state.giant, leg = legs[kid];
    const k = ease(WALK.stickRate, dt);
    leg.nx += ((input?.x ?? 0) - leg.nx) * k;
    leg.ny += ((input?.y ?? 0) - leg.ny) * k;
    leg.since += dt;
    if (leg.swing > 0) {
      leg.swing += m.rate * dt;
      if (leg.swing >= 1 - 1e-6) land(w, kid);
    }
    const wanted = legWanted(w, kid) && sit <= 0;
    if (!input || input.aPressed) m.asleep = false;
    m.idle = !input || input.aPressed ? 0 : m.idle + (wanted ? dt : 0);
    if (m.idle >= LEG.restAfter) m.asleep = true;
    leg.auto = !input || m.asleep;
    if (input?.aPressed) {
      if (leg.swing > 0) {
        m.buffered = true;
        w.events.push({ type: 'tap', kid });
      } else lift(w, kid, true);
    } else if (leg.swing === 0) {
      if (m.buffered) lift(w, kid, true, true);
      else if (leg.auto && wanted && autoReady(w, kid)) lift(w, kid, false);
    }
  }
  stepHop(w);
  fadeGroove(w, dt);
}

/** Is there anything for this leg to do? */
function legWanted(w: World, kid: KidIndex): boolean {
  const s = w.state;
  if (s.phase === 'dance' || isWalking(s)) return true;
  return s.job.legs[kid] < (stepOf(s)?.legs?.[kid] ?? 0);
}

/** An automatic leg answers the other one, or goes by itself when there is nothing to answer. */
function autoReady(w: World, kid: KidIndex): boolean {
  const s = w.state, m = w.kids[kid], other = w.kids[1 - kid];
  const step = stepOf(s);
  if (step?.legs && !step.legs[1 - kid] && s.job.t < LEG.kickWait) return false;
  if (s.time >= m.answerAt) return true;
  return m.answerAt === Infinity && s.time - m.lifted > LEG.alone && s.time - other.lifted > LEG.answer;
}

function lift(w: World, kid: KidIndex, byHand: boolean, remembered = false): void {
  const s = w.state, m = w.kids[kid], leg = s.giant.legs[kid], other = 1 - kid as KidIndex, o = w.kids[other];
  const sinceOther = s.time - o.lifted, standing = s.giant.sit <= 0;
  m.beat = s.time - m.lifted;
  m.lifted = s.time;
  m.buffered = false;
  m.answerAt = Infinity;
  // A remembered press only walks: hammering is a tap-dance, jumping takes two fresh presses.
  m.canJump = byHand && !remembered;
  m.rate = 1 / STOMP_SECONDS;
  m.long = w.lastLeg !== kid && sinceOther >= WALK.hurried;
  m.travel = m.long ? WALK.long : WALK.short;
  o.answerAt = s.time + clamp(m.beat / 2, LEG.answerMin, LEG.answer);
  w.lastLeg = kid;
  // Small but not 0: the foot is off the ground in this very tick.
  leg.swing = 1e-3;
  w.events.push({ type: 'lift', kid });
  if (!standing) {
    s.giant.sit = Math.max(1e-3, s.giant.sit - LEAN.sitTap);
    return;
  }
  const otherLeg = s.giant.legs[other];
  if (m.canJump && o.canJump && otherLeg.swing > 0 && sinceOther <= WALK.jumpWindow + 1e-6 && w.jumpEnds === 0) {
    w.jumpEnds = s.time + STOMP_SECONDS;
    o.rate = (1 - otherLeg.swing) / STOMP_SECONDS; // they come down together
    m.travel = WALK.jump - o.travel;
    m.long = o.long = true;
    w.events.push({ type: 'jump' });
  }
  if (isWalking(s)) w.pending = Math.min(WALK.maxPending, w.pending + m.travel);
}

function land(w: World, kid: KidIndex): void {
  const s = w.state, { giant, job } = s, leg = giant.legs[kid], m = w.kids[kid];
  leg.swing = 0;
  leg.since = 0;
  leg.stomps++;
  w.events.push({ type: 'stomp', kid, stride: m.long ? 'long' : 'short', x: footX(w, kid), s: giant.s });
  if (giant.sit > 0) return;
  keepBeat(w, kid);
  if (isWalking(s)) {
    w.leanSpeed += sideOf(kid) * LEAN.stomp * (1 - LEAN.calm * giant.groove);
    treadOn(w, kid);
  }
  const step = stepOf(s), of = step?.legs?.[kid] ?? 0;
  if (job.legs[kid] >= of || s.phase !== 'task') return;
  job.legs[kid]++;
  w.events.push({ type: 'count', kid, n: job.legs[kid], of });
  if (step?.id === 'kick') w.events.push({ type: 'kick', kid });
}

/** Even, alternating steps make the groove grow. */
function keepBeat(w: World, kid: KidIndex): void {
  const { giant, time } = w.state, last = w.landing;
  const gap = time - last.at;
  if (w.jumpEnds === 0) {
    const even = last.kid !== null && last.kid !== kid && Math.abs(gap - last.gap) <= GROOVE.even * last.gap;
    if (even) giant.groove = Math.min(1, giant.groove + GROOVE.rise);
    else if (last.kid === kid || last.gap > 0) giant.groove = Math.max(0, giant.groove - GROOVE.fall);
  }
  w.landing = { kid, at: time, gap: Math.min(gap, 2) };
}

function fadeGroove(w: World, dt: number): void {
  const { giant, time } = w.state;
  if (time - w.landing.at > GROOVE.quietAfter) giant.groove = Math.max(0, giant.groove - GROOVE.quietFall * dt);
}

function stepHop(w: World): void {
  const { giant, time } = w.state;
  if (w.jumpEnds === 0) return;
  const p = 1 - (w.jumpEnds - time) / STOMP_SECONDS;
  giant.hop = Math.max(0, WALK.hop * 4 * p * (1 - p));
  if (p < 1 - 1e-6) return;
  w.jumpEnds = giant.hop = 0;
  w.events.push({ type: 'jumpLand', x: giant.x, s: giant.s });
}

/** Along the road: the steps still owed, eased, and never past the next station. */
export function moveGiant(w: World, inputs: (SeatInput | null)[], dt: number): void {
  const s = w.state, { giant } = s;
  const walking = isWalking(s), moving = walking && giant.sit <= 0;
  if (moving) {
    const left = walkLimit(s) - giant.s;
    const wanted = Math.min(WALK.maxSpeed, w.pending * WALK.pull, left * WALK.brake + WALK.creep);
    giant.speed += (wanted - giant.speed) * ease(WALK.rate, dt);
    const move = clamp(giant.speed * dt, 0, Math.min(w.pending, left));
    w.pending -= move;
    giant.s = left - move < 1e-4 ? walkLimit(s) : giant.s + move;
  } else {
    w.pending = 0;
    giant.speed = 0;
  }
  const push = walking ? KIDS.map((kid) => inputs[kid + 1]?.x ?? 0) : [0, 0];
  if (push.some((x) => Math.abs(x) > 0.15)) w.nudge += ((push[0] + push[1]) * NUDGE / 2 - w.nudge) * ease(WALK.nudgeRate, dt);
  else w.nudge = approach(w.nudge, 0, (walking ? WALK.nudgeHome : WALK.nudgeRate) * dt);
  w.nudge = clamp(w.nudge, -NUDGE, NUDGE);
  giant.x = roadX(giant.s) + w.nudge;
  if (walking) passThings(w);
}
