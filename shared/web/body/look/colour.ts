/** Colours as eyes compare them (CIE Lab), and the few that an avatar can wear: near ones look alike anyway, and few make votes agree. */
export type Rgb = readonly [number, number, number];
export type Lab = readonly [number, number, number];

export const toLinear = (v: number): number => (v <= 10.31 ? v / 3294.6 : ((v / 255 + 0.055) / 1.055) ** 2.4);
const cube = (t: number) => (t > 0.008856 ? Math.cbrt(t) : 7.787 * t + 16 / 116);
/** From linear light, 0..1. */
export function lab(r: number, g: number, b: number): Lab {
  const x = cube((0.4124 * r + 0.3576 * g + 0.1805 * b) / 0.9505), y = cube(0.2126 * r + 0.7152 * g + 0.0722 * b), z = cube((0.0193 * r + 0.1192 * g + 0.9505 * b) / 1.089);
  return [116 * y - 16, 500 * (x - y), 200 * (y - z)];
}
export function labOf(hex: string): Lab {
  const [r, g, b] = [1, 3, 5].map((i) => toLinear(parseInt(hex.slice(i, i + 2), 16)));
  return lab(r, g, b);
}

/** `hex`: what the avatar wears. `at`: one of the colours that a camera sees it as. */
export interface Paint { hex: string; at: Lab }
/** Worn colour first, then how else it is seen: dark clothes are nearly black in a room, and white ones grey. */
const paints = (...rows: string[]): Paint[] => rows.flatMap((row) => row.split(' ').map((seen, _, all) => ({ hex: all[0], at: labOf(seen) })));

export const CLOTHES = paints(
  '#d9483b #a02c28', '#8e2f38 #6b1f22 #4a1a1c', '#f08bb4 #e9b3bd', '#d6418a', '#f0883a #c9612a', '#f5c93b #c9a42f', '#dcc7a3 #b79f7c #8f7f66',
  '#7d5a3c #54402e #3c2c20', '#8fc750', '#4caf50', '#2f6b45 #1f4030 #4d5a35', '#2aa5a0 #1d6a6c #7cc9c9', '#8ec5ee', '#3f7fe0 #5a7fae #2a56a8',
  '#34457a #1c2542 #3a4a68', '#8a5cc9 #54367a #a98ac0', '#f4f4f0 #d9dce2', '#aeb2b8', '#7d828a #5a5d63', '#34363f #2a2b31 #141416 #38383c',
);
/** From very light to very deep, one step apart to the eye, so that no skin is far from its own. */
export const SKIN = paints('#f7dcc8', '#f0c8a8', '#eab998', '#d59c72', '#bd8259', '#a06a45', '#825236', '#66402b', '#4c3022', '#38241b');
export const HAIR = {
  black: paints('#26211f'), brown: paints('#46301f', '#2e2019', '#6f4a2c', '#946539'), blond: paints('#c99a5b', '#ead09a'), red: paints('#b3532a'), grey: paints('#9b9b9e', '#e6e4e0'),
};

/** The nearest paint. `light` below 1: how light it is counts less than its hue, because shade changes the first. */
export function nearest(c: Lab, from: readonly Paint[], light = 1): Paint {
  let best = from[0], least = Infinity;
  for (const paint of from) {
    const { at } = paint;
    const d = ((c[0] - at[0]) * light) ** 2 + (c[1] - at[1]) ** 2 + (c[2] - at[2]) ** 2;
    if (d < least) { least = d; best = paint; }
  }
  return best;
}
