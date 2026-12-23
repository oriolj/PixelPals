/** Choosing the creature. */
import { CREATURE_AT, CREATURE_KINDS, UNDERS, type Inputs, type Seat } from '../contract.ts';
import { shuffled } from '@shared/rng.ts';
import { newCreature } from './creatures.ts';
import * as T from './tuning.ts';
import { emit, NEUTRAL, type World } from './world.ts';

const SEATS: Seat[] = [0, 1, 2];

export function startChoose(w: World): void {
  const kinds = CREATURE_KINDS.map((_, i) => i);
  // Blue starts at another animal than orange: the first look is already a mix.
  const front = shuffled(kinds, w.rng);
  w.choice = { shown: [0, 0, 0], flick: [0, 0, 0], moved: [false, false, false], cycleIn: [3, 3, 3], order: [shuffled([0, 1, 2], w.rng), front, [...front.slice(2), ...front.slice(0, 2)]] };
  reshape(w);
}
function reshape(w: World): void {
  const { shown, order } = w.choice, at = (s: Seat): number => order[s][shown[s] % order[s].length];
  const { locked } = w.s.creature;
  Object.assign(w.s.creature, newCreature(CREATURE_KINDS[at(1)], CREATURE_KINDS[at(2)], UNDERS[at(0)]), { locked, ...CREATURE_AT });
}

/** True when everybody has chosen. */
export function stepChoose(w: World, inputs: Inputs, dt: number): boolean {
  const { s } = w, c = w.choice, locked = s.creature.locked;
  for (const seat of SEATS) {
    if (locked[seat]) continue;
    const input = inputs[seat] ?? NEUTRAL;
    const dir = Math.abs(input.x) > 0.6 ? Math.sign(input.x) : Math.abs(input.x) < 0.3 ? 0 : c.flick[seat];
    let step = dir !== 0 && c.flick[seat] === 0 ? dir : 0;
    c.flick[seat] = dir;
    if (step) c.moved[seat] = true;
    // Whoever has no stick sees the parts go by and presses at a good one.
    c.cycleIn[seat] -= dt;
    if (!c.moved[seat] && c.cycleIn[seat] <= 0) { step = 1; c.cycleIn[seat] = 2.4; }
    if (step) {
      const n = c.order[seat].length;
      c.shown[seat] = (c.shown[seat] + step + n) % n;
      reshape(w);
      emit(w, { type: 'flick', seat });
    }
    const alone = !w.held[seat] && s.phaseTime > 4 + seat;
    if ((input.aPressed && s.phaseTime > 0.7) || alone || s.phaseTime > T.CHOOSE_MAX - 2) {
      locked[seat] = true;
      emit(w, { type: 'lock', seat });
    }
  }
  return locked.every(Boolean);
}
