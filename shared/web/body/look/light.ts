/** The light in the room, taken out of the picture before anything looks at it: evenings are dim and yellow. */
import { toLinear } from './colour.ts';

export const LINEAR = Float32Array.from({ length: 256 }, (_, v) => toLinear(v));
export type Light = readonly [number, number, number];
/** What `cut` paints where the player's lane ends. */
export const OUTSIDE = 128;
const clamp = (v: number, low: number, high: number) => Math.max(low, Math.min(high, v));

/**
 * What to multiply the light with to see the player as by day. A dim room is lifted by its own brightest things, never by the face:
 * that would make every skin the same. Lamp light is mostly taken away, not all: a green lawn would turn everybody pink.
 */
export function lightOf(rgba: Uint8ClampedArray): Light {
  const bright: number[] = [], sum = [0, 0, 0];
  for (let i = 0; i < rgba.length; i += 12) {
    if (rgba[i] === OUTSIDE && rgba[i + 1] === OUTSIDE && rgba[i + 2] === OUTSIDE) continue;
    const r = LINEAR[rgba[i]], g = LINEAR[rgba[i + 1]], b = LINEAR[rgba[i + 2]];
    bright.push(0.2126 * r + 0.7152 * g + 0.0722 * b);
    sum[0] += r ** 4; sum[1] += g ** 4; sum[2] += b ** 4; // bright things count more: they show the lamp's colour
  }
  if (!bright.length) return [1, 1, 1];
  bright.sort((a, b) => a - b);
  const lift = clamp(0.9 / Math.max(1e-4, bright[Math.floor(bright.length * 0.95)]), 1, 5);
  const own = sum.map((s) => Math.max(1e-4, (s / bright.length) ** 0.25)), grey = (own[0] + own[1] + own[2]) / 3;
  return own.map((c) => lift * clamp((grey / c) ** 0.75, 0.6, 2.2)) as unknown as Light;
}

/** In place. */
export function relight(rgba: Uint8ClampedArray, light: Light): void {
  const table = light.map((k) => Uint8ClampedArray.from(LINEAR, (v) => {
    const lit = Math.min(1, v * k);
    return 255 * (lit <= 0.0031308 ? 12.92 * lit : 1.055 * lit ** (1 / 2.4) - 0.055);
  }));
  for (let i = 0; i < rgba.length; i += 4) for (let c = 0; c < 3; c++) rgba[i + c] = table[c][rgba[i + c]];
}
