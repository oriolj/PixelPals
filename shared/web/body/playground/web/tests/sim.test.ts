import { expect, it } from 'vitest';
import { IDLE, type Held } from '../../../base/gestures.ts';
import { Puppet } from '../../../puppet.ts';
import { scriptedBody, type Puppeteer } from '../../../scripted.ts';
import { botMove } from '../src/bot.ts';
import { createSim, TICK, whoRaised, type Event, type Hand } from '../src/sim.ts';

type Move = Puppeteer & { fire?: boolean; wand?: Hand };
function play(seconds: number, lanes: number, move: (lane: number, t: number, sim: ReturnType<typeof createSim>) => Move | null, seed = 1, held: (lane: number, t: number) => Readonly<Held> = () => IDLE) {
  const sim = createSim(lanes, seed), puppets = Array.from({ length: lanes }, (_, i) => new Puppet(i, lanes)), events: Event[] = [];
  for (let t = 0; t < seconds; t += TICK) {
    events.push(...sim.step(puppets.map((p, lane) => {
      const m = move(lane, t, sim);
      return { pose: p.update(m && scriptedBody(m, lane, lanes), t), wand: m?.wand ?? null, fire: !!m?.fire, held: held(lane, t) };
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

it('a head that bursts takes the bubbles of its lane along, a fountain and a shower bring some', () => {
  const once = (done: 'again' | 'strong' | 'droop') => play(4, 2, () => ({}), 1, (lane, t) => (lane === 0 && Math.abs(t - 3) < TICK / 2 ? { ...IDLE, done } : IDLE));
  const boom = once('again');
  expect([boom.count('boom', 0), boom.count('boom', 1)]).toEqual([1, 0]);
  expect(boom.count('pop', 0)).toBeGreaterThan(boom.count('pop', 1));
  const mine = (r: ReturnType<typeof play>) => r.sim.state.bubbles.filter((b) => b.lane === 0);
  expect(mine(once('strong')).length).toBeGreaterThan(mine(play(4, 2, () => ({}))).length);
  expect(play(6, 1, () => ({}), 1, (_, t) => (Math.abs(t - 2) < TICK / 2 ? { ...IDLE, done: 'droop' } : IDLE)).count('pop')).toBeGreaterThan(play(6, 1, () => ({})).count('pop')); // on the head
});

it('before the game and in a menu everybody moves and nothing appears', () => {
  const sim = createSim(1, 1), puppet = new Puppet(0, 1), types = new Set<string>();
  for (let t = 0; t < 5; t += TICK) for (const e of sim.step([{ pose: puppet.update(scriptedBody({ lift: t % 1 < 0.3 ? 0.5 : 0 }, 0, 1), t), wand: null, fire: false }], true)) types.add(e.type);
  expect([...types]).toEqual(['arrive']);
  expect(sim.state.bubbles).toEqual([]);
});
