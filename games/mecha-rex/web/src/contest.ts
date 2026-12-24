/** The contest (@shared/runtime/extras.ts): the crew's points, and when they are kept. */
import type { Extras } from '@shared/runtime/extras.ts';
import { RUN_SECONDS, type GameEvent, type GameState } from './contract.ts';
import { T } from './sim/tuning.ts';

export const CITY = 1000;  // the whole city down (T.early of its voxels, where a run may end early)
export const PER_SECOND = 5; // for each second of the run left at that moment

/** Only what fell with a grown-up driving: the autopilot plays too well. Never goes down, and stops at the moment the city is down: a short run loses nothing by ending. */
export function points(s: GameState): number {
  const early = s.clearedAt === null ? 0 : Math.max(0, Math.floor(RUN_SECONDS - s.clearedAt));
  return Math.floor(Math.min(1, s.earned / (s.total * T.early)) * (CITY + PER_SECOND * early));
}

/** After every tick. The run counts when the party begins; what still falls during it does not. */
export function keepScore(extras: Extras, s: GameState, events: readonly GameEvent[]): void {
  if (events.some((e) => e.type === 'party')) extras.end(points(s), s.present);
  else extras.show(points(s));
}
