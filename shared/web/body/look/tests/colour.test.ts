import { expect, it } from 'vitest';
import { CLOTHES, labOf, nearest, SKIN } from '../colour.ts';
import { lightOf, OUTSIDE, relight } from '../light.ts';

const name = (seen: string) => nearest(labOf(seen), CLOTHES, 0.7).hex;
const rgb = (hex: string) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));

it('every paint is seen as itself', () => {
  for (const { hex } of [...CLOTHES, ...SKIN]) expect(nearest(labOf(hex), CLOTHES.some((p) => p.hex === hex) ? CLOTHES : SKIN).hex).toBe(hex);
});

it('dark clothes keep their colour', () => {
  expect(name('#1a2340')).toBe(name('#34457a')); // navy, not black
  expect(name('#481a1d')).toBe(name('#8e2f38')); // wine
});

/** A room with a white wall, a grey floor and a blue shirt, as a lamp shows it. */
function room(lamp: number[]): Uint8ClampedArray {
  const things = ['#f4f4f0', '#f4f4f0', '#7d828a', '#3f7fe0'], out = new Uint8ClampedArray(4 * 4000);
  for (let i = 0; i < 4000; i++) out.set([...rgb(things[Math.floor(i / 1000)]).map((v, c) => v * lamp[c]), 255], i * 4);
  return out;
}
const shirt = (rgba: Uint8ClampedArray) => '#' + [...rgba.slice(-4, -1)].map((v) => v.toString(16).padStart(2, '0')).join('');

it('a blue shirt is blue by day and under a dim yellow lamp', () => {
  for (const lamp of [[1, 1, 1], [0.6, 0.48, 0.32]]) {
    const seen = room(lamp);
    relight(seen, lightOf(seen));
    expect(name(shirt(seen))).toBe('#3f7fe0');
  }
});

it('the grey beside the lane says nothing about the light', () => {
  const seen = room([0.6, 0.48, 0.32]), wide = new Uint8ClampedArray(seen.length * 3).fill(OUTSIDE);
  wide.set(seen);
  // Not to the last digit: one pixel in three is looked at.
  lightOf(wide).forEach((k, c) => expect(k).toBeCloseTo(lightOf(seen)[c], 1));
});
