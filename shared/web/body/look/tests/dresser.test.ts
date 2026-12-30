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

it('looks a few times, dresses twice, then leaves them alone and gives the memory back', async () => {
  const r = await run(30, () => true, () => ({ top: '#ff0000' }));
  expect([r.asked, r.worn.length, r.closed]).toEqual([5, 2, 1]);
  expect(r.times[0]).toBeGreaterThanOrEqual(0.8);
});

it('a bad moment does not count', async () => {
  const r = await run(30, () => true, (n) => (n < 4 ? null : { top: '#ff0000' }));
  expect([r.asked, r.worn.length]).toEqual([9, 2]);
});

it('somebody who cannot be seen well does not keep the others waiting', async () => {
  const worn: number[] = [], dresser = new Dresser((lane) => { worn.push(lane); }, { find: async (_v, _b, lane) => (lane === 0 ? null : {}), close: () => {} });
  for (let i = 0; i < 200; i++) { dresser.update(i / 10, [body, body, body], video); await Promise.resolve(); await Promise.resolve(); }
  expect(worn.sort()).toEqual([1, 1, 2, 2]);
});

it('looks again at the next person, but not after a short absence', async () => {
  expect((await run(30, (t) => t < 10 || t > 12, () => ({}))).asked).toBe(5);
  const next = await run(30, (t) => t < 10 || t > 14, () => ({}));
  expect(next.asked).toBe(10);
  expect(next.worn.map((l) => !!l)).toEqual([true, true, false, true, true]); // not in the last one's clothes
});

it('without models nobody is asked twice', async () => {
  const r = await run(5, () => true, () => { throw new Error('no models'); });
  expect([r.asked, r.worn.length]).toEqual([1, 0]);
});

it('a child has no beard, and what is not known stays plain', () => {
  const look = dress([{ child: true, beard: 'beard', hat: 'cap' }, { child: true, beard: 'beard', hat: 'cap' }]);
  expect(look).toMatchObject({ child: true, beard: 'none', hat: 'cap', shoes: PLAIN.shoes });
});
