import { describe, expect, it } from 'vitest';
import { BALL_R_MAX, HALF_WIDTH, ROUND_LENGTH, type Thing } from '../src/contract.ts';
import { buildHill } from '../src/sim/hill.ts';
import { rounds } from './simPlay.ts';

const each = (check: (things: Thing[], round: number, seed: number) => void) => {
  for (let seed = 1; seed <= 60; seed++) for (const round of rounds) check(buildHill(seed, round), round, seed);
};
const of = <T extends Thing['type']>(things: Thing[], type: T) => things.filter((t): t is Thing & { type: T } => t.type === type);

/** Can a ball that touches things `half` metres to each side roll down without a bump? */
function passable(things: Thing[], half: number): boolean {
  const solid = [...of(things, 'tree'), ...of(things, 'rock')];
  const lanes = Array.from({ length: 65 }, (_, i) => (i - 32) * 0.2);
  let open = lanes.map(() => true);
  for (let s = 0; s < ROUND_LENGTH; s += 1) {
    const near = solid.filter((t) => Math.abs(t.s - s) < half + t.r);
    // Steering 0.4 m sideways per metre is easy even for a heavy ball.
    open = lanes.map((x, i) => (open[i - 2] || open[i - 1] || open[i] || open[i + 1] || open[i + 2]) === true
      && near.every((t) => Math.hypot(t.s - s, t.x - x) >= half + t.r));
  }
  return open.some(Boolean);
}

describe('the hill', () => {
  it('is sorted, inside the edges, and starts and ends clear', () => each((things) => {
    expect(things.every((t, i) => i === 0 || t.s >= things[i - 1].s)).toBe(true);
    expect(new Set(things.map((t) => t.id)).size).toBe(things.length);
    for (const t of things) {
      expect(t.s).toBeGreaterThan(40);
      expect(t.s).toBeLessThan(ROUND_LENGTH - 15);
      if (t.type !== 'gate') expect(Math.abs(t.x)).toBeLessThan(HALF_WIDTH - 1);
    }
  }));

  it('gives both kids mirror images of the same things', () => each((things) => {
    const items = of(things, 'item'), ramps = of(things, 'ramp');
    const mine = (kid: number) => items.filter((t) => t.kid === kid).map((t) => `${t.kind} ${Math.abs(t.x).toFixed(3)} ${t.h}`).sort();
    expect(mine(0)).toEqual(mine(1));
    expect(mine(0).length).toBeGreaterThan(20);
    expect(ramps.filter((t) => t.kid === 0).length).toBe(ramps.filter((t) => t.kid === 1).length);
  }));

  it('makes both kids cross the hill', () => each((things) => {
    for (const kid of [0, 1]) {
      const xs = of(things, 'item').filter((t) => t.kid === kid).map((t) => t.x);
      expect(Math.min(...xs)).toBeLessThan(-4);
      expect(Math.max(...xs)).toBeGreaterThan(4);
    }
  }));

  it('hides nothing inside a tree, a ramp or a gate', () => each((things) => {
    for (const o of [...of(things, 'tree'), ...of(things, 'rock')]) for (const t of things) {
      if (t.type === 'item') expect(Math.hypot(t.s - o.s, t.x - o.x)).toBeGreaterThan(o.r + 1);
      if (t.type === 'ramp') expect(t.s - 6 > o.s || t.s + t.length + 6 < o.s || Math.abs(t.x - o.x) > t.halfWidth + o.r).toBe(true);
      if (t.type === 'gate') expect(Math.abs(t.s - o.s)).toBeGreaterThan(8);
    }
  }));

  it('always leaves a way for the biggest ball', () => each((things, round, seed) => {
    expect(passable(things, BALL_R_MAX * 0.75), `seed ${seed} round ${round}`).toBe(true);
  }));

  it('gets livelier each round', () => {
    const sum = (round: number, types: Thing['type'][]) => {
      let n = 0;
      for (let seed = 1; seed <= 30; seed++) n += buildHill(seed, round).filter((t) => types.includes(t.type)).length;
      return n / 30;
    };
    const solid = rounds.map((r) => sum(r, ['tree', 'rock'])), sets = rounds.map((r) => sum(r, ['wall', 'gate', 'ramp']));
    expect(solid[1]).toBeGreaterThan(solid[0]);
    expect(solid[2]).toBeGreaterThan(solid[1]);
    expect(sets).toEqual([2, 8, 10]);
  });
});
