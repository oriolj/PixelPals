/** The contest of a real run: a score for the whole crew. Off until the grown-up switches it on (@shared/runtime/extras.ts). */
import type { Extras } from '@shared/runtime/extras.ts';
import type { GameEvent, Inputs, Sim } from './contract.ts';
import { Score } from './sim/score.ts';

export class Contest {
  private score = new Score();
  private readonly extras: Extras;
  constructor(extras: Extras) { this.extras = extras; }

  begin(): void {
    this.score = new Score();
    this.extras.begin();
  }

  /** One sim step, counted. Everything that earns is over when the giant lies down: that is the result. */
  step(sim: Sim, inputs: Inputs): GameEvent[] {
    const { state } = sim, events = sim.step(inputs), { score } = this;
    score.add(state, events, inputs);
    this.extras.show(score.value);
    if (events.some((e) => e.type === 'phase' && e.phase === 'sleep')) this.extras.end(score.value, state.present);
    return events;
  }
}
