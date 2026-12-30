import { expect, it } from 'vitest';
import { Puppet } from '../../../puppet.ts';
import { scriptedBody, type Puppeteer } from '../../../scripted.ts';
import { botMove } from '../src/bot.ts';
import { createSim, HEADLESS, headSize, REGROWN, TICK, whoRaised, type Event, type Hand } from '../src/sim.ts';

type Move = Puppeteer & { fire?: boolean; wand?: Hand };
function play(seconds: number, lanes: number, move: (lane: number, t: number, sim: ReturnType<typeof createSim>) => Move | null, seed = 1) {
  const sim = createSim(lanes, seed), puppets = Array.from({ length: lanes }, (_, i) => new Puppet(i, lanes)), events: Event[] = [];
  for (let t = 0; t < seconds; t += TICK) {
    events.push(...sim.step(puppets.map((p, lane) => {
      const m = move(lane, t, sim);
      return { pose: p.update(m && scriptedBody(m, lane, lanes), t), wand: m?.wand ?? null, fire: !!m?.fire };
    })));
  }
  const count = (type: Event['type'], lane?: number) => events.filter((e) => e.type === type && (lane === undefined || ('lane' in e && e.lane === lane))).length;
  return { sim, events, count };
}

it('an empty room is quiet, and somebody who leaves takes their bubbles along', () => {
  expect(play(5, 2, () => null).events).toEqual([]);
  const { sim, count } = play(8, 2, (lane, t) => (lane === 0 && t < 5 ? {} : null));
  expect(count('arrive')).toBe(1);
  expect(sim.state.bubbles).toEqual([]);
});

it('the bot pops plenty in every lane, about the same in each', () => {
  for (const lanes of [1, 2, 3]) {
    const { count } = play(60, lanes, (lane, t, sim) => botMove(sim.state, lane, lanes, t));
    const pops = Array.from({ length: lanes }, (_, lane) => count('pop', lane));
    expect(Math.min(...pops)).toBeGreaterThan(20);
    expect(Math.min(...pops) / Math.max(...pops)).toBeGreaterThan(0.6);
  }
});

it('a hop pops the bubbles of that lane only', () => {
  // the same run without the hop: bubbles also drift into resting hands
  const hop = play(4, 2, (lane, t) => ({ lift: lane === 0 && t > 3.6 ? 0.5 : 0 })), still = play(4, 2, () => ({}));
  expect([hop.count('jump', 0), hop.count('jump', 1)]).toEqual([1, 0]);
  expect(hop.count('pop', 0)).toBeGreaterThan(still.count('pop', 0));
  expect(hop.count('pop', 1)).toBe(still.count('pop', 1));
});

it('the giant bubble needs everybody, and is not hurried by one alone', () => {
  const up = { x: 0, y: 1 };
  expect(play(6, 2, (lane) => (lane === 0 ? { left: up, right: up } : {})).count('giant')).toBe(0);
  expect(play(4, 2, () => ({ left: up, right: up })).count('giant')).toBe(1);
  expect(play(4, 2, (lane) => (lane === 0 ? { left: up, right: up } : null)).count('giant')).toBe(1);
});

it('a star needs a remote, and flies where the arm points', () => {
  const arm = { x: 1, y: 0 };
  expect(play(2, 1, (_, t) => ({ right: arm, fire: t > 1 && t < 1.02 })).count('star')).toBe(0);
  const { sim, count } = play(1.3, 1, (_, t) => ({ right: arm, wand: 'rightHand', fire: t >= 1 && t < 1 + TICK }));
  expect(count('star')).toBe(1);
  expect(sim.state.stars[0].vx).toBeGreaterThan(7);
});

it('a remote belongs to the hand that is up, in a lane without one', () => {
  const pose = (m: Puppeteer) => new Puppet(0, 1).update(scriptedBody(m, 0, 1), 0);
  const poses = [pose({}), pose({ left: { x: 0, y: 1 } }), pose({ right: { x: 0.7, y: 0.7 } })];
  expect(whoRaised(poses, [false, false, false])).toMatchObject({ lane: 1, hand: 'leftHand' });
  expect(whoRaised(poses, [false, true, false])).toMatchObject({ lane: 2, hand: 'rightHand' });
  expect(whoRaised([null, null], [false, false])).toBeNull();
  expect(whoRaised([pose({}), pose({})], [false, false])).toBeNull(); // nobody's hand is up: whose?
  expect(whoRaised([pose({}), pose({})], [true, false])).toMatchObject({ lane: 1 }); // only one it can be
});

it('a head pops what it touches, and somebody who stands still pops nothing', () => {
  const sim = createSim(1, 3), pose = new Puppet(0, 1).update(scriptedBody({}, 0, 1), 0)!, at = (x: number) => ({ ...pose, seen: true, joints: { ...pose.joints, nose: { x, y: pose.joints.nose.y } } });
  const run = (seconds: number, x: (t: number) => number) => { let pops = 0; for (let t = 0; t < seconds; t += TICK) pops += sim.step([{ pose: at(x(t)), wand: null, fire: false }]).filter((e) => e.type === 'pop').length; return pops; };
  expect(run(20, () => 0)).toBe(0);
  expect(run(20, (t) => Math.sin(t * 2) * 1.1)).toBeGreaterThan(5);
});

it('a finger on the nose and the other hand up: the head swells, bursts once, and a new one grows', () => {
  const nose = { left: { x: 0.33, y: 0.45 }, right: { x: 0.25, y: 1.1 } };
  const { count, sim } = play(9, 2, (lane, t) => (lane === 0 && t > 1 && t < 4.4 ? nose : {}));
  expect([count('boom', 0), count('boom', 1), count('giant')]).toEqual([1, 0, 0]);
  expect(headSize(sim.state.players[0])).toBe(1);
  let biggest = 0;
  const short = play(6, 1, (_, t, { state }) => { biggest = Math.max(biggest, headSize(state.players[0])); return t > 1 && t < 2.5 ? nose : {}; });
  expect(short.count('boom')).toBe(0); // let go in time: it shrinks again
  expect(biggest).toBeGreaterThan(1.4);
  expect(headSize(short.sim.state.players[0])).toBe(1);
  expect(play(6, 1, () => ({ left: nose.left })).count('boom')).toBe(0); // a chin in a hand is only that
  expect(headSize({ swell: 0, burst: HEADLESS })).toBeCloseTo(0);
  expect(headSize({ swell: 0, burst: REGROWN })).toBe(1);
});
