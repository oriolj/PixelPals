import { readdirSync, readFileSync } from 'node:fs';
import { describe, expect, it, vi } from 'vitest';
import {
  CRANE, FLIGHT, JOBS, KIDS, LAMPS, NUDGE, PADS, PIECES, ROAD_END, SIT_SECONDS, SLEEP, SLOTS, STAND_SECONDS, STOMP_SECONDS,
  TASKS, TASK_COUNT, TICK, roadX, stationS,
  type GameEvent, type GameState, type Inputs, type Present, type Screen, type SeatInput,
} from '../src/contract.ts';
import { createSim, startAt } from '../src/sim/index.ts';
import { A, ALL, bot, CREWS, idle, input, masher, play, run, type Player } from './simPlay.ts';

const count = (events: GameEvent[], type: GameEvent['type'], kid?: number) =>
  events.filter((e) => e.type === type && (kid === undefined || ('kid' in e && e.kid === kid))).length;
const seeds = (n: number) => Array.from({ length: n }, (_, i) => i * 97 + 1);
const ticks = (seconds: number) => Math.round(seconds / TICK);
const minutes = (from: number, to: number) => ({ from: from * 60, to: to * 60 });

function numbersIn(value: unknown, path = 'state'): void {
  if (typeof value === 'number') { if (!Number.isFinite(value)) throw new Error(`${path} is ${value}`); }
  else if (value && typeof value === 'object') for (const [k, v] of Object.entries(value)) numbersIn(v, `${path}.${k}`);
}

const KID_ANSWERS = ['toss', 'extra', 'lift', 'tap', 'star'], HAND_ANSWERS = ['fit', 'miss', 'lamp', 'hand', 'caught', 'hum'];

/** Fails on anything a player would see as broken, and on a press without an answer. */
function healthy() {
  let lastS = 0, still = 0;
  return (s: GameState, events: GameEvent[], inputs: Inputs) => {
    const { giant, crane } = s, at = `at ${s.time.toFixed(2)} in ${s.phase}`;
    numbersIn({ giant, crane, job: s.job, builders: s.builders });
    if (giant.s < lastS || giant.s > ROAD_END) throw new Error(`the giant jumped to ${giant.s} ${at}`);
    if (giant.s - lastS > 0.1) throw new Error(`the giant slid ${at}`);
    if (Math.abs(giant.x - roadX(giant.s)) > NUDGE + 1e-6) throw new Error(`off the road ${at}`);
    if (Math.abs(giant.lean) > 1 || giant.hop < 0 || giant.hop > 3 || giant.groove < 0 || giant.groove > 1) throw new Error(`bad pose ${at}`);
    if (giant.sit < 0 || giant.sit > SIT_SECONDS || giant.legs.some((l) => l.swing < 0 || l.swing > 1)) throw new Error(`bad legs ${at}`);
    if (crane.x < CRANE.minX || crane.x > CRANE.maxX || crane.y < CRANE.minY || crane.y > CRANE.maxY) throw new Error(`crane ${at}`);
    still = s.phase === 'walk' && giant.s === lastS ? still + TICK : 0;
    if (still > 9) throw new Error(`stuck ${at}`);
    lastS = giant.s;
    for (const kid of KIDS) {
      if (inputs[kid + 1]?.aPressed && !events.some((e) => KID_ANSWERS.includes(e.type) && 'kid' in e && e.kid === kid)) throw new Error(`kid ${kid} unheard ${at}`);
    }
    if (inputs[0]?.aPressed && !events.some((e) => HAND_ANSWERS.includes(e.type))) throw new Error(`grown-up unheard ${at}`);
  };
}

/** Every phase, job and part once and in order, and the same amount of everything for both kids. */
function complete(s: GameState, events: GameEvent[]) {
  expect(s.done).toBe(true);
  const phases = events.filter((e) => e.type === 'phase').map((e) => `${e.phase}${e.leg}`);
  const road = s.tasks.flatMap((_, i) => [`walk${i}`, `task${i}`]);
  expect(phases).toEqual(['build0', 'stand0', ...road, `walk${TASK_COUNT}`, `dance${TASK_COUNT}`, `sleep${TASK_COUNT}`]);
  expect(events.filter((e) => e.type === 'step').map((e) => `${e.task}${e.step}`)).toEqual(s.tasks.flatMap((t) => JOBS[t].map((_, i) => `${t}${i}`)));
  expect(events.filter((e) => e.type === 'taskDone').map((e) => e.task)).toEqual(s.tasks);
  expect(events.filter((e) => e.type === 'fit').map((e) => e.piece)).toEqual([...PIECES]);
  expect(events.filter((e) => e.type === 'lamp').length).toBe(LAMPS * (TASK_COUNT + 1));
  for (const kid of KIDS) {
    expect(s.builders[kid].placed.length).toBe(SLOTS.length);
    expect(count(events, 'toss', kid)).toBe(SLOTS.length);
    expect(count(events, 'halfDone', kid)).toBe(1);
    expect(count(events, 'bloom', kid)).toBe(PADS * (TASK_COUNT + 1));
  }
  expect(count(events, 'count', 0)).toBe(count(events, 'count', 1));
  expect(count(events, 'kick', 0)).toBe(count(events, 'kick', 1));
  expect(count(events, 'kick')).toBe(s.tasks.includes('catch') ? 4 : 0);
  expect(count(events, 'caught') + count(events, 'bonk')).toBe(count(events, 'throw'));
  expect(count(events, 'jumpLand')).toBeLessThanOrEqual(count(events, 'jump'));
}

function sitsAreRare(sits: number[]) {
  sits.slice(1).forEach((t, i) => expect(t - sits[i]).toBeGreaterThan(12));
}

function lasts(time: number, { from, to }: { from: number; to: number }) {
  expect(time).toBeGreaterThan(from);
  expect(time).toBeLessThan(to);
}

vi.setConfig({ testTimeout: 40_000 }); // dozens of whole runs each: slow on a busy machine

describe('a whole run', () => {
  it('is identical for the same seed and inputs', () => {
    const a = play(5, masher(9)), b = play(5, masher(9));
    expect(a.state).toEqual(b.state);
    expect(a.events).toEqual(b.events);
    expect(play(6, masher(9)).state).not.toEqual(a.state);
  });

  it('with the bot lasts 5 to 6.5 minutes and goes well', () => {
    for (const seed of seeds(12)) {
      const r = play(seed, bot, ALL, healthy());
      complete(r.state, r.events);
      lasts(r.time, minutes(5, 6.5));
      lasts(r.phases.build, { from: 45, to: 75 });
      lasts(r.phases.sleep, { from: 20, to: SLEEP.end });
      expect(r.sits.length).toBeLessThanOrEqual(2);
      expect(r.events.filter((e) => e.type === 'lamp' && !e.missed).length).toBeGreaterThanOrEqual(12);
      expect(count(r.events, 'caught')).toBeGreaterThanOrEqual(count(r.events, 'throw') / 2);
    }
  });

  it('finishes with idle players and with mashing ones in 3 to 10 minutes', () => {
    for (const seed of seeds(12)) for (const player of [idle, masher(seed)]) {
      const r = play(seed, player, ALL, healthy());
      complete(r.state, r.events);
      lasts(r.time, minutes(3, 10));
      sitsAreRare(r.sits);
    }
  });

  it('works with every combination of empty seats', () => {
    for (const crew of CREWS) for (const player of [bot, idle, masher(3)]) {
      const r = play(11, player, crew, healthy());
      complete(r.state, r.events);
      lasts(r.time, minutes(3, 10));
      sitsAreRare(r.sits);
      if (!crew[0]) expect(r.sits).toEqual([]);
      expect(r.state.present).toEqual(crew);
    }
  });

  it('is safe when seats fill and empty all the time', () => {
    for (const seed of seeds(8)) {
      const player = masher(seed), here: Present = [true, true, true];
      let n = 0;
      const comeAndGo: Player = (s) => {
        if (++n % 170 === 0) { const seat = (n / 170) * 7 % 3; here[seat] = !here[seat]; }
        return player(s, here);
      };
      const r = play(seed, comeAndGo, ALL, healthy());
      complete(r.state, r.events);
      lasts(r.time, minutes(3, 10));
    }
  });

  it('ignores nonsense from a broken pad', () => {
    for (const bad of [input({ x: NaN, y: Infinity }), input({ x: -Infinity, y: NaN, a: true, aPressed: true }), input({ x: 1e9, y: -1e9 })]) {
      const r = play(3, () => [bad, bad, bad], ALL, healthy());
      complete(r.state, r.events);
      numbersIn(r.state);
    }
  });

  it('picks four different jobs, in an order that depends on the seed', () => {
    const orders = seeds(40).map((seed) => createSim(seed, ALL).state.tasks);
    for (const tasks of orders) expect(new Set(tasks).size).toBe(TASK_COUNT);
    expect(new Set(orders.map(String)).size).toBeGreaterThan(20);
    expect(new Set(orders.flat()).size).toBe(TASKS.length);
  });

  it('never uses the clock or unseeded chance', () => {
    const dir = new URL('../src/sim/', import.meta.url);
    for (const file of readdirSync(dir)) expect(readFileSync(new URL(file, dir), 'utf8')).not.toMatch(/Math\.random|Date\b|performance\./);
  });
});

describe('the road', () => {
  it('keeps clear of the stations and gives both kids the same', () => {
    for (const seed of seeds(20)) {
      const { pads, lamps, puddles } = createSim(seed, ALL).state;
      for (const list of [pads, lamps, puddles]) {
        const at = list.map((t) => t.s);
        expect(at).toEqual([...at].sort((a, b) => a - b));
        for (const s of at) {
          const next = Math.ceil(s / 60) * 60, last = next - 60;
          expect(s).toBeGreaterThanOrEqual(last === 0 ? 6 : last + 22);
          expect(s).toBeLessThanOrEqual(next - 5);
        }
      }
      expect(pads.filter((p) => p.kid === 0).length).toBe(PADS * (TASK_COUNT + 1));
      expect(pads.length).toBe(PADS * (TASK_COUNT + 1) * 2);
      for (const l of lamps) {
        expect(Math.abs(l.ax)).toBeGreaterThanOrEqual(0.5);
        expect(Math.abs(l.ax)).toBeLessThanOrEqual(0.8);
        // A place the arrow keys can reach: straight to the side, or the corner.
        const x = Math.abs(l.ax), corner = Math.SQRT1_2;
        expect(Math.min(Math.hypot(x - 1, l.ay), Math.hypot(x - corner, l.ay - corner))).toBeLessThan(0.48);
      }
    }
  });
});

describe('building', () => {
  const steps = (sim: ReturnType<typeof createSim>, seconds: number, kid: (i: number) => SeatInput, grownup: (i: number) => SeatInput = () => input()) => {
    const events: GameEvent[] = [];
    for (let i = 0; i < ticks(seconds); i++) events.push(...sim.step([grownup(i), kid(i), input()]));
    return events;
  };

  it('crosses the row in about 1.2 s and settles on a crate', () => {
    const sim = createSim(1, ALL), b = sim.state.builders[0];
    steps(sim, 1, () => input({ x: -1 }));
    expect(b.x).toBe(-1);
    steps(sim, 1.22, () => input({ x: 1 }));
    expect(b.x).toBe(1);
    steps(sim, 0.4, () => input({ x: -1 }));
    steps(sim, 1, () => input());
    expect(b.x).toBeCloseTo(b.crate / 2 - 1, 2);
  });

  it('tosses at once, remembers a quick second press, and repeats while held', () => {
    const sim = createSim(1, ALL);
    expect(count(sim.step([input(), A, input()]), 'toss', 0)).toBe(1);
    steps(sim, 0.05, () => input());
    const quick = steps(sim, 0.4, (i) => (i ? input() : A));
    expect(count(quick, 'toss', 0)).toBe(1);
    const held = steps(sim, 2, () => input({ a: true }));
    expect(count(held, 'toss', 0)).toBeGreaterThanOrEqual(4);
    expect(count(held, 'toss', 0)).toBeLessThanOrEqual(5);
  });

  it('a wrong drop bounces back, and a piece never takes longer than 25 s', () => {
    const sim = createSim(1, ALL), { crane } = sim.state;
    steps(sim, 3, () => input(), () => input({ x: 1 }));
    expect(count(steps(sim, 0.1, () => input(), (i) => (i ? input() : A)), 'miss')).toBe(1);
    expect(crane.bounce).toBeGreaterThan(0);
    steps(sim, 0.8, () => input());
    expect(crane.bounce).toBe(-1);
    let since = 0, longest = 0;
    const stubborn: Player = () => [input({ x: 1, y: -1 }), input(), input()];
    run(createSim(2, ALL), stubborn, ALL, (s, events) => {
      since = events.some((e) => e.type === 'fit') ? 0 : since + TICK;
      longest = Math.max(longest, since);
    }, (s) => s.crane.piece === PIECES.length);
    expect(longest).toBeLessThan(25);
  });

  it('an empty crane needs about 7 s per piece', () => {
    const r = run(createSim(2, [false, true, true]), bot, [false, true, true], undefined, (s) => s.crane.piece === PIECES.length);
    lasts(r.time / PIECES.length, { from: 6, to: 9 });
  });
});

describe('walking', () => {
  /** The two kids press on their own beats, the grown-up is not there. */
  const walk = (seconds: number, blue: (i: number) => boolean, orange: (i: number) => boolean) => {
    const sim = startAt(1, ALL, 'walk'), events: GameEvent[] = [];
    for (let i = 0; i < ticks(seconds); i++) events.push(...sim.step([null, blue(i) ? A : input(), orange(i) ? A : input()]));
    return { s: sim.state, events };
  };
  const every = (n: number, offset = 0) => (i: number) => i % n === offset;
  const never = () => false;

  it('lifts in the same tick and lands after one stomp', () => {
    const sim = startAt(1, ALL, 'walk');
    expect(count(sim.step([null, A, input()]), 'lift', 0)).toBe(1);
    expect(sim.state.giant.legs[0].swing).toBeGreaterThan(0);
    let landed = 0;
    for (let i = 1; !landed; i++) if (count(sim.step([null, input(), input()]), 'stomp', 0)) landed = i;
    expect(landed * TICK).toBeCloseTo(STOMP_SECONDS, 1);
  });

  it('is faster with two legs in turns than with one, and mashing moves too', () => {
    const together = walk(4.5, every(64), every(64, 32)), one = walk(4.5, every(32), never);
    const mashed = walk(4.5, every(5), every(7));
    expect(together.s.giant.s).toBeGreaterThan(one.s.giant.s * 1.5);
    expect(one.s.giant.s).toBeGreaterThan(2);
    expect(mashed.s.giant.s).toBeGreaterThan(5);
    expect(together.events.filter((e) => e.type === 'stomp').every((e) => e.stride === 'long')).toBe(true);
    expect(together.s.giant.groove).toBeGreaterThan(0.5);
    expect(one.s.giant.groove).toBe(0);
  });

  it('jumps when both press together', () => {
    for (const late of [0, 4, 8]) {
      let top = 0;
      const sim = startAt(1, ALL, 'walk'), events: GameEvent[] = [];
      for (let i = 0; i < 60; i++) {
        events.push(...sim.step([null, i === 0 ? A : input(), i === late ? A : input()]));
        top = Math.max(top, sim.state.giant.hop);
      }
      expect([count(events, 'jump'), count(events, 'jumpLand')]).toEqual([1, 1]);
      expect(top).toBeGreaterThan(1);
      expect(sim.state.giant.hop).toBe(0);
      expect(sim.state.giant.s).toBeGreaterThan(2);
    }
    expect(count(walk(2, every(60), every(60, 20)).events, 'jump')).toBe(0);
  });

  it('an empty leg answers, a resting one after 5 s', () => {
    const sim = startAt(1, [false, true, false], 'walk');
    const events: GameEvent[] = [];
    for (let i = 0; i < 300; i++) events.push(...sim.step([null, i % 66 === 0 ? A : input(), null]));
    expect(count(events, 'stomp', 1)).toBeGreaterThanOrEqual(4);
    expect(sim.state.giant.legs[1].auto).toBe(true);
    const resting = walk(8, never, never);
    expect(resting.s.giant.s).toBeGreaterThan(2);
    expect(walk(4.8, never, never).s.giant.s).toBe(0);
  });

  it('sits down when nobody balances, gets up by itself, and not too often', () => {
    let seen = 0, walked = 0;
    for (const seed of seeds(8)) for (const kids of [bot, masher(seed)]) {
      const r = play(seed, (s, p) => { const i = kids(s, p); i[0] = input({ y: 0.5 }); return i; }, ALL, healthy());
      complete(r.state, r.events);
      expect(count(r.events, 'getUp')).toBe(count(r.events, 'sit'));
      sitsAreRare(r.sits);
      if (kids === bot) { seen += r.sits.length; walked += r.phases.walk; }
    }
    lasts(walked / seen, { from: 15, to: 35 });
  });

  it('gets up sooner when the kids stomp', () => {
    const sitFor = (press: boolean) => {
      const sim = startAt(1, ALL, 'walk');
      let sat = 0;
      for (let i = 0; i < 3000; i++) {
        const sitting = sim.state.giant.sit > 0, now = sitting ? press && i % 12 === 0 : i % 32 === 0;
        sim.step([input({ x: 1 }), now ? A : input(), input()]);
        if (sitting) sat += TICK;
        if (sat && sim.state.giant.sit === 0) break;
      }
      return sat;
    };
    expect(sitFor(false)).toBeCloseTo(SIT_SECONDS, 1);
    lasts(sitFor(true), { from: 0.5, to: 2 });
  });
});

describe('jobs', () => {
  it('a kick waits for its kid, and helps after 5 s', () => {
    const sim = startAt(1, ALL, 'catch'), s = sim.state;
    while (s.job.step === 0) sim.step([input(), input(), input()]);
    let waited = 0;
    while (s.job.legs[0] === 0) { sim.step([input(), input(), A]); waited += TICK; }
    lasts(waited, { from: 5, to: 6 });
  });

  it('catches a good press and bonks without one', () => {
    for (const good of [true, false]) {
      const sim = startAt(1, ALL, 'catch'), s = sim.state, events: GameEvent[] = [];
      while (s.job.step === 0) {
        const { target, t } = s.job, { aim } = s.giant;
        const to = (d: number) => Math.max(-1, Math.min(1, d * 4));
        const pressed = good && s.job.hand === 0 && Math.abs(t - FLIGHT) < TICK;
        events.push(...sim.step([target ? input({ x: to(target.x - aim.x), y: to(aim.y - target.y), a: pressed, aPressed: pressed }) : input(), input(), input()]));
      }
      expect(count(events, 'throw')).toBe(1);
      expect(count(events, good ? 'caught' : 'bonk')).toBe(1);
      expect(s.job.caught).toBe(good);
    }
  });
});

describe('the end', () => {
  it('kids put stars up, and a press ends it only after a while', () => {
    const sim = startAt(1, ALL, 'sleep'), s = sim.state;
    let time = 0, stars = 0;
    for (let i = 0; !s.done; i++) {
      const events = sim.step([input(), i % 20 ? input() : A, input()]);
      stars += count(events, 'star', 0);
      time += TICK;
    }
    expect(s.stars).toEqual([12, 0]);
    expect(stars).toBeGreaterThan(12);
    lasts(time, { from: SLEEP.free - 0.1, to: SLEEP.free + 0.5 });
  });
});

describe('startAt', () => {
  const screens: Screen[] = ['build', 'stand', 'walk', 'dance', 'sleep', ...TASKS];
  it('starts every screen with a finished giant, announces it once and plays to the end', () => {
    for (const screen of screens) for (const crew of [ALL, [false, false, false] as Present]) {
      const sim = startAt(7, crew, screen), s = sim.state;
      const job = (TASKS as readonly string[]).includes(screen);
      expect(s.phase).toBe(job ? 'task' : screen);
      if (job) { expect(s.tasks[0]).toBe(screen); expect(s.giant.s).toBe(stationS(0)); }
      expect(new Set(s.tasks).size).toBe(TASK_COUNT);
      if (screen !== 'build') {
        expect(s.crane.piece).toBe(PIECES.length);
        for (const b of s.builders) { expect(b.placed.length).toBe(SLOTS.length); expect(new Set(b.placed).size).toBeGreaterThan(1); }
      }
      expect(count(sim.step([null, null, null]), 'phase')).toBe(1);
      expect(run(sim, bot, crew).state.done).toBe(true);
    }
  });

  it('stands up without any input', () => {
    const r = run(startAt(7, ALL, 'stand'), idle, ALL, undefined, (s) => s.phase !== 'stand');
    expect(r.time).toBeCloseTo(STAND_SECONDS, 1);
  });
});
