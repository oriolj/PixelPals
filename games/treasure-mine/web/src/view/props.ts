/** Things made of boxes: the cart, the friendly skeletons, the mole. All our own design. */
import type { Boxes, Halos, Pens } from './gfx.ts';
import { MINERALS } from '../contract.ts';

/** Set the pen to the place where the thing stands before calling. */
export type Place = (b: Boxes) => Boxes;

/** The cog cart, 1.8 long (x = forwards), wheels on y 0. `roll` = radians turned. */
export function cart(p: Pens, place: Place, roll: number, lamp: number, rim = '#ffd84a'): void {
  const b = place(p.solid);
  b.box(0, 0.36, 0, 1.5, 0.14, 1.02, '#6b3f2a');
  for (const z of [-0.5, 0.5]) b.box(0, 0.62, z, 1.72, 0.46, 0.1, '#c4552f').box(0, 0.62, z * 1.03, 1.5, 0.12, 0.1, '#e8794a');
  for (const x of [-0.84, 0.84]) b.box(x, 0.62, 0, 0.1, 0.46, 1.02, '#a8432a');
  for (const z of [-0.52, 0.52]) b.box(0, 0.88, z, 1.86, 0.1, 0.14, rim);
  for (const x of [-0.88, 0.88]) b.box(x, 0.88, 0, 0.14, 0.1, 1.1, rim);
  for (const x of [-0.5, 0.5]) for (const z of [-0.56, 0.56]) {
    for (let i = 0; i < 2; i++) b.box(x, 0.27, z, 0.46, 0.46, 0.1, i ? '#4a4660' : '#5c5876', 0, 0, -roll + i * Math.PI / 4);
    b.box(x, 0.27, z * 1.1, 0.16, 0.16, 0.08, rim, 0, 0, -roll);
  }
  b.box(0.98, 0.42, 0, 0.16, 0.2, 0.8, '#5c5876');
  // the big lamp on its pole
  b.box(0.7, 1.15, -0.36, 0.09, 1.1, 0.09, '#5c5876').box(0.86, 1.68, -0.36, 0.42, 0.08, 0.09, '#5c5876').box(1.02, 1.62, -0.36, 0.3, 0.07, 0.3, rim).box(1.02, 1.28, -0.36, 0.26, 0.05, 0.26, rim);
  place(p.bright).box(1.02, 1.45, -0.36, 0.22, 0.28, 0.22, lamp > 0.5 ? '#fff2b8' : '#ffd98a');
}

const HEAP: [number, number, number][] = [];
for (let layer = 0; layer < 4; layer++) for (let i = 0; i < [12, 9, 6, 3][layer]; i++) HEAP.push([((i * 0.618 + layer * 0.3) % 1 - 0.5) * (1.3 - layer * 0.28), layer * 0.2, ((i * 0.382 + layer * 0.21) % 1 - 0.5) * (0.8 - layer * 0.16)]);
/** Treasure in a cart: fills up, then towers a little. `turn` = the cart's heading, `kinds` = how many minerals are known so far. */
export function heap(p: Pens, x: number, y: number, z: number, turn: number, count: number, scale = 1, wide = 1, kinds: number = MINERALS.length): void {
  const n = Math.min(HEAP.length, Math.ceil(count * 0.75)), c = Math.cos(turn), s = Math.sin(turn);
  for (let i = 0; i < n; i++) {
    const [hx, hy, hz] = HEAP[i], px = hx * wide * scale, pz = hz * scale;
    p.gems.add(MINERALS[(i * 4) % kinds], x + px * c + pz * s, y + hy * scale, z - px * s + pz * c, 0.42 * scale, 0.3 * Math.sin(i * 2.1), i * 1.7, 0.5 * Math.sin(i * 1.3));
  }
}

/**
 * A fizz barrel, 1.5 tall, middle at the pen, looking at +z. Asleep it snores; `lit` 0..1 is how far its fuse has burnt:
 * it opens its eyes, swells and blinks faster and faster.
 */
export function barrel(p: Pens, place: Place, t: number, lit: number, flash: boolean): void {
  const b = place(p.solid), on = lit >= 0, c = (hex: string): string => (flash ? '#ffffff' : hex);
  const wood = c(on ? '#ff7a4a' : '#23b5a6'), plank = c(on ? '#ff9a5f' : '#3fd0bf'), band = c('#ffd23f'), breath = on ? 1 : 1 + 0.03 * Math.sin(t * 2);
  b.box(0, 0, 0, 1.02 * breath, 1.5, 0.62, wood).box(0, 0, 0.02, 1.3 * breath, 1.14, 0.68, wood).box(0, 0, 0.04, 1.46 * breath, 0.7, 0.7, wood);
  for (const x of [-0.42, 0, 0.42]) b.box(x, 0, 0.05, 0.24, 1.44, 0.7, plank);
  for (const y of [-0.52, 0.52]) b.box(0, y, 0.05, 1.32, 0.16, 0.76, band);
  // the face
  b.box(0, -0.02, 0.4, 1.06, 0.7, 0.05, c('#fff3da'));
  for (const s of [-1, 1]) {
    if (on) b.box(s * 0.25, 0.1, 0.44, 0.27, 0.32, 0.04, '#ffffff').box(s * 0.24, 0.08, 0.47, 0.13, 0.17, 0.03, '#2a1f45');
    else b.box(s * 0.25, 0.04, 0.44, 0.24, 0.06, 0.03, '#2a1f45').box(s * 0.35, 0.07, 0.44, 0.06, 0.06, 0.03, '#2a1f45');
    b.box(s * 0.4, -0.15, 0.44, 0.16, 0.11, 0.03, '#ff9fb8');
  }
  if (on) b.box(0, -0.2, 0.44, 0.3 + 0.1 * lit, 0.14, 0.03, '#2a1f45').box(0, -0.17, 0.46, 0.24 + 0.1 * lit, 0.05, 0.02, '#ffffff');
  else { const o = 0.09 + 0.05 * Math.max(0, Math.sin(t * 2)); b.box(0, -0.18, 0.44, o, o, 0.03, '#2a1f45'); }
  // the fuse: a curl that gets shorter
  const curl: [number, number][] = [[0, 0.8], [0.04, 0.9], [0.13, 0.98], [0.25, 1], [0.35, 0.94], [0.39, 0.83]], left = on ? Math.max(1, Math.ceil(curl.length * (1 - lit))) : curl.length;
  for (let i = 0; i < left; i++) b.box(curl[i][0], curl[i][1], 0.1, 0.13, 0.13, 0.13, i % 2 ? '#fff3da' : '#c98a5a', 0, 0, i * 0.5);
  if (!on) return;
  const [x, y] = curl[left - 1];
  place(p.bright).box(x, y + 0.08, 0.14, 0.24, 0.24, 0.2, '#fff6c0', 0, 0, t * 9).box(x, y + 0.08, 0.16, 0.24, 0.24, 0.2, '#ffc23a', 0, 0, t * 9 + 0.8);
}

/** A face black with soot: only the eyes and the grin are left. For a body `tall` high whose feet are at the pen. */
export function sooty(p: Pens, place: Place, tall: number, k: number, t: number): void {
  const u = tall / 1.65, b = place(p.solid), ink = '#2b2633', y = 1.06 * u, s = u * Math.min(1, k * 6);
  if (k <= 0) return;
  b.box(0, y, 0.02, 0.8 * s, 0.66 * s, 0.7 * s, ink).box(0.1 * u, 0.55 * u, 0.02, 0.3 * s, 0.24 * s, 0.44 * s, '#443c50').box(-0.14 * u, 0.42 * u, 0.02, 0.24 * s, 0.2 * s, 0.42 * s, ink);
  const blink = t % 1.1 < 0.12 ? 0.25 : 1;
  for (const e of [-1, 1]) b.box(e * 0.18 * u, y + 0.05 * u, 0.38 * u, 0.22 * s, 0.24 * s * blink, 0.03, '#ffffff').box(e * 0.16 * u, y + 0.04 * u, 0.4 * u, 0.09 * s, 0.12 * s * blink, 0.03, ink);
  b.box(0, y - 0.19 * u, 0.38 * u, 0.26 * s, 0.08 * s, 0.03, '#ffffff');
}

/** The mole: a velvet pear with a hard hat, spade hands and tiny specs. Faces +z, 1.5 tall. */
export function mole(p: Pens, place: Place, t: number): void {
  const b = place(p.solid), dig = Math.sin(t * 13) * 0.4;
  b.box(0, 0.45, 0, 0.92, 0.9, 0.7, '#5b4a78').box(0, 0.4, 0.33, 0.62, 0.62, 0.1, '#8f7cae').box(0, 1, 0.02, 0.72, 0.46, 0.6, '#5b4a78');
  b.box(0, 0.95, 0.42, 0.34, 0.22, 0.3, '#8f7cae').box(0, 1, 0.6, 0.18, 0.15, 0.1, '#ff8fae');
  for (const s of [-1, 1]) {
    b.box(s * 0.2, 1.1, 0.33, 0.2, 0.18, 0.05, '#e8f6ff').box(s * 0.19, 1.1, 0.36, 0.07, 0.1, 0.04, '#2a1f45');
    b.box(s * 0.56, 0.55 + dig * s * 0.3, 0.3, 0.32, 0.4, 0.16, '#ffb59a', -0.5 + dig * s, 0, s * 0.3);
    for (let i = 0; i < 3; i++) b.box(s * (0.46 + i * 0.1), 0.78 + dig * s * 0.3, 0.32, 0.06, 0.14, 0.08, '#fff3da');
    b.box(s * 0.24, 0.05, 0.12, 0.3, 0.1, 0.4, '#ffb59a');
  }
  b.box(0, 1.29, 0, 0.86, 0.1, 0.76, '#e0a800').box(0, 1.42, 0, 0.62, 0.22, 0.54, '#ffc928');
  place(p.bright).box(0, 1.42, 0.29, 0.2, 0.18, 0.08, '#fffbe0');
}

/** A child's balloon with its string, over the head at (x, y). */
export function balloon(p: Pens, x: number, y: number, z: number, size: number, c: string, light: string, sway: number): void {
  const s = size, cx = x + Math.sin(sway) * 0.12;
  p.solid.at(cx, y + 0.5 * s, z, 0, s, 0, Math.sin(sway) * 0.1);
  p.solid.box(0, 0.36, 0, 0.92, 0.7, 0.8, c).box(0, 0.36, 0, 0.7, 0.9, 0.62, c).box(0, 0.36, 0, 0.62, 0.62, 0.92, c).box(0, -0.14, 0, 0.14, 0.12, 0.14, light);
  p.bright.at(cx, y + 0.5 * s, z, 0, s).box(-0.22, 0.56, 0.44, 0.16, 0.2, 0.06, '#ffffff').box(0, -0.42, 0, 0.035, 0.5, 0.035, light);
}

export const glint = (h: Halos, x: number, y: number, z: number, c: string, t: number, size = 1): void => {
  h.add(x, y, z, 0.9 * size, c, 0.25 + 0.15 * Math.sin(t * 4));
  h.star(x, y, z + 0.05, (1.0 + 0.35 * Math.sin(t * 3.1)) * size, '#ffffff', 0.8 + 0.45 * Math.sin(t * 5.3));
};
