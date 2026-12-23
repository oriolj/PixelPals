import { SIT_SECONDS, type SeatInput } from '../contract.ts';
import { handsRest } from './hands.ts';
import { LEAN } from './tuning.ts';
import { clamp, ease } from './util.ts';
import { isWalking, type World } from './world.ts';

/** A gently unstable pole: stomps push it, the grown-up's aim pulls it back. */
export function stepBalance(w: World, input: SeatInput | null, dt: number): void {
  const s = w.state, { giant } = s;
  if (giant.sit > 0) {
    giant.sit = Math.max(0, giant.sit - dt);
    if (giant.sit === 0) {
      w.upSince = s.time;
      w.events.push({ type: 'getUp' });
    }
  }
  if (giant.sit > 0 || !isWalking(s)) {
    giant.lean -= giant.lean * ease(LEAN.homeRate, dt);
    w.leanSpeed = 0;
    return;
  }
  const pull = handsRest(w, input) ? -LEAN.selfPull * giant.lean : LEAN.pull * giant.aim.x;
  w.leanSpeed += (LEAN.tip * giant.lean - LEAN.damping * w.leanSpeed + pull) * dt;
  giant.lean += w.leanSpeed * dt;
  if (Math.abs(giant.lean) < 1) {
    if (s.time - w.upSince >= LEAN.sitGap || Math.abs(giant.lean) <= LEAN.held) return;
    giant.lean = clamp(giant.lean, -LEAN.held, LEAN.held);
    w.leanSpeed = 0;
    return;
  }
  giant.lean = Math.sign(giant.lean);
  giant.sit = SIT_SECONDS;
  giant.speed = giant.hop = giant.groove = w.leanSpeed = w.pending = 0;
  w.jumpEnds = 0;
  w.events.push({ type: 'sit', x: giant.x, s: giant.s });
}
