/**
 * The contest's points: what the people of this crew did themselves. Pure: this tick's state and events in, a number out.
 *
 * Treasure (a vein, an animal, a bone, a barrel's gems): 10 when the floor begins, one less every 3.2 seconds, never under 1.
 * Five rails in a row on the beat before the mole's hour: 2. In the ride: 2 per star, and 2 per gem grabbed without
 * grabbing at nothing since the gem before (hammering A catches them all, but scores next to nothing).
 * What the mole, the opening gate, the net or the helper on an empty seat bring in counts nothing.
 */
import type { Extras } from '@shared/runtime/extras.ts';
import type { GameEvent, GameState, Seat, Who } from './contract.ts';
import { T } from './sim/tuning.ts';

/** What a treasure is worth so many seconds into a floor: 1 from when the mole would come, so switching it off gains nothing. */
export const worth = (seconds: number): number => Math.max(1, Math.ceil(10 * (1 - seconds / T.mole.from)));

export interface Score { value: number; add(s: GameState, events: readonly GameEvent[]): void }

/** After every tick of a run that counts: the party ends it (only the first call of end() does anything). */
export function keepScore(extras: Extras, score: Score, s: GameState, events: readonly GameEvent[]): void {
  score.add(s, events);
  if (s.phase === 'party') extras.end(score.value, s.present); else extras.show(score.value);
}

export function createScore(): Score {
  let digger: Who = 'mole', lighter: Seat = 0;
  const missed = [false, false];
  const score: Score = {
    value: 0,
    add(s, events) {
      const treasure = worth(s.phaseTime);
      const earn = (who: Who, points: number): void => { if (typeof who === 'number' && s.present[who]) score.value += points; };
      for (const e of events) {
        switch (e.type) {
          // The stroke that broke the rock comes just before what was in it.
          case 'dig': digger = e.who === 'blast' ? lighter : e.who; break;
          case 'vein': case 'wake': case 'bone': earn(digger, treasure); break;
          case 'boom': lighter = e.by; earn(e.by, treasure); break;
          case 'rail': if (s.phaseTime < T.mole.from && e.perfect && e.combo % 5 === 0) earn(0, 2); break;
          case 'star': earn(0, 2); break;
          case 'reach': missed[e.kid] = true; break;
          case 'grab': if (!missed[e.kid]) earn((e.kid + 1) as Seat, 2); missed[e.kid] = false; break;
          case 'net': missed[e.kid] = false; break;
        }
      }
    },
  };
  return score;
}
