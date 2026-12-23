import { describe, expect, it } from 'vitest';
import {
  BEDROCK, BLAST, COLS, CROWN, CROWN_BLOCK, DEPTH_ROWS, DEPTHS, DIRT, FOSSILS, LAMPS, MINERALS, OPEN, PIECES, STRIDE, TICK, VEINS, WATER, hasAnimals, veinsOn, wholeBones,
  type GameEvent, type GameState, type Inputs, type Phase,
} from '../src/contract.ts';
import { createSim, startAt } from '../src/sim/index.ts';
import { barrelsPerHalf, createMountain, ENTRY } from '../src/sim/mountain.ts';
import { T } from '../src/sim/tuning.ts';
import { at, barrelAt, flood, free } from '../src/sim/util.ts';
import { ALL, bot, count, CREWS, idle, input, masher, play, seats, type Player } from './play.ts';

const MIN = 60;
const ROCK_GEMS = Array.from({ length: DEPTHS }, (_, d) => veinsOn(d)).reduce((a, b) => a + b);
const inRock = (s: GameState, x: number, y: number): boolean => !free(s.grid[at(Math.floor(x), Math.floor(y))] ?? BEDROCK);

describe('a run', () => {
  it('finishes with every crew', () => {
    for (const crew of CREWS) {
      for (const [name, player] of [['bot', bot], ['idle', idle], ['mash', masher(7)]] as const) {
        const run = play(11, player, crew);
        expect(run.sim.state.done, `${name} ${crew}`).toBe(true);
        expect(run.time, `${name} ${crew} ${run.phases}`).toBeGreaterThan(3.8 * MIN);
        expect(run.time, `${name} ${crew} ${run.phases}`).toBeLessThan(8 * MIN);
      }
    }
  }, 60_000);

  it('gives both children the same, whoever digs', () => {
    const lazyBlue: Player = (s, p) => { const i = bot(s, p); i[1] = input(); return i; };
    for (const player of [bot, idle, masher(3), lazyBlue]) {
      for (const seed of [1, 2, 3]) {
        const { sim, events } = play(seed, player);
        const s = sim.state;
        expect(s.banked[0]).toBe(s.banked[1]);
        expect(s.banked[0]).toBe(ROCK_GEMS + s.ride.gems.length / 2 + count(events, 'boom') * 2);
        expect(s.gems.every((g) => g.state === 'banked')).toBe(true);
        // Nothing is left behind, not even by somebody who never moves.
        expect(s.finds.every((f) => f.out)).toBe(true);
        for (let d = 0; d < DEPTHS; d++) expect(wholeBones(s, d)).toBe(true);
        expect(count(events, 'bone')).toBe(DEPTHS * PIECES);
        expect(s.gems.filter((g) => g.kid === 0).map((g) => g.gem)).toEqual(s.gems.filter((g) => g.kid === 1).map((g) => g.gem));
        expect(count(events, 'wake', 0)).toBe(3);
        expect(count(events, 'wake', 1)).toBe(3);
        expect(count(events, 'gate')).toBe(DEPTHS);
        expect(s.room.cells[1].length).toBe(s.room.cells[2].length);
      }
    }
  }, 60_000);

  it('is the same every time for one seed, and another mountain for another', () => {
    const [a, b] = [play(5, masher(1)), play(5, masher(1))];
    expect(a.sim.state).toEqual(b.sim.state);
    expect([...createMountain(5).grid]).not.toEqual([...createMountain(6).grid]);
  });

  it('survives broken input', () => {
    const bad: Player = () => [0, 1, 2].map(() => ({ x: NaN, y: Infinity, a: true, aPressed: true, startPressed: false })) as unknown as Inputs;
    const { sim } = play(4, bad, ALL, (s) => {
      for (const v of [s.cart.x, s.cart.y, s.ride.x, s.ride.s, ...s.kids.flatMap((k) => [k.x, k.y])]) if (!Number.isFinite(v)) throw new Error('not finite');
    });
    expect(sim.state.done).toBe(true);
  });

  it('lets a dead pad stand still, then sends a helper', () => {
    const { s, go } = start();
    go(3, seats(none, null, none));
    expect(s.kids[0].x).toBe(ENTRY.kids[0] + 0.5);
    s.present[1] = false;
    go(3, seats(none, null, none));
    expect(Math.hypot(s.kids[0].x - ENTRY.kids[0] - 0.5, s.kids[0].y - 1)).toBeGreaterThan(0.5);
  });

  it('starts anywhere', () => {
    for (const [phase, depth] of [['dig', 0], ['dig', 3], ['dig', 5], ['descend', 0], ['descend', 5], ['ride', 5], ['room', 5], ['party', 5]] as [Phase, number][]) {
      const sim = startAt(3, ALL, phase, depth);
      expect(sim.state.phase).toBe(phase);
      for (let i = 0; i < 600; i++) sim.step(bot(sim.state, ALL));
      // Some are still on a head or in the air, but as many belong to each child.
      const out = (kid: number): number => sim.state.banked[kid] + sim.state.gems.filter((g) => g.kid === kid && g.state !== 'banked').length;
      expect(out(0)).toBe(out(1));
      expect(out(0)).toBeGreaterThan(0);
    }
  });
});

describe('the mountain', () => {
  it('hides everything where it can be reached, fairly on both sides', () => {
    for (let seed = 0; seed < 300; seed++) {
      const { grid, finds, caves, barrels } = createMountain(seed);
      for (let d = 0; d < DEPTHS; d++) {
        const { dist } = flood(at(ENTRY.cart, d * STRIDE), (cell, i) => (cell === BEDROCK || Math.floor(i / COLS / STRIDE) !== d ? Infinity : 1), grid);
        const here = finds.filter((f) => f.depth === d);
        expect(here.filter((f) => f.kind === 'vein').length).toBe(veinsOn(d));
        expect(here.filter((f) => f.kind === 'animal').map((f) => f.kid)).toEqual(hasAnimals(d) ? [0, 1] : []);
        expect(new Set(here.map((f) => at(f.c, f.r))).size).toBe(here.length);
        const fizz = barrels.filter((b) => b.depth === d), half = (p: { c: number }): number => Math.floor(p.c / (COLS / 2));
        for (const h of [0, 1]) {
          expect(here.filter((f) => f.kind === 'vein' && half(f) === h).length).toBe(veinsOn(d) / 2);
          expect(here.filter((f) => f.kind === 'bone' && half(f) === h).length).toBe(PIECES / 2);
          expect(fizz.filter((b) => half(b) === h).length).toBe(barrelsPerHalf(d));
        }
        expect(here.filter((f) => f.kind === 'bone').map((f) => f.piece).sort()).toEqual([0, 1, 2, 3]);
        for (const b of fizz) {
          expect(free(grid[at(b.c, b.r)]) || grid[at(b.c, b.r)] === BEDROCK).toBe(false);
          expect(dist[at(b.c, b.r)]).toBeLessThan(Infinity);
          expect(here.some((f) => f.c === b.c && f.r === b.r)).toBe(false);
        }
        for (const f of here) {
          expect(free(grid[at(f.c, f.r)])).toBe(false);
          expect(dist[at(f.c, f.r)], `seed ${seed} depth ${d}`).toBeLessThan(Infinity);
        }
        for (const cave of caves.filter((c) => c.depth === d)) {
          expect(cave.c).toBeGreaterThan(0);
          expect(cave.c + cave.w).toBeLessThan(COLS);
          expect(cave.r + cave.h).toBeLessThanOrEqual(d * STRIDE + DEPTH_ROWS);
          expect(dist[at(cave.c, cave.r)]).toBeLessThan(Infinity);
        }
      }
    }
  });
});

describe('minerals and fossils', () => {
  it('has more and rarer kinds the deeper it goes, and every kind somewhere', () => {
    expect(new Set(VEINS.flat())).toEqual(new Set(MINERALS));
    VEINS.forEach((list, d) => expect(list.length + (hasAnimals(d) ? 2 : 0)).toBe(LAMPS));
    const share = (d: number): number => VEINS[d].filter((g) => g === 'crystal' || g === 'rainbow').length;
    expect(share(0) + share(1)).toBe(0);
    expect(share(5)).toBeGreaterThan(share(4));
  });
  it('has six different creatures', () => {
    expect(FOSSILS.length).toBe(DEPTHS);
    expect(new Set(FOSSILS.map((f) => f.creature)).size).toBe(DEPTHS);
  });
});

/** A sim in the first depth, stepped with fixed inputs for a while. */
const start = (seed = 1) => {
  const sim = createSim(seed, ALL), s = sim.state;
  const go = (seconds: number, i: Inputs): GameEvent[] => {
    const events: GameEvent[] = [];
    for (let n = 0; n < seconds / TICK; n++) {
      events.push(...sim.step(i));
      i = i.map((x) => x && { ...x, aPressed: false }) as Inputs;
    }
    return events;
  };
  return { s, go };
};
const none = input();

describe('children', () => {
  it('never end up inside the rock, and neither do their animals once they follow', () => {
    for (const seed of [1, 2, 3, 4]) {
      play(seed, masher(seed + 20), ALL, (s) => {
        if (s.phase !== 'dig') return;
        for (const k of s.kids) if (inRock(s, k.x, k.y - 0.4)) throw new Error(`seed ${seed} t ${s.time} kid at ${k.x},${k.y}`);
        for (const a of s.animals) if (a.awake && a.speed > 0 && s.phaseTime > 1 && inRock(s, a.x, a.y - 0.3)) throw new Error(`seed ${seed} t ${s.time} ${a.kind} at ${a.x},${a.y}`);
      });
    }
  });

  it('dig down with the stick, and the balloon brings them back up', () => {
    const { s, go } = start();
    go(6, seats(none, input({ y: 1 }), none));
    const deep = s.kids[0].y;
    expect(deep).toBeGreaterThan(4);
    const events = go(6, seats(none, input({ y: -1 }), none));
    expect(count(events, 'balloon', 0)).toBeGreaterThan(0);
    expect(s.kids[0].y).toBeLessThan(1.2);
  });

  it('answer a press at once: a whack at rock, a jump in the open', () => {
    const { s, go } = start();
    expect(count(go(TICK, seats(none, input({ a: true, aPressed: true }), input({ y: 1, a: true, aPressed: true }))), 'jump', 0)).toBe(1);
    const { s: s2, go: go2 } = start();
    s2.grid[at(3, 1)] = DIRT;
    const events = go2(TICK, seats(none, input({ y: 1, a: true, aPressed: true }), none));
    expect(events.map((e) => e.type)).toEqual(expect.arrayContaining(['whack', 'dig']));
    expect(s2.grid[at(3, 1)]).toBe(OPEN);
    expect(s.kids[0].vy).toBeLessThan(0);
  });

  it('are equally strong', () => {
    const { s, go } = start();
    s.grid.fill(DIRT, COLS, DEPTH_ROWS * COLS);
    const events = go(4, seats(none, input({ y: 1 }), input({ y: 1 })));
    expect(events.filter((e) => e.type === 'dig' && e.who === 1).length).toBe(events.filter((e) => e.type === 'dig' && e.who === 2).length);
  });
});

/** One barrel at c, r in solid dirt, and a way to run it. */
const powder = (spots: [number, number][] = [[4, 3]], seed = 1) => {
  const run = start(seed), { s } = run;
  s.grid.fill(DIRT, COLS, DEPTH_ROWS * COLS);
  s.barrels = spots.map(([c, r], id) => ({ id, depth: 0, c, r, gems: ['gold', 'ruby'] as const, state: 'asleep' as const, fuse: 0, span: 0, by: null, chain: 0 }));
  return run;
};
const down = input({ y: 1 });

describe('fizz barrels', () => {
  it('blink first, then open a wide hole that only digs', () => {
    const { s, go } = powder([[3, 2]]);
    s.finds = s.finds.map((f, i) => ({ ...f, c: [2, 3, 4, 3, 11][i] ?? 10, r: [2, 1, 3, 3, 4][i] ?? 5, kind: 'vein' as const, out: f.depth !== 0 || i > 4 }));
    // The cell over the barrel is open: the first stroke down lights it.
    s.grid[at(3, 1)] = OPEN;
    s.finds[1].out = true;
    const first = go(0.6, seats(none, down, none));
    const fuse = first.find((e) => e.type === 'fuse');
    expect(fuse).toMatchObject({ by: 1, chain: 0 });
    expect(count(first, 'boom')).toBe(0);
    expect(s.barrels[0].state).toBe('lit');
    expect(free(s.grid[at(3, 2)])).toBe(false);
    const events = go(3, seats(none, none, none));
    expect(count(events, 'boom')).toBe(1);
    expect(s.barrels[0].state).toBe('gone');
    for (let r = 1; r < DEPTH_ROWS; r++) for (let c = 0; c < COLS; c++) {
      if (Math.hypot(c - 3, r - 2) <= BLAST.radius) expect(free(s.grid[at(c, r)]), `${c},${r}`).toBe(true);
      else expect(s.grid[at(c, r)], `${c},${r}`).toBe(DIRT);
    }
    // Everything inside jumped out, one gem for each child; what is outside still waits.
    expect(s.finds.slice(0, 5).map((f) => f.out)).toEqual([true, true, true, true, false]);
    expect(count(events, 'vein')).toBe(3);
    expect(s.gems.filter((g) => g.kid === 0).length).toBe(3 + 2);
    expect(s.gems.filter((g) => g.kid === 1).length).toBe(3 + 2);
  });

  it('set each other off, once each, and stop', () => {
    const spots: [number, number][] = [[1, 3], [3, 4], [5, 3], [7, 4], [9, 3]];
    const { s, go } = powder(spots);
    s.grid[at(1, 1)] = s.grid[at(1, 2)] = s.grid[at(2, 1)] = s.grid[at(3, 1)] = OPEN;
    s.kids[0].x = 1.5; s.kids[0].y = 3;
    const events = go(6, seats(none, down, none));
    const booms = events.filter((e) => e.type === 'boom');
    expect(booms.map((e) => e.id).sort()).toEqual([0, 1, 2, 3, 4]);
    expect(Math.max(...booms.map((e) => e.chain))).toBeGreaterThanOrEqual(3);
    expect(count(go(5, seats(none, down, down)), 'boom')).toBe(0);
  });

  it('roll the children over without stopping them: a press still answers at once', () => {
    for (const k of [0, 1] as const) {
      const c = ENTRY.kids[k], { s, go } = powder([[c, 1]]);
      const mine = (i = none): Inputs => seats(none, k === 0 ? i : none, k === 1 ? i : none);
      const lit = go(0.5, mine(down)).find((e) => e.type === 'fuse')!;
      expect(lit).toMatchObject({ by: k + 1 });
      let events: GameEvent[] = [];
      for (let i = 0; i < 200 && !count(events, 'boom'); i++) events = go(TICK, mine());
      expect(count(events, 'tumble')).toBeGreaterThan(0);
      expect(s.kids[k].tumble).toBe(1);
      expect(s.kids[k].vy).toBeLessThan(-3);
      expect(s.slow).toBeGreaterThan(0);
      const at0 = s.time;
      expect(go(TICK, mine(input({ a: true, aPressed: true }))).some((e) => e.type === 'jump' || e.type === 'whack')).toBe(true);
      expect(s.time).toBeGreaterThan(at0); // slow motion never holds a press back
      go(5, mine());
      expect(s.kids[k].tumble + s.kids[k].soot + s.slow).toBe(0);
      const x = s.kids[k].x;
      go(0.5, mine(input({ x: k ? -1 : 1 })));
      expect(Math.abs(s.kids[k].x - x)).toBeGreaterThan(0.5);
    }
  });

  it('slow motion is short, and one for a whole chain', () => {
    const { s, go } = powder([[3, 2], [5, 3], [7, 2]]);
    s.grid[at(3, 1)] = OPEN;
    const from = s.time;
    let slow = 0;
    for (let i = 0; i < 6 / TICK; i++) { go(TICK, seats(none, down, none)); if (s.slow > 0) slow++; }
    expect(slow * TICK).toBeGreaterThan(0.2);
    expect(slow * TICK).toBeLessThan(0.6);
    expect(s.time - from).toBeGreaterThan(5.5);
  });

  it('never destroy treasure, open bedrock or water, or strand anybody, in whole runs', () => {
    let booms = 0, chains = 0;
    for (const seed of [1, 2, 3, 4, 5]) for (const player of [bot, masher(seed + 40)]) {
      let rock = new Uint8Array(0), depth = -1;
      const seen = new Set<number>();
      const run = play(seed, player, ALL, (s, events) => {
        if (s.phase !== 'dig') return;
        if (s.depth !== depth) { depth = s.depth; rock = s.grid.slice(); }
        const top = depth * STRIDE;
        for (const e of events) {
          if (e.type !== 'boom') continue;
          if (seen.has(e.id)) throw new Error('went off twice');
          seen.add(e.id);
          booms++; chains = Math.max(chains, e.chain);
          for (let i = top * COLS; i < (top + STRIDE) * COLS; i++) if ((rock[i] === BEDROCK || rock[i] === WATER) && s.grid[i] !== rock[i]) throw new Error('bedrock or water changed');
          for (const f of s.finds) if (f.depth === depth && !f.out && free(s.grid[at(f.c, f.r)])) throw new Error('a find without its rock');
          // From everybody to the gate there is a way through what a pick can dig.
          for (const b of [s.cart, ...s.kids]) {
            const from = at(Math.floor(b.x), Math.floor(b.y - 0.4));
            const { dist } = flood(from, (cell, i) => (cell === BEDROCK || Math.floor(i / COLS / STRIDE) !== depth ? Infinity : 1), s.grid);
            for (const f of s.finds) if (f.depth === depth && dist[at(f.c, f.r)] === Infinity) throw new Error('stranded');
          }
        }
      });
      const s = run.sim.state;
      expect(s.done).toBe(true);
      expect(s.finds.every((f) => f.out)).toBe(true);
      expect(s.banked[0]).toBe(s.banked[1]);
      expect(s.barrels.some((b) => b.state === 'lit')).toBe(false);
      expect(count(run.events, 'vein')).toBe(ROCK_GEMS);
    }
    expect(booms).toBeGreaterThan(100);
    expect(chains).toBeGreaterThan(0);
  }, 60_000);

  it('are as near to one child as to the other, and both light as many', () => {
    const gap = [0, 0], lit = [0, 0];
    for (let seed = 0; seed < 300; seed++) for (const b of createMountain(seed).barrels) {
      gap[b.id % 2] += Math.hypot(b.c - ENTRY.kids[b.id % 2], b.r - b.depth * STRIDE);
    }
    expect(gap[0] / gap[1]).toBeGreaterThan(0.93);
    expect(gap[0] / gap[1]).toBeLessThan(1.07);
    for (let seed = 0; seed < 16; seed++) for (const e of play(seed + 100, bot).events) if (e.type === 'fuse' && e.chain === 0 && e.by) lit[e.by - 1]++;
    expect(lit[0] / lit[1]).toBeGreaterThan(0.85);
    expect(lit[0] / lit[1]).toBeLessThan(1.18);
  }, 60_000);

  it('sleep on when only the mole works, and the lift passes them quietly', () => {
    const { sim, events } = play(2, idle);
    expect(count(events, 'boom') + count(events, 'fuse')).toBe(0);
    expect(sim.state.done).toBe(true);
    expect(barrelAt(sim.state, -1, -1)).toBeUndefined();
  });
});

describe('the cart', () => {
  const tunnel = (over = COLS - 1) => {
    const run = start();
    for (let c = 5; c <= over; c++) run.s.grid[at(c, 0)] = OPEN;
    return run;
  };
  it('rolls on laid rails, lays the next one by itself, and faster with A', () => {
    const slow = tunnel(), quick = tunnel();
    slow.go(2.6, seats(input({ x: 1 }), none, none));
    let laid: GameEvent[] = [];
    for (let i = 0; i < 26; i++) laid = laid.concat(quick.go(0.1, seats(input({ x: 1, a: true, aPressed: i % 2 === 0 }), none, none)));
    expect(slow.s.cart.x).toBeGreaterThan(7);
    expect(quick.s.cart.x).toBeGreaterThan(slow.s.cart.x + 0.9);
    expect(laid.some((e) => e.type === 'rail' && e.perfect)).toBe(true);
  });
  it('drills when nobody digs, and never enters rock', () => {
    const { s, go } = start();
    s.grid[at(9, 0)] = DIRT;
    for (let i = 0; i < 80; i++) {
      go(0.1, seats(input({ x: 1, a: true, aPressed: true }), none, none));
      expect(inRock(s, s.cart.x, s.cart.y - 0.5)).toBe(false);
    }
    expect(s.cart.x).toBeGreaterThan(9.4);
  });
  it('lights what hides nearby', () => {
    const { s, go } = start();
    go(1, seats(none, none, none));
    for (const f of s.finds.filter((q) => q.depth === 0)) {
      if (Math.hypot(f.c + 0.5 - s.cart.x, f.r + 0.9 - s.cart.y) < 2.5) expect(f.lit).toBe(true);
    }
  });
});

describe('the ride', () => {
  it('lets the grown-up choose every tunnel, and the last fork offers the unseen ones', () => {
    for (const side of [-1, 1] as const) {
      const sim = startAt(9, ALL, 'ride', 5), r = sim.state.ride;
      const events: GameEvent[] = [];
      while (sim.state.phase === 'ride') events.push(...sim.step(seats(input({ x: side }), none, none)));
      const forks = events.filter((e) => e.type === 'fork');
      expect(forks.map((e) => e.side)).toEqual([side, side, side]);
      expect(new Set(r.segments.map((g) => g.zone)).size).toBe(5);
    }
  });
  it('is quicker when the curves are ridden well', () => {
    const time = (player: Player): number => {
      const sim = startAt(2, ALL, 'ride', 5);
      while (sim.state.phase === 'ride') sim.step(player(sim.state, ALL));
      return sim.state.time;
    };
    expect(time(bot)).toBeLessThan(time(idle) - 4);
    expect(time(idle)).toBeLessThan(85);
  });
  it('segments follow one another without a gap', () => {
    for (let seed = 0; seed < 50; seed++) {
      const { segments, length } = createSim(seed, ALL).state.ride;
      let s = 0;
      for (const g of segments) { expect(g.s).toBe(s); expect(g.length).toBeGreaterThan(8); s += g.length; }
      expect(s).toBe(length);
    }
  });
});

describe('the end', () => {
  it('has a crown with two equal halves', () => {
    for (const row of CROWN) {
      expect(row).toBe([...row].reverse().join(''));
      for (const c of row) expect(c === '.' || MINERALS.includes(CROWN_BLOCK[c])).toBe(true);
    }
  });
  it('only the grown-up ends the party', () => {
    const tap = input({ a: true, aPressed: true });
    const sim = startAt(1, ALL, 'party', 5);
    for (let i = 0; i < 22 / TICK; i++) sim.step(seats(input(), tap, tap));
    expect(sim.state.done).toBe(false);
    sim.step(seats(tap, none, none));
    expect(sim.state.done).toBe(true);
  });
  it('lights every lamp before the gate opens', () => {
    const { events } = play(1, bot);
    expect(events.filter((e) => e.type === 'lamp').map((e) => e.count)).toEqual(Array.from({ length: DEPTHS }).flatMap(() => Array.from({ length: LAMPS }, (_, i) => i + 1)));
    expect(T.party.end).toBeLessThan(60);
  });
});
