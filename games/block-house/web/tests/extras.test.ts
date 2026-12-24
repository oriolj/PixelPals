/** The wolf's switch, and what the contest measures. */
import { describe, expect, it, vi } from 'vitest';
import { Players } from '@shared/input/players.ts';
import { Extras } from '@shared/runtime/extras.ts';
import { LOADS_CREATURE, LOADS_PER_DAY, TICK, type GameEvent, type GameState, type Present } from '../src/contract.ts';
import { createSim } from '../src/sim/index.ts';
import { ALL, bot, CREWS, idle, input, masher, play, type Player } from './simPlay.ts';

vi.setConfig({ testTimeout: 60_000 });

const byWolf = (e: GameEvent): boolean => e.type === 'wolfFetch' || (e.type === 'hit' && e.who === 'wolf') || (e.type === 'place' && e.by === 'wolf');
function whole({ sim: { state: s }, events }: ReturnType<typeof play>): void {
  expect(s.done).toBe(true);
  for (const creature of [false, true]) { // every cell once
    const cells = events.flatMap((e) => (e.type === 'place' && e.creature === creature ? e.cells : []));
    expect(cells.length).toBe((creature ? s.creature : s.house).plan.length);
    expect(new Set(cells).size).toBe(cells.length);
  }
}

describe('the wolf switched off', () => {
  it('is not in the game while both children play, and the run still ends', () => {
    for (const present of [ALL, [false, true, true]] as Present[]) for (const seed of [1, 98, 195]) for (const player of [bot, idle, masher(seed)]) {
      let seen = false;
      const run = play(seed, player, present, (s) => { seen ||= s.wolf.here || s.wolf.carry !== null; }, false);
      whole(run);
      expect(seen).toBe(false);
      expect(run.events.some(byWolf)).toBe(false);
    }
  });
  it('still works for a missing child, in every crew', () => {
    for (const present of CREWS.filter((c) => !c[1] || !c[2])) for (const seed of [1, 98]) {
      let always = true;
      const run = play(seed, bot, present, (s) => { always &&= s.wolf.here; }, false);
      whole(run);
      expect(always).toBe(true);
      const loads = run.events.filter((e) => e.type === 'place' && e.by === 'wolf').length;
      expect(loads).toBeGreaterThan(0.8 * (3 * LOADS_PER_DAY + LOADS_CREATURE) * (+!present[1] + +!present[2]));
    }
  });
  it('leaves the forgotten blocks of a child who is here', () => {
    // Orange is missing. Blue stands still, far from a block of their own.
    const fetched = (helper: boolean): number => {
      const sim = createSim(3, [true, true, false], helper), { state: s } = sim;
      s.loose.push({ id: 9999, block: 'wood', kid: 0, x: 0, y: 0, z: 1, vx: 0, vy: 0, vz: 0, age: 0 });
      s.kids[0].x = -7; s.kids[0].z = 8;
      for (let i = 0; i < 40 / TICK; i++) sim.step([input(), input(), null]);
      return s.kids[0].delivered;
    };
    expect(fetched(true)).toBeGreaterThan(0);
    expect(fetched(false)).toBe(0);
  });
  it('comes when a child leaves, goes when they are back, and no block is lost', () => {
    const present: Present = [...ALL], sim = createSim(4, present, false), s = sim.state;
    const until = (done: () => boolean, seconds: number): void => {
      for (let i = 0; i < seconds / TICK && !done(); i++) sim.step(bot(s, present));
      expect(done()).toBe(true);
    };
    for (let i = 0; i < 300; i++) sim.step(bot(s, present));
    expect(s.wolf.here).toBe(false);
    present[2] = s.kids[1].present = false;
    until(() => s.wolf.here, 0.1);
    until(() => s.wolf.carry !== null, 30);
    expect(s.wolf.carryKid).toBe(1);
    const lying = s.loose.filter((l) => l.kid === 1).length;
    present[2] = s.kids[1].present = true;
    sim.step(bot(s, present));
    expect([s.wolf.here, s.wolf.carry]).toEqual([false, null]);
    expect(s.loose.filter((l) => l.kid === 1).length).toBeGreaterThan(lying);
    until(() => s.done, 600);
    expect(s.creature.built.every(Boolean)).toBe(true);
  });
});

describe('the contest', () => {
  it('counts building and smashing, not nights, cheering or choosing', () => {
    let was = 0;
    const run = play(1, bot, ALL, (s) => {
      const counts = ((s.phase === 'day' || s.phase === 'build') && !s.complete) || s.phase === 'smash';
      if (!counts) expect(s.work - was).toBeLessThan(TICK * 1.01); // the tick in which a day is done, at most
      if (s.phase === 'night' || s.phase === 'morning' || s.phase === 'choose' || s.phase === 'party') expect(s.work).toBe(was);
      was = s.work;
    });
    expect(was).toBeGreaterThan(run.sim.state.smash.time + 60);
    expect(was).toBeLessThan(run.time);
  });
  it('a crew that plays is much quicker than one that waits for the help', () => {
    const time = (player: Player, present = ALL): number => play(5, player, present).sim.state.work;
    const good = time(bot);
    expect(time(masher(5))).toBeGreaterThan(good * 1.5);
    for (const present of CREWS.filter((c) => c.some(Boolean))) expect(time(idle, present)).toBeGreaterThan(good * 2);
  });
  it('the whole party is one result, a run that is left is none', () => {
    const extras = new Extras(new Players({ target: new EventTarget() as Window }), { slug: 'x', kind: 'time', storage: null, search: '?contest' });
    // As main.ts does every frame.
    const frame = (s: GameState): void => { if (s.phase === 'party') extras.end(s.work, ALL); else extras.show(s.work); };
    extras.begin();
    const left = createSim(1, ALL);
    for (let i = 0; i < 600; i++) { left.step(bot(left.state, ALL)); frame(left.state); }
    extras.hide();
    expect(extras.board).toEqual([]);
    extras.begin();
    const { sim } = play(1, bot, ALL, frame);
    expect(extras.board).toEqual([{ value: sim.state.work, crew: ALL }]);
  });
});
