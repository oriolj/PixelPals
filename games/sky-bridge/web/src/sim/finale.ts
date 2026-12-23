import {
  KIDS, PARTY_END, PARTY_MIN, SLIDE_SECONDS, TREASURE, slidePoint,
  type Phase, type Seat, type SeatInput, type Stripe,
} from '../contract.ts';
import { approach, clamp } from './util.ts';
import { homeIsland, type World } from './world.ts';

const SEATS: readonly Seat[] = [0, 1, 2];
export function setPhase(w: World, phase: Phase): void {
  const { state: s } = w;
  s.phase = phase;
  s.phaseTime = 0;
  w.events.push({ type: 'phase', phase });
  if (phase === 'slide') {
    s.cart.mode = 'slide';
    for (const k of s.kids) { k.mode = 'slide'; k.modeTime = 0; k.air = false; k.hint = null; k.stack = []; }
    s.slide = { t: 0, lean: [0, -0.6, 0.6], twirl: [0, 0, 0] };
    w.stripes = SEATS.map((i) => stripe(s.slide.lean[i]));
    ride(w);
  }
  if (phase === 'party') {
    const isle = homeIsland(s), c = s.cart;
    c.mode = 'walk';
    Object.assign(c, { x: isle.cx, y: isle.top, z: isle.cz - 1.5, vx: 0, vz: 0, tilt: 0, heading: Math.PI / 2 });
    Object.assign(c.grownup, { x: isle.cx - 1.6, y: isle.top, z: isle.cz + 1, face: 0 });
    for (const i of KIDS) {
      const k = s.kids[i];
      Object.assign(k, { mode: 'walk', modeTime: 0, x: isle.cx - (i ? 3.2 : 5.4), y: isle.top, z: isle.cz + (i ? 3.4 : 1.8), vx: 0, vy: 0, vz: 0, face: 0, air: false });
      Object.assign(w.kids[i], { edge: 0, auto: 0, arc: null, safe: { x: k.x, y: k.y, z: k.z } });
    }
  }
}

export function stepFinale(w: World, inputs: readonly SeatInput[], dt: number): void {
  const { state: s, events } = w;
  switch (s.phase) {
    case 'travel': return;
    case 'treasure': {
      if (s.phaseTime >= TREASURE.openAt && s.phaseTime - dt < TREASURE.openAt) events.push({ type: 'open' });
      if (s.phaseTime > TREASURE.openAt) {
        for (const seat of SEATS) if (inputs[seat].aPressed && w.present[seat]) {
          const at = seat === 0 ? s.cart : s.kids[seat - 1 as 0 | 1];
          rocket(w, seat, at.x + inputs[seat].x * 7, w.rockets % 5 === 4);
        }
        // Every gem becomes a firework: one for each child in turn.
        w.fireworkWait -= dt;
        if (w.fireworkWait <= 0) {
          w.fireworkWait = 0.42;
          rocket(w, (1 + (w.rockets % 2)) as Seat, s.cart.x + (w.rng() * 2 - 1) * 11, w.rng() < 0.3);
        }
      }
      if (s.phaseTime >= TREASURE.end) setPhase(w, 'slide');
      return;
    }
    case 'slide': {
      s.slide.t = Math.min(1, s.slide.t + dt / SLIDE_SECONDS);
      for (const seat of SEATS) {
        const { lean, twirl } = s.slide;
        lean[seat] = clamp(lean[seat] + inputs[seat].x * dt * 0.2 + inputs[seat].y * dt * 1.5, -1, 1);
        twirl[seat] = approach(twirl[seat], 0, dt * 1.6);
        if (!w.present[seat]) continue;
        if (inputs[seat].aPressed) { twirl[seat] = 1; events.push({ type: 'twirl', seat }); }
        const now = stripe(lean[seat]);
        if (now !== w.stripes[seat]) { w.stripes[seat] = now; events.push({ type: 'note', seat, stripe: now }); }
      }
      ride(w);
      if (s.slide.t >= 1) setPhase(w, 'party');
      return;
    }
    case 'party': {
      const c = s.cart.grownup, isle = homeIsland(s), [me] = inputs;
      c.x = clamp(c.x + me.x * 4.5 * dt, isle.cx - 8, isle.cx + 8);
      c.z = clamp(c.z + me.y * 4.5 * dt, isle.cz + 0.8, isle.cz + 6);
      if (Math.hypot(me.x, me.y) > 0.2) c.face = Math.atan2(me.x, me.y);
      if (me.aPressed) events.push({ type: 'dance', seat: 0 });
      w.fireworkWait -= dt;
      if (w.fireworkWait <= 0) { w.fireworkWait = 1.7; rocket(w, (w.rockets % 3) as Seat, isle.cx + (w.rng() * 2 - 1) * 12, false); }
      if (s.phaseTime > PARTY_END || (s.phaseTime > PARTY_MIN && inputs.some((i) => i.startPressed))) s.done = true;
    }
  }
}

function rocket(w: World, seat: Seat, x: number, big: boolean): void {
  const isle = homeIsland(w.state);
  w.rockets++;
  w.events.push({ type: 'firework', seat, big, x, y: isle.top + 9 + w.rng() * 5, z: isle.cz - 7 - w.rng() * 4 });
}
const stripe = (lean: number): Stripe => clamp(Math.floor(((lean + 1) / 2) * 7), 0, 6) as Stripe;

/** The grown-up first, in the cart; the children right behind, side by side. */
function ride(w: World): void {
  const { state: s } = w, { slide } = s.layout, { t, lean } = s.slide;
  const at = (lag: number, seat: Seat) => {
    const u = clamp(t - lag, 0, 1), p = slidePoint(slide, u), q = slidePoint(slide, Math.min(1, u + 0.01)), o = u < 1 ? p : slidePoint(slide, 0.99);
    return { x: p.x, y: p.y, z: p.z + lean[seat] * 2.9, face: u < 1 ? Math.atan2(q.x - p.x, q.z - p.z) : Math.atan2(p.x - o.x, p.z - o.z) };
  };
  const c = s.cart, front = at(0, 0);
  Object.assign(c, { x: front.x, y: front.y, z: front.z, heading: front.face, tilt: 0 });
  c.vx = 5;
  Object.assign(c.grownup, at(0.022, 0));
  for (const i of KIDS) Object.assign(s.kids[i], at(0.045, (i + 1) as Seat));
}
