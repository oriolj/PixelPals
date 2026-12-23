import { KIDS, SLEEP, type KidIndex, type SeatInput } from '../contract.ts';
import { NIGHT } from './tuning.ts';
import { ease } from './util.ts';
import type { World } from './world.ts';

/** Under the stars: each kid's A puts one up. */
export function stepNight(w: World, inputs: (SeatInput | null)[], dt: number): void {
  const { state } = w, { giant } = state;
  for (const kid of KIDS) {
    const leg = giant.legs[kid], m = w.kids[kid];
    leg.swing = leg.swing + dt * m.rate < 1 && leg.swing > 0 ? leg.swing + dt * m.rate : 0;
    leg.since += dt;
    const settle = ease(4, dt);
    leg.nx -= leg.nx * settle;
    leg.ny -= leg.ny * settle;
    if (inputs[kid + 1]?.aPressed) star(w, kid);
    else if (!inputs[kid + 1] && state.stars[kid] < NIGHT.stars && (m.starIn -= dt) <= 0) {
      m.starIn = NIGHT.autoEvery;
      star(w, kid);
    }
  }
  if (inputs[0]?.aPressed) w.events.push({ type: 'hum' });
  const calm = ease(2, dt);
  giant.aim.x -= giant.aim.x * calm;
  giant.aim.y -= giant.aim.y * calm;
  giant.lean -= giant.lean * calm;
  giant.groove -= giant.groove * calm;
  giant.grip = Math.max(0, giant.grip - dt * 4);
  giant.hop = 0;
  const pressed = inputs.some((i) => i?.aPressed || i?.startPressed);
  if (state.phaseTime >= SLEEP.end || (pressed && state.phaseTime >= SLEEP.free)) state.done = true;
}

function star(w: World, kid: KidIndex): void {
  const { stars } = w.state;
  stars[kid] = Math.min(NIGHT.stars, stars[kid] + 1);
  w.events.push({ type: 'star', kid, n: stars[kid] });
}
