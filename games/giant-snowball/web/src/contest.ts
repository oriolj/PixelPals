/** The optional contest (@shared/runtime/extras.ts): what a run is worth, and when it counts. */
import type { Extras } from '@shared/runtime/extras.ts';
import type { GameState, Present } from './contract.ts';

/** The stars are mostly the children's; the snow heaps are the grown-up's steering. One number for all. */
export const crewScore = (state: GameState): number => state.stars + state.heaps;

/** Once per frame of a run. Finished = the snowman wakes up; `end` itself makes sure it is only once. */
export function trackContest(extras: Pick<Extras, 'show' | 'end'>, state: GameState, present: Present): void {
  if (state.phase === 'party') extras.end(crewScore(state), present);
  else extras.show(crewScore(state));
}
