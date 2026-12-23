import { TICK, type BotInputs, type GameState, type KidIndex, type SeatInput } from '../contract.ts';
import { steerBall } from './pilot.ts';
import { clamp } from './util.ts';
import { NEUTRAL, thingsBetween } from './world.ts';

const press = (x: number, y: number, a: boolean): SeatInput => ({ ...NEUTRAL, x, y, a, aPressed: a });
/** True for one tick every `period` seconds. */
const beat = (state: GameState, period: number, offset: number) =>
  (Math.round(state.phaseTime / TICK) + Math.round(offset / TICK)) % Math.round(period / TICK) === 0;

/** Stateless: everything comes from the state, so demos and captures repeat exactly. */
export const botInputs: BotInputs = (state, present) => [
  present[0] ? grownup(state) : null,
  present[1] ? kid(state, 0) : null,
  present[2] ? kid(state, 1) : null,
];

/** Lets the snowman dance a while before pressing. */
const playAgain = (state: GameState) => state.phase === 'party' && state.phaseTime > 12 && beat(state, 1, 0);

function grownup(state: GameState): SeatInput {
  const { ball, phase, sleds, things, phaseTime } = state;
  if (phase === 'roll') {
    let heave = false;
    for (const t of thingsBetween(things, ball.s, ball.s + ball.r + 3)) if (t.type === 'wall' && !t.broken) heave = true;
    return press(steerBall(state), 0, heave && ball.heaveCooldown === 0);
  }
  if (phase === 'decorate') {
    const alone = !sleds[0].present && !sleds[1].present;
    return press(Math.sin(phaseTime * 0.35) * 0.6, 0, alone && beat(state, 2.5, 0));
  }
  return press(0, 0, playAgain(state));
}

function kid(state: GameState, index: KidIndex): SeatInput {
  if (state.phase === 'roll') return sledding(state, index);
  if (state.phase !== 'decorate') return press(0, 0, playAgain(state));
  // Wander over the snowman and stick something on every few seconds, like a child choosing a place.
  const { phaseTime: t, snowman } = state;
  const cursor = snowman.cursor[index];
  const x = 0.75 * Math.sin(t * 0.55 + index * 2.6), v = 0.58 + 0.36 * Math.sin(t * 0.8 + index * 1.3);
  return press(clamp((x - cursor.x) * 3, -1, 1), clamp((cursor.v - v) * 4, -1, 1),
    state.sleds[index].bag.length > 0 && beat(state, 5, 1 + index * 2.2));
}

function sledding(state: GameState, index: KidIndex): SeatInput {
  const sled = state.sleds[index];
  let goal: number | null = null, hop = false;
  for (const t of thingsBetween(state.things, sled.s - 1, sled.s + 32)) {
    const mine = t.type === 'item' && !t.taken && t.kid === index;
    if (mine && t.h > 1 && t.h < 2.4 && t.s - sled.s < 3.6 && t.s - sled.s > 1.5 && Math.abs(t.x - sled.x) < 3) hop = true;
    if (goal !== null) continue;
    if (mine) goal = t.x;
    else if (t.type === 'gate' && !t.rung[index]) goal = t.bellX[index];
    else if (t.type === 'ramp' && t.kid === index && t.s > sled.s) goal = t.x;
  }
  const x = goal === null ? 0 : clamp((goal - sled.x) * 0.6, -1, 1);
  return press(Math.abs(x) < 0.08 ? 0 : x, 0, hop && !sled.airborne && sled.h < 0.1);
}
