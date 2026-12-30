import { expect, it } from 'vitest';
import type { Look } from '../../look.ts';
import { settle } from '../settle.ts';

const all = (...looks: Partial<Look>[]) => settle(looks);

it('no answers make no look', () => expect(settle([])).toEqual({}));

it('a hat, glasses, a beard or a skirt must be in most answers, and not being sure counts against', () => {
  const yes: Partial<Look> = { hat: 'cap', glasses: true, beard: 'beard', skirt: true };
  expect(all(yes, yes, {})).toEqual(yes);
  expect(all(yes, {}, {})).toEqual({});
  expect(all(yes, {}, { glasses: false, hat: 'none' })).toEqual({ glasses: false, hat: 'none' });
});

it('a draw takes nothing on', () => expect(all({ glasses: true }, { glasses: false })).toEqual({ glasses: false }));

it('a cap and a beanie do not add up to a hat', () => expect(all({ hat: 'cap' }, { hat: 'beanie' })).toEqual({}));

it('everything else goes to the most frequent answer', () => {
  expect(all({ sleeves: 'long', child: true }, { sleeves: 'short' }, { sleeves: 'long' })).toEqual({ sleeves: 'long', child: true });
});

it('one odd colour does not count, and colours are never mixed', () => {
  expect(all({ top: '#3f7fe0' }, { top: '#f5c93b' }, { top: '#34457a' }, { top: '#3f7fe0' }).top).toBe('#3f7fe0');
});

it("the hat's colour comes from the answers with that hat, and never without a hat", () => {
  const hats = all({ hat: 'cap', hatColor: '#d9483b' }, { hat: 'cap', hatColor: '#d9483b' }, { hat: 'beanie', hatColor: '#4caf50' });
  expect(hats).toEqual({ hat: 'cap', hatColor: '#d9483b' });
  expect(all({ hat: 'cap', hatColor: '#d9483b' }, { hat: 'none' })).toEqual({ hat: 'none' });
});

it('build is the median', () => expect(all({ build: 0.9 }, { build: 1.25 }, { build: 1 }).build).toBe(1));
