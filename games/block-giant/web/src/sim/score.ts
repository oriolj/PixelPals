import { JOBS, TICK, type GameEvent, type GameState, type Inputs } from '../contract.ts';
import { HANDS, HOOK } from './tuning.ts';
import { clamp } from './util.ts';
import { taskOf } from './world.ts';

/**
 * What a run is worth to the whole crew, read from the outside: the simulation knows nothing of it.
 * A fixed number of things can earn, so neither waiting nor hammering adds any, and what the game
 * does by itself earns nothing.
 */
export const POINTS = {
  piece: 10,               // each of the 4 heavy pieces, dropped by hand
  flower: 1,               // each of the 50 flowers under a kid's own stomp,
  stride: 4, groove: 5,    // more when that stomp was a long stride (in turns, not hurried), and up to 5 for the rhythm so far
  lamp: 10,                // each of the 15 lamps, touched by hand
  job: 60,                 // each of the 4 jobs, shared out among its hand targets
};

/** 1 for the first half of the time before the game starts to help, down to 0 when it does. */
const quick = (seconds: number, helpAt: number) => clamp(2 * (1 - seconds / helpAt), 0, 1);

export class Score {
  value = 0;
  private piece = 0;       // seconds the heavy piece has been hanging there
  private target = 0;      // seconds there has been something to reach

  /** After every sim.step, with what went in and what came out. */
  add(s: GameState, events: readonly GameEvent[], inputs: Inputs): void {
    const byHand = inputs[0]?.aPressed ?? false;
    this.piece += TICK;
    this.target += TICK;
    events.forEach((e, i) => {
      if (e.type === 'fit') {
        if (byHand) this.value += Math.round(POINTS.piece * quick(this.piece, HOOK.magnetFrom));
        this.piece = 0;
      } else if (e.type === 'bloom') {
        // Right behind this kid's stomp: trodden on. Otherwise it was passed and opened by itself.
        const cause = events[i - 1];
        if (cause?.type !== 'stomp' || cause.kid !== e.kid || s.giant.legs[e.kid].auto) return;
        this.value += POINTS.flower + (cause.stride === 'long' ? POINTS.stride : 0) + Math.round(POINTS.groove * s.giant.groove);
      } else if (e.type === 'lamp') {
        if (byHand && !e.missed) this.value += POINTS.lamp;
      } else if (e.type === 'hand' || e.type === 'caught') {
        const share = POINTS.job / JOBS[taskOf(s)].reduce((n, step) => n + (step.hands?.length ?? 0), 0);
        // A catch is on time or it is none.
        if (byHand) this.value += Math.round(share * (e.type === 'caught' ? 1 : quick(this.target, HANDS.magnetAfter)));
        this.target = 0;
      } else if (e.type === 'step') this.target = 0;
    });
  }
}
