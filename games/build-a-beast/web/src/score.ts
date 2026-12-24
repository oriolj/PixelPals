/**
 * The contest's points: one number for the whole crew, made of what people did themselves. What the game
 * does alone (impatient cubes, a helping crane, the beast steering for an empty seat) is worth nothing.
 * Neither is what hammering A brings: a press counts only when that child's last one is CALM seconds ago.
 * No time in it, and decorating is free. Pure: it reads the inputs, the state and the events of a tick.
 */
import { KIDS, type GameEvent, type GameState, type Inputs, type KidIndex } from './contract.ts';
import { MODELS } from './models/index.ts';

export const CALM = 0.5;
/** Per figure, shared by its big pieces: some figures have two, some three. A loose fit is worth half. */
export const PIECES = 12;

export class Score {
  points = 0;
  private pressed = [-9, -9];          // when each child last pressed A
  private calm = [true, true];         // was that press calm?
  private grabbed = [true, true];      // and the one that picked up the cube they carry?

  /** After sim.step(inputs): `state` is the new state. */
  tick(state: GameState, inputs: Inputs, events: readonly GameEvent[]): void {
    const now = KIDS.map((kid) => !!inputs[kid + 1]?.aPressed);
    for (const kid of KIDS) {
      if (!now[kid]) continue;
      this.calm[kid] = state.time - this.pressed[kid] >= CALM;
      this.pressed[kid] = state.time;
    }
    /** What happened without a press (standing on a cube, arriving with one) is always fine. */
    const fine = (kid: KidIndex) => !now[kid] || this.calm[kid];
    for (const e of events) {
      if (e.type === 'grab') this.grabbed[e.kid] = fine(e.kid);
      else if (e.type === 'burst') { if (e.own && !e.bonus && this.grabbed[e.kid] && fine(e.kid)) this.points++; }
      // a duet reaches the other child's targets too: their own last press decides
      else if (e.type === 'target') { if (state.kids[e.kid].present && this.calm[e.kid]) this.points++; }
      else if (e.type === 'star') { if (state.grownup) this.points++; }
      else if (e.type === 'craneLand' && e.own) {
        const pieces = MODELS[state.figures[state.index].model].parts.filter((p) => p.special).length;
        this.points += (PIECES / pieces) * (e.perfect ? 1 : 0.5);
      }
    }
  }
}
