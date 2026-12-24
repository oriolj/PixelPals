import { describe, expect, it, vi } from 'vitest';
import { Players } from '@shared/input/players.ts';
import { createRng } from '@shared/rng.ts';
import { Extras } from '@shared/runtime/extras.ts';
import { LAMPS, PADS, PIECES, TASK_COUNT, TICK, type GameState, type Inputs, type Present } from '../src/contract.ts';
import { Contest } from '../src/contest.ts';
import { createSim } from '../src/sim/index.ts';
import { POINTS, Score } from '../src/sim/score.ts';
import { A, ALL, bot, idle, input, masher, run, type Player } from './simPlay.ts';

const SEEDS = Array.from({ length: 12 }, (_, i) => i * 97 + 1);
const FLOWERS = 2 * PADS * (TASK_COUNT + 1);
const MOST = PIECES.length * POINTS.piece + FLOWERS * (POINTS.flower + POINTS.stride + POINTS.groove)
  + LAMPS * (TASK_COUNT + 1) * POINTS.lamp + TASK_COUNT * POINTS.job;

function scoreOf(seed: number, player: Player, present: Present = ALL): number {
  const score = new Score();
  run(createSim(seed, present), player, present, (s, events, inputs) => {
    const before = score.value;
    score.add(s, events, inputs);
    if (score.value < before || !Number.isInteger(score.value)) throw new Error(`score went from ${before} to ${score.value}`);
  });
  return score.value;
}
/** The bot in these seats, somebody else's hands in the others. */
const mixed = (bots: Present, others: Player): Player => (s, present) => {
  const a = bot(s, present), b = others(s, present);
  return bots.map((yes, i) => (yes ? a[i] : b[i])) as Inputs;
};
/** People: the children come `loose` (0..1) off the beat, and the grown-up looks away for 4 s that often. */
function people(seed: number, loose: number): Player {
  const rng = createRng(seed);
  let away = 0;
  let turn = 0, wait = 0.5;
  return (s, present) => {
    const now = bot(s, present);
    if ((away -= TICK) < -4) away = rng() < loose ? 4 : 0;
    if (away > 0) now[0] = input();
    if (s.phase === 'build') return now;
    now[1] = input();
    now[2] = input();
    if ((wait -= TICK) <= 0) {
      now[1 + turn] = A;
      if (rng() > loose * 0.3) turn = 1 - turn; // sometimes the same one again
      wait = 0.55 * (1 + (rng() * 2 - 1) * loose);
    }
    return now;
  };
}
const all = (player: (seed: number) => Player, present?: Present) => SEEDS.map((seed) => scoreOf(seed, player(seed), present));
const mean = (list: number[]) => list.reduce((a, b) => a + b, 0) / list.length;
const GOOD = all(() => bot);

vi.setConfig({ testTimeout: 40_000 }); // whole runs

describe('the score', () => {
  it('is nothing for what the game does by itself', () => {
    expect(new Set(all(() => idle))).toEqual(new Set([0]));
    expect(new Set(all(() => bot, [false, false, false]))).toEqual(new Set([0]));
  });

  it('is good for a crew that plays well, whichever jobs it gets', () => {
    for (const n of GOOD) { expect(n).toBeGreaterThan(MOST * 0.6); expect(n).toBeLessThanOrEqual(MOST); }
  });

  it('grows with how well a crew plays, and differs from run to run', () => {
    const crews = [0.2, 0.5, 0.9].map((loose) => all((n) => people(n, loose)));
    const [neat, usual, wild] = crews.map(mean);
    expect(neat).toBeGreaterThan(usual * 1.1);
    expect(usual).toBeGreaterThan(wild * 1.1);
    for (const crew of crews) expect(new Set(crew).size).toBeGreaterThan(SEEDS.length / 2);
  });

  it('is poor for hammering, by everybody or by the children', () => {
    const good = mean(GOOD), hammered = mean(all(masher)), children = mean(all((n) => mixed([true, false, false], masher(n))));
    expect(hammered).toBeLessThan(good * 0.4);
    expect(children).toBeLessThan(good * 0.75);
  });

  it('an empty or resting seat earns nothing, and the others still do', () => {
    const good = mean(GOOD);
    for (const away of [0, 1, 2]) {
      const here = [0, 1, 2].map((seat) => seat !== away) as Present;
      const empty = mean(all(() => bot, here)), resting = mean(all(() => mixed(here, () => [input(), input(), input()])));
      for (const n of [empty, resting]) { expect(n).toBeGreaterThan(0); expect(n).toBeLessThan(good * 0.85); }
    }
  });
});

describe('the contest', () => {
  const setup = (on: boolean) => {
    const extras = new Extras(new Players({ target: new EventTarget() as Window }), { slug: 'x', kind: 'points', storage: null, search: '' });
    extras.contest = on;
    return { extras, contest: new Contest(extras) };
  };
  /** A bot run through the contest, like main.ts does it; `until` stops it early. */
  const playIt = (contest: Contest, seed: number, until: (s: GameState) => boolean = () => false) => {
    const sim = createSim(seed, ALL);
    contest.begin();
    run({ state: sim.state, step: (inputs) => contest.step(sim, inputs) }, bot, ALL, undefined, until);
  };

  it('keeps a finished run once, with its crew, and starts the next one from nothing', () => {
    const { extras, contest } = setup(true);
    playIt(contest, 1);
    expect(extras.board).toEqual([{ value: GOOD[0], crew: ALL }]);
    playIt(contest, 1);
    expect(extras.board.map((r) => r.value)).toEqual([GOOD[0], GOOD[0]]);
  });

  it('keeps nothing of a run that was left, even in the dance, or when it is off', () => {
    const { extras, contest } = setup(true);
    playIt(contest, 1, (s) => s.phase === 'dance' && s.phaseTime > 5);
    extras.hide();
    expect(extras.board).toEqual([]);
    const off = setup(false);
    playIt(off.contest, 1);
    expect(off.extras.board).toEqual([]);
    expect(off.extras.running).toBe(false);
  });
});
