import { describe, expect, it } from 'vitest';
import { TICK, type GameEvent, type GameState, type Inputs, type Present } from '../src/contract.ts';
import { startAt } from '../src/sim/index.ts';
import { ALL, bot, idle, masher, onlyA, play, type Player } from './simPlay.ts';

const BLUE: Present = [true, true, false], ORANGE: Present = [true, false, true], NOBODY: Present = [true, false, false];
const birdBlocks = (events: GameEvent[]): number => events.filter((e) => e.type === 'snap' && e.by === 'helper').length;
const away = (s: GameState): void => { if (s.helper.here || s.helper.active || s.helper.block) throw new Error(`the bird is here at ${s.time}`); };

describe('the bird switched off', () => {
  it('stays away, and the children finish without it: both, or either alone', () => {
    for (const crew of [ALL, BLUE, ORANGE, [false, true, false] as Present]) for (const seed of [1, 98, 195, 292, 389, 486]) {
      const run = play(seed, bot, crew, away, false);
      expect(run.sim.state.done, `${crew} ${seed}`).toBe(true);
      expect(birdBlocks(run.events)).toBe(0);
    }
  }, 60000);
  it('is no trap for children who only press A, or mash together', () => {
    for (const [player, crew] of [[onlyA, ALL], [onlyA, BLUE], [onlyA, ORANGE], [masher(5), ALL]] as [Player, Present][]) {
      expect(play(7, player, crew, away, false).sim.state.done, `${crew}`).toBe(true);
    }
  }, 60000);
  it('waits for idle children as long as they like', () => {
    const run = play(1, idle, ALL, away, false);
    expect(run.sim.state).toMatchObject({ done: false, leg: 0 });
  });
  it('still comes when there is no child at all: nobody else could build', () => {
    for (const player of [bot, idle]) for (const crew of [NOBODY, [false, false, false] as Present]) {
      const run = play(1, player, crew, undefined, false);
      expect(run.sim.state.done).toBe(true);
      expect(birdBlocks(run.events)).toBeGreaterThan(100);
    }
  });
  it('comes when the last child leaves, and goes when one joins', () => {
    const sim = startAt(3, ALL, 'waterfall', false);
    const go = (seconds: number, crew: Present): GameEvent[] => {
      const events: GameEvent[] = [];
      sim.seat(crew);
      for (let i = 0; i < seconds / TICK; i++) events.push(...sim.step(idle(sim.state, crew)));
      return events;
    };
    expect(birdBlocks(go(5, BLUE))).toBe(0);
    expect(sim.state.helper.here).toBe(false);
    expect(birdBlocks(go(20, NOBODY))).toBeGreaterThan(5);
    expect(sim.state.helper.here).toBe(true);
    go(1, ORANGE); // a block may still be in the air
    expect(sim.state.helper).toMatchObject({ here: false, active: false, block: null });
    expect(birdBlocks(go(60, ORANGE))).toBe(0);
  });
});

describe("the crew's clock", () => {
  const clock = (player: Player, crew = ALL, helper = true): number => {
    const run = play(2, player, crew, undefined, helper);
    expect(run.sim.state.done).toBe(true);
    return run.sim.state.clock;
  };
  it('is the seconds until the castle and one more for every block of the bird', () => {
    let castle = 0, birds = 0;
    const run = play(2, bot, BLUE, (s, events) => {
      birds += birdBlocks(events);
      if (!castle && s.phase === 'treasure') castle = s.time;
      if (castle) expect(s.clock).toBeCloseTo(castle + birds, 1); // and it stands still after that
    });
    expect(birds).toBeGreaterThan(10);
    expect(run.sim.state.clock).toBeCloseTo(castle + birds, 1);
  });
  it('is best for a crew that works, never for one that lets the bird do it', () => {
    const together = clock(bot), alone = clock(bot, BLUE), wild = clock(masher(3)), lazy = clock(idle);
    const driver: Player = (s, crew) => [bot(s, crew)[0], ...idle(s, crew).slice(1)] as Inputs;
    expect(together).toBeLessThan(alone);
    expect(alone).toBeLessThan(wild);
    expect(wild).toBeLessThan(lazy);
    for (const free of [clock(bot, NOBODY), clock(idle, [false, false, false]), clock(driver, BLUE)]) expect(free).toBeGreaterThan(alone * 1.1);
  }, 60000);
});
