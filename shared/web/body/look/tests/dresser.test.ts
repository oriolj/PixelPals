import { expect, it } from 'vitest';
import { PLAIN, type Look } from '../../look.ts';
import { scriptedBody } from '../../scripted.ts';
import { dress, Dresser } from '../dresser.ts';

const body = scriptedBody({}, 0, 1), video = {} as HTMLVideoElement;
/** Runs a dresser for a while, 10 ticks a second; `there`: is somebody in the lane at that time? */
async function run(seconds: number, there: (t: number) => boolean, find: (asked: number) => Partial<Look> | null) {
  const worn: (Look | null)[] = [], times: number[] = [];
  let asked = 0, closed = 0, now = 0;
  const dresser = new Dresser((_lane, look) => { worn.push(look); times.push(now); }, { find: async () => find(asked++), close: () => { closed++; } });
  for (let i = 0; i < seconds * 10; i++) {
    now = i / 10;
    dresser.update(now, [there(now) ? body : null], video);
    await Promise.resolve(); await Promise.resolve();
  }
  return { worn, times, asked, closed };
}

it('looks a few times, dresses when something changes, then leaves them alone and gives the memory back', async () => {
  const r = await run(30, () => true, () => ({ top: '#ff0000' }));
  expect([r.asked, r.worn.length, r.closed]).toEqual([5, 1, 1]);
  expect(r.times[0]).toBeGreaterThanOrEqual(0.8);
  const later = await run(30, () => true, (n) => (n < 2 ? { hat: 'cap' } : { hat: 'cap', glasses: true }));
  expect(later.worn.map((l) => l!.glasses)).toEqual([false, true]);
});

it('is unfinished until the last look, also when it is dressed already', async () => {
  let looks = 0;
  const dresser = new Dresser(() => {}, { find: async () => (looks++ < 3 ? {} : null), close: () => {} });
  for (let i = 0; i < 100; i++) { dresser.update(i / 10, [body], video); await Promise.resolve(); await Promise.resolve(); }
  expect([dresser.looking(0), dresser.unfinished(0), dresser.looks(0)]).toEqual([false, true, '3/5']);
  looks = -9;
  for (let i = 100; i < 200; i++) { dresser.update(i / 10, [body], video); await Promise.resolve(); await Promise.resolve(); }
  expect(dresser.unfinished(0)).toBe(false);
});

it('a bad moment does not count', async () => {
  const r = await run(30, () => true, (n) => (n < 4 ? null : { top: '#ff0000' }));
  expect([r.asked, r.worn.length]).toEqual([9, 1]);
});

it('somebody who cannot be seen well does not keep the others waiting', async () => {
  const worn: number[] = [], dresser = new Dresser((lane) => { worn.push(lane); }, { find: async (_v, _b, lane) => (lane === 0 ? null : {}), close: () => {} });
  for (let i = 0; i < 200; i++) { dresser.update(i / 10, [body, body, body], video); await Promise.resolve(); await Promise.resolve(); }
  expect(worn.sort()).toEqual([1, 2]);
});

it('looks again at the next person, but not after a short absence', async () => {
  expect((await run(30, (t) => t < 10 || t > 12, () => ({}))).asked).toBe(5);
  const next = await run(30, (t) => t < 10 || t > 14, () => ({}));
  expect(next.asked).toBe(10);
  expect(next.worn.map((l) => !!l)).toEqual([true, false, true]); // not in the last one's clothes
});

it('a correction stays, whatever the camera says later, until somebody else comes', async () => {
  const worn: (Look | null)[] = [], dresser = new Dresser((_lane, look) => { worn.push(look); }, { find: async () => ({ glasses: false }), close: () => {} });
  const tick = async (from: number, to: number, there = true) => {
    for (let i = from * 10; i < to * 10; i++) { dresser.update(i / 10, [there ? body : null], video); await Promise.resolve(); await Promise.resolve(); }
  };
  await tick(0, 1);
  dresser.fix(0, (look) => ({ glasses: !look.glasses }));
  await tick(1, 5);
  dresser.again();
  await tick(5, 10);
  expect(worn.at(-1)!.glasses).toBe(true);
  await tick(10, 14, false);
  await tick(14, 20);
  expect(worn.at(-1)!.glasses).toBe(false);
});

it('says that it is looking until the first clothes, and gives up on somebody it cannot read', async () => {
  const at = async (answer: Partial<Look> | null, seconds: number) => {
    const dresser = new Dresser(() => {}, { find: async () => answer, close: () => {} });
    for (let i = 0; i < seconds * 10; i++) { dresser.update(i / 10, [body], video); await Promise.resolve(); await Promise.resolve(); }
    return dresser.looking(0);
  };
  expect(await at({}, 0.5)).toBe(true);
  expect(await at({}, 3)).toBe(false);
  expect(await at(null, 19)).toBe(true);
  expect(await at(null, 21)).toBe(false);
});

it('without models nobody is asked twice', async () => {
  const r = await run(5, () => true, () => { throw new Error('no models'); });
  expect([r.asked, r.worn.length]).toEqual([1, 0]);
});

it('a child has no beard, and what is not known stays plain', () => {
  const look = dress([{ age: 'little', beard: 'beard', hat: 'cap' }, { age: 'little', beard: 'beard', hat: 'cap' }]);
  expect(look).toMatchObject({ age: 'little', beard: 'none', hat: 'cap', shoes: PLAIN.shoes });
});

it('waits for a hand to leave the face, but not for ever', async () => {
  const chin = scriptedBody({ left: { x: 0.3, y: 0.4 } }, 0, 1), first = async (until: number) => {
    let at = -1, now = 0;
    const dresser = new Dresser(() => {}, { find: async () => { if (at < 0) at = now; return {}; }, close: () => {} });
    for (; now < 12; now += 0.1) { dresser.update(now, [now < until ? chin : body], video); await Promise.resolve(); await Promise.resolve(); }
    return at;
  };
  expect(await first(3)).toBeCloseTo(3, 0);
  expect(await first(99)).toBeCloseTo(6, 0);
});

it('one lane can be looked at again, as if somebody new stood there', async () => {
  const asked = [0, 0], dresser = new Dresser(() => {}, { find: async (_v, _b, lane) => { asked[lane]++; return {}; }, close: () => {} });
  const tick = async (from: number, to: number) => { for (let i = from * 10; i < to * 10; i++) { dresser.update(i / 10, [body, body], video); await Promise.resolve(); await Promise.resolve(); } };
  await tick(0, 10);
  dresser.again(1, 2);
  expect([dresser.looking(0), dresser.looking(1)]).toEqual([false, true]);
  await tick(10, 12);
  expect(asked).toEqual([5, 5]);
  await tick(12, 20);
  expect(asked).toEqual([5, 10]);
});
