import { describe, expect, it } from 'vitest';
import {
  BALL_R_MAX, BALL_R_MIN, BALL_R_START, HALF_WIDTH, ROUND_LENGTH, TICK,
  type GameEvent, type GameState, type Inputs, type Present, type SeatInput,
} from '../src/contract.ts';
import { botInputs } from '../src/sim/bot.ts';
import { createSim, startAt } from '../src/sim/index.ts';
import { ALL, bot, CREWS, idle, input, masher, play, rounds } from './simPlay.ts';

const count = (events: GameEvent[], type: GameEvent['type']) => events.filter((e) => e.type === type).length;
const seeds = (n: number) => Array.from({ length: n }, (_, i) => i * 97 + 1);
const A = input({ a: true, aPressed: true });

/** Each ball smaller than the one under it, however they were rolled. */
function pileLooksRight(state: GameState) {
  const [base, belly, head] = state.snowman.radii;
  expect(belly).toBeLessThan(base);
  expect(head).toBeLessThan(belly);
  expect(head).toBeGreaterThan(0.4);
}

/** Fails on anything a player would see as broken. */
function healthy() {
  let still = 0, lastS = 0, lastRound = 0;
  return (s: GameState) => {
    const { ball, sleds } = s;
    const numbers = [ball.s, ball.x, ball.vs, ball.vx, ball.r, ball.roll, ball.bump, ball.heave, s.stars, s.snowman.turn,
      ...sleds.flatMap((k) => [k.s, k.x, k.h, k.vx, k.vh, k.spin, k.wobble])];
    if (!numbers.every(Number.isFinite)) throw new Error(`not finite at ${s.time}`);
    if (Math.abs(ball.x) > HALF_WIDTH - ball.r || ball.r < BALL_R_MIN || ball.r > BALL_R_MAX) throw new Error(`ball out of bounds at ${s.time}`);
    if (s.phase !== 'roll') return;
    for (const k of sleds) {
      const away = k.s - ball.s;
      if (Math.abs(k.x) > HALF_WIDTH || k.h < 0 || k.h > 8 || away > 14 || away < -12) throw new Error(`sled lost: ${away} at ${s.time}`);
      const d = Math.hypot(away, k.x - ball.x);
      if (k.present && k.h < 0.5 && d < ball.r * 0.6) throw new Error(`sled under the ball at ${s.time}`);
    }
    if (s.round !== lastRound || ball.s > lastS + 0.5) { lastS = ball.s; lastRound = s.round; still = 0; }
    else if ((still += TICK) > 4.5) throw new Error(`stalled at ${ball.s} in round ${s.round}`);
  };
}

/** Every gate the ball went past was open, every bell rang once, every phase came once. */
function eventsOnce(events: GameEvent[]) {
  const phases = events.filter((e) => e.type === 'phase').map((e) => `${e.phase}${e.round}`);
  expect(phases).toEqual(['roll0', 'arrive0', 'roll1', 'arrive1', 'roll2', 'arrive2', 'decorate2', 'party2']);
  expect(events.filter((e) => e.type === 'stack').map((e) => e.index)).toEqual([0, 1, 2]);
  expect(count(events, 'alive')).toBe(1);
  expect(count(events, 'gateOpen')).toBe(4);
  expect(count(events, 'wallBreak')).toBeLessThanOrEqual(4);
  expect(count(events, 'bell')).toBeLessThanOrEqual(8);
}

describe('a whole run', () => {
  it('is identical for the same seed and inputs', () => {
    const a = play(5, masher(9)), b = play(5, masher(9));
    expect(a.sim.state).toEqual(b.sim.state);
    expect(a.events).toEqual(b.events);
    expect(play(6, masher(9)).sim.state).not.toEqual(a.sim.state);
  });

  it('finishes and grows with idle players', () => {
    for (const seed of seeds(12)) {
      const run = play(seed, idle, ALL, healthy());
      expect(run.sim.state.done).toBe(true);
      eventsOnce(run.events);
      pileLooksRight(run.sim.state);
      for (const r of run.radii) expect(r).toBeGreaterThan(BALL_R_START);
      expect(run.decorateTime).toBeCloseTo(90, 0);
    }
  });

  it('survives button mashing', () => {
    for (const seed of seeds(40)) {
      const run = play(seed, masher(seed), ALL, healthy());
      expect(run.sim.state.done).toBe(true);
      eventsOnce(run.events);
      pileLooksRight(run.sim.state);
      expect(Math.max(...run.roundTimes)).toBeLessThan(80);
      const jumps = run.events.filter((e) => e.type === 'jump').length, lands = count(run.events, 'land');
      // A hop caught by a ramp launches again without landing.
      expect(lands).toBeGreaterThan(jumps * 0.95);
    }
  });

  it('works with every combination of empty seats', () => {
    for (const crew of CREWS) for (const player of [bot, idle, masher(3)]) {
      const run = play(11, player, crew, healthy());
      const s = run.sim.state;
      if (crew.some(Boolean)) expect(s.done).toBe(true); else expect(s.phase).toBe('party');
      eventsOnce(run.events);
      pileLooksRight(run.sim.state);
      const kids = [crew[1], crew[2]], alone = !crew[1] && !crew[2];
      kids.forEach((here, k) => {
        if (here || alone) expect(run.bags[k]).toBeGreaterThanOrEqual(4);
        else { expect(run.bags[k]).toBe(0); expect(s.snowman.stuck.some((t) => t.kid === k)).toBe(false); }
      });
      if (alone && crew[0] && player === bot) expect(s.snowman.stuck.length).toBeGreaterThanOrEqual(8);
    }
  });

  it('with the bot lasts 4 to 7 minutes and goes well', () => {
    for (const seed of seeds(12)) {
      const run = play(seed, bot, ALL, healthy());
      eventsOnce(run.events);
      pileLooksRight(run.sim.state);
      expect(run.time).toBeGreaterThan(240);
      expect(run.time).toBeLessThan(420);
      for (const t of run.roundTimes) { expect(t).toBeGreaterThan(50); expect(t).toBeLessThan(65); }
      for (const r of run.radii) { expect(r).toBeGreaterThan(2); expect(r).toBeLessThan(3.2); }
      for (const k of [0, 1]) expect(run.items[k] / run.offered[k]).toBeGreaterThan(0.75);
      expect(count(run.events, 'twinJump')).toBeGreaterThanOrEqual(3);
      expect(run.sim.state.snowman.stuck.length).toBe(run.bags[0] + run.bags[1]);
    }
  });

  it('ignores nonsense from a broken pad', () => {
    const sim = createSim(1, ALL);
    const bad = input({ x: NaN, y: Infinity });
    for (let i = 0; i < 3000; i++) { sim.step([bad, bad, bad]); healthy()(sim.state); }
    expect(sim.state.ball.s).toBeGreaterThan(300);
  });
});

describe('sleds', () => {
  const rollTo = (seconds: number, kid: (s: GameState) => SeatInput, seed = 1) => {
    const sim = createSim(seed, ALL), events: GameEvent[] = [];
    for (let i = 0; i < seconds / TICK; i++) events.push(...sim.step([input(), kid(sim.state), input()]));
    return { state: sim.state, events };
  };

  it('answer at once and cross the hill in front of the ball', () => {
    expect(rollTo(0.2, () => input({ x: -1 })).state.sleds[0].vx).toBeLessThan(-7.5);
    const { state } = rollTo(2.5, () => input({ x: 1 }));
    expect(state.sleds[0].x).toBeGreaterThan(9);
  });

  it('shift ahead and behind', () => {
    const ahead = rollTo(3, () => input({ y: -1 })).state, behind = rollTo(3, () => input({ y: 1 })).state;
    expect(ahead.sleds[0].s - ahead.ball.s).toBeGreaterThan(5);
    expect(behind.sleds[0].s - behind.ball.s).toBeLessThan(-2);
  });

  it('jump for about 0.8 s, and a press just before landing counts', () => {
    const sim = createSim(1, ALL);
    let air = 0, jumps = 0, pressed = false;
    for (let i = 0; i < 100; i++) {
      const kid = sim.state.sleds[0];
      const again = !pressed && kid.airborne && kid.vh < 0 && kid.h < 0.8;
      if (again) pressed = true;
      jumps += count(sim.step([input(), i === 0 || again ? A : input(), input()]), 'jump');
      if (jumps === 1 && kid.airborne) air += TICK;
    }
    expect(air).toBeGreaterThan(0.7);
    expect(air).toBeLessThan(0.9);
    expect(jumps).toBe(2);
  });

  it('turbo pads are there for both kids, and make the ball faster', () => {
    const sim = createSim(1, ALL);
    let turbos = 0, fastest = 0;
    for (let i = 0; i < 60 * 40; i++) {
      turbos += count(sim.step(botInputs(sim.state, ALL)), 'turbo');
      fastest = Math.max(fastest, sim.state.ball.turbo);
    }
    expect(turbos).toBeGreaterThan(0);
    expect(fastest).toBeGreaterThan(0.7);
  });

  it('can join in the middle of a run', () => {
    const present: Present = [true, true, false];
    const sim = createSim(4, present);
    for (let i = 0; i < 600; i++) sim.step(botInputs(sim.state, present));
    const orange = () => sim.state.things.filter((t) => t.type === 'item' && t.kid === 1).length;
    expect(orange()).toBe(0);
    present[2] = true;
    sim.state.sleds[1].present = true;
    while (sim.state.phase !== 'decorate') sim.step(botInputs(sim.state, present));
    expect(sim.state.sleds[1].bag.length).toBeGreaterThanOrEqual(4);
  });
});

describe('gates and walls', () => {
  /** A ball with nobody at the wheel, straight at the first thing of a type. */
  const meet = (type: 'wall' | 'gate', grownup: (s: GameState) => SeatInput) => {
    const present: Present = [true, false, false];
    const sim = createSim(2, present), s = sim.state;
    const target = s.things.find((t) => t.type === type)!;
    s.things = s.things.filter((t) => t === target);
    s.ball.s = target.s - 25;
    if (target.type === 'wall') target.x = 0;
    const events: GameEvent[] = [];
    let waited = 0;
    while (s.ball.s < target.s + 5) {
      events.push(...sim.step([grownup(s), null, null] as Inputs));
      if (s.ball.vs < 1.5 && s.phaseTime > 1) waited += TICK;
      if (waited > 5) throw new Error('stuck');
    }
    return { events, waited, target };
  };

  it('a wall cracks by leaning on it, sooner by heaving', () => {
    const lean = meet('wall', () => input());
    expect(lean.waited).toBeGreaterThan(0.5);
    expect(lean.waited).toBeLessThan(1.2);
    expect(count(lean.events, 'wallBreak')).toBe(1);
    const heave = meet('wall', (s) => (s.ball.s > 0 && s.things[0].s - s.ball.s < 3 ? A : input()));
    expect(heave.waited).toBe(0);
    expect(count(heave.events, 'wallBreak')).toBe(1);
  });

  it('bells of absent kids ring by themselves', () => {
    const { events, waited } = meet('gate', () => input());
    expect(count(events, 'bell')).toBe(2);
    expect(count(events, 'gateOpen')).toBe(1);
    expect(waited).toBe(0);
  });

  it('opens within 3 s of waiting when a kid never rings', () => {
    for (const seed of seeds(10)) {
      let waiting = 0, longest = 0;
      // The kids run away from their bells.
      play(seed, (s) => {
        const gate = s.things.find((t) => t.type === 'gate' && t.open === 0 && t.s > s.ball.s);
        const flee = (k: 0 | 1) => (gate?.type === 'gate' ? -Math.sign(gate.bellX[k]) : 0);
        const end = s.phase === 'party';
        return [end ? A : input(), input({ x: flee(0) }), input({ x: flee(1) })];
      }, ALL, (s) => {
        const at = s.phase === 'roll' && s.things.some((t) => t.type === 'gate' && t.open < 0.5 && Math.abs(t.s - s.ball.s) < s.ball.r + 0.1);
        waiting = at ? waiting + TICK : 0;
        longest = Math.max(longest, waiting);
      });
      expect(longest).toBeGreaterThan(1);
      expect(longest).toBeLessThanOrEqual(3);
    }
  });
});

describe('decorating', () => {
  it('ends when the grown-up says so, or about 2 s after the last thing', () => {
    const sim = startAt(3, ALL, 'decorate', 2);
    for (let i = 0; i < 90; i++) sim.step([input(), input(), input()]);
    sim.step([input({ startPressed: true }), input(), input()]);
    expect(sim.state.phase).toBe('party');

    const again = startAt(3, ALL, 'decorate', 2);
    let emptied = 0;
    for (let i = 0; again.state.phase === 'decorate' && i < 3600; i++) {
      again.step([input(), i % 12 ? input() : A, i % 12 ? input() : A]);
      if (!emptied && again.state.sleds.every((k) => !k.bag.length)) emptied = again.state.time;
    }
    expect(again.state.time - emptied).toBeCloseTo(2, 0);
  });

  it('does not wait for the things of a kid who is not there', () => {
    const present: Present = [true, false, false];
    const sim = startAt(4, present, 'roll', 1), s = sim.state;
    present[1] = s.sleds[0].present = true; // joins after the ball filled both bags
    let decorating = 0;
    for (let i = 0; s.phase !== 'party' && i < (10 * 60) / TICK; i++) {
      if (s.phase === 'decorate') decorating = s.phaseTime;
      sim.step(botInputs(s, present));
    }
    expect(s.sleds[1].bag.length).toBeGreaterThan(0);
    expect(decorating).toBeLessThan(90);
  });

  it('puts a thing where the cursor is, whichever way the snowman is turned', () => {
    const sim = startAt(3, ALL, 'decorate', 2), { snowman } = sim.state;
    snowman.turn = 1;
    snowman.cursor[0] = { x: 0.5, v: 0.8 };
    sim.step([input(), A, input()]);
    const [thing] = snowman.stuck;
    expect(Math.sin(thing.u + snowman.turn)).toBeCloseTo(0.5, 1);
    expect(thing.v).toBeCloseTo(0.8, 1);
  });

  it('parties for at least 6 s', () => {
    const sim = startAt(3, ALL, 'party', 2);
    let ticks = 0;
    while (!sim.state.done) { sim.step([input(), A, input()]); ticks++; }
    expect(ticks * TICK).toBeCloseTo(6, 0);
  });
});

describe('startAt', () => {
  it('reaches every phase with real contents and announces it once', () => {
    for (const phase of ['roll', 'arrive', 'decorate', 'party'] as const) for (const round of rounds) {
      const sim = startAt(7, ALL, phase, round), s = sim.state;
      const last = phase === 'decorate' || phase === 'party';
      expect([s.phase, s.round]).toEqual([phase, last ? 2 : round]);
      expect(s.snowman.radii.length).toBe(last ? 3 : round);
      const events = sim.step([null, null, null]);
      expect(count(events, 'phase')).toBe(1);
      expect(s.ball.s).toBeLessThan(ROUND_LENGTH + 20);
    }
  });
});
