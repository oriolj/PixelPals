/**
 * Every block's paint, drawn here in code. One art direction: a box of painted wooden toys. Smooth
 * colour, one big motif per block, no pixel noise (the bevelled edges are light, see materials.ts).
 * Each face is a layer of one array texture, so mipmaps can never bleed between blocks.
 */
import * as THREE from 'three';
import { BLOCKS, type Block } from './contract.ts';

export const TILE_SIZE = 64;
const N = TILE_SIZE, TAU = Math.PI * 2;
type RGBA = [number, number, number, number];
/** The colour at x (to the right) and y (DOWN from the top), both 0..1. */
type Paint = (x: number, y: number) => RGBA;

const { abs, hypot, sin, cos, min, max, atan2, floor, round } = Math;
const hex = (c: string, a = 1): RGBA => [parseInt(c.slice(1, 3), 16), parseInt(c.slice(3, 5), 16), parseInt(c.slice(5, 7), 16), a * 255];
const mix = (a: RGBA, b: RGBA, k: number): RGBA => [a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k, a[2] + (b[2] - a[2]) * k, a[3] + (b[3] - a[3]) * k];
const WHITE = hex('#ffffff'), CREAM = hex('#fff3cf');

// Shapes: the distance to an edge, negative inside.
const disc = (x: number, y: number, r: number) => hypot(x, y) - r;
const pill = (x: number, y: number, w: number, h: number, r: number) => { const dx = abs(x) - w + r, dy = abs(y) - h + r; return hypot(max(dx, 0), max(dy, 0)) + min(max(dx, dy), 0) - r; };
const oval = (x: number, y: number, w: number, h: number) => (hypot(x / w, y / h) - 1) * min(w, h);
const turned = (x: number, y: number, a: number): [number, number] => [x * cos(a) + y * sin(a), y * cos(a) - x * sin(a)];
/** A leaf standing up: where two circles meet. */
const leaf = (x: number, y: number, w: number, h: number) => { const r = (h * h + w * w) / (2 * w); return hypot(abs(x) + r - w, y) - r; };
const heart = (x: number, y: number, s: number) => { const [a, b] = turned(x, y - s * 0.12, Math.PI / 4); return min(disc(abs(x) - s * 0.42, y + s * 0.3, s * 0.56), pill(a, b, s * 0.6, s * 0.6, s * 0.12)); };
const petals = (x: number, y: number, n: number, r: number, size: number) => { const a = round(atan2(y, x) / TAU * n) / n * TAU; const [u, v] = turned(x, y, a); return disc(u - r, v, size); };
/** Distance to a line that curls out from the centre. */
const swirl = (x: number, y: number, r: number, turns: number, width: number) => {
  const d = hypot(x, y), pitch = r / turns, a = atan2(y, x) / TAU, n = round(d / pitch - a);
  return max(abs(d - (n + a) * pitch) - width, d - r);
};
const wrap = (v: number) => v - round(v);
/** Lay a colour over another inside a shape. */
const over = (c: RGBA, d: number, color: RGBA, k = 1): RGBA => (d > 0.01 ? c : mix(c, color, k * min(1, max(0, 0.5 - d / 0.02))));
/** A shape carved into the wood or raised out of it: a darker crescent below, a lighter one above. */
const raised = (c: RGBA, f: (x: number, y: number) => number, x: number, y: number, color: RGBA, dark: RGBA): RGBA => {
  let out = over(c, f(x, y - 0.035), dark, 0.55);
  out = over(out, f(x, y), mix(color, WHITE, 0.45));
  return over(out, max(f(x, y), f(x, y - 0.03)), color);
};

// ---- the ground
const MINT = hex('#7fdc84'), MINT_DEEP = hex('#5cc577'), MINT_LIGHT = hex('#a4eda0');
/** Two soft tones, like felt that was brushed one way; it runs on from block to block. */
const felt = (a: RGBA, b: RGBA): Paint => (x, y) => mix(a, b, 0.22 * (0.5 + 0.5 * sin(TAU * (x + 0.12 * sin(TAU * y)))));
const meadow = felt(MINT, MINT_LIGHT);
const SOIL = ['#f58f86', '#ffbe8a', '#e2789a'].map((c) => hex(c));
/** Layered like a striped sweet; three wavy bands to a block, the same on every block, so they join up. */
const soil: Paint = (x, y) => {
  const v = (((y + 0.035 * sin(TAU * x)) % 1) + 1) % 1 * 3, i = floor(v) % 3, e = v - floor(v);
  return mix(mix(SOIL[(i + 2) % 3], SOIL[i], min(1, max(0, 0.5 + e * 12))), WHITE, e < 0.16 ? 0.32 * (1 - e / 0.16) : 0);
};
const turf: Paint = (x, y) => {
  const u = wrap(x * 2 - 0.5) / 2, hem = min(y - 0.2, disc(u, y - 0.2, 0.235)); // two round scallops to a block
  let c = over(soil(x, y), hem - 0.075, hex('#b9506f'), 0.4);
  c = over(c, hem - 0.045, CREAM);
  return over(c, hem, mix(meadow(x, y), MINT_DEEP, max(0, y - 0.1) * 1.1));
};
const STONE = hex('#aab6e6'), STONE_DARK = hex('#8391cc'), STONE_LIGHT = hex('#c6d0f5');
const rock: Paint = (x, y) => mix(STONE, STONE_LIGHT, 0.25 * (0.5 + 0.5 * sin(TAU * (y + 0.1 * sin(TAU * x)))));

/** A porthole of cream wood with a gem painted in it. The whole block carries the gem's colour. */
const treasure = (body: string, deep: string, gem: (x: number, y: number, c: RGBA) => RGBA): Paint => (x, y) => {
  const base = mix(hex(body), WHITE, 0.12 * (1 - y)), u = x - 0.5, v = y - 0.5;
  let c = over(base, disc(u, v - 0.02, 0.42), hex(deep), 0.55);
  c = over(c, disc(u, v, 0.395), CREAM);
  c = over(c, disc(u, v, 0.345), hex(deep), 0.22);
  return gem(u, v, c);
};
/** Painted block: a four-petal clover carved in every face. */
const toy = (color: string): Paint => {
  const c = hex(color), dark = mix(c, hex('#33205c'), 0.4), light = mix(c, WHITE, 0.2);
  return (x, y) => raised(mix(c, WHITE, 0.05 * (1 - y)), (u, v) => { const p = abs(u - 0.5), q = abs(v - 0.5); return min(disc(p - 0.095, q - 0.095, 0.1), pill(p, q, 0.06, 0.06, 0.01)); }, x, y, light, dark);
};
const PEBBLES: [number, number, number, number, string][] = [
  [0.25, 0.24, 0.23, 0.2, '#e9ddea'], [0.75, 0.2, 0.22, 0.16, '#b9b2dc'], [0.5, 0.56, 0.2, 0.17, '#cfc3e2'],
  [0.03, 0.62, 0.22, 0.18, '#a79fd0'], [0.27, 0.88, 0.2, 0.14, '#b9b2dc'], [0.76, 0.84, 0.23, 0.17, '#e9ddea'],
];

const PAINT = {
  grassA: meadow,
  grassB: (x, y) => { // a sprig: three leaves
    let c = meadow(x, y);
    for (const a of [-0.85, 0, 0.85]) { const [u, v] = turned(x - 0.5, y - 0.66, a); c = over(c, leaf(u, v + 0.2, 0.085, 0.19), MINT_DEEP, 0.75); }
    return c;
  },
  grassC: (x, y) => { // a big daisy
    const u = x - 0.5, v = y - 0.5;
    let c = over(meadow(x, y), petals(u, v - 0.03, 6, 0.155, 0.095), MINT_DEEP, 0.7);
    c = over(c, petals(u, v, 6, 0.155, 0.09), WHITE);
    return over(c, disc(u, v, 0.09), hex('#ffc93d'));
  },
  grassD: (x, y) => over(meadow(x, y), swirl(x - 0.5, y - 0.5, 0.3, 2.1, 0.022), MINT_DEEP, 0.55),
  grassSide: turf,
  dirtSide: soil,
  dirtTop: (x, y) => over(mix(SOIL[0], SOIL[1], 0.25 * (0.5 + 0.5 * sin(TAU * x))), swirl(x - 0.5, y - 0.5, 0.36, 2.4, 0.032), SOIL[1], 0.8),
  stoneA: rock,
  stoneB: (x, y) => raised(rock(x, y), (u, v) => oval(u - 0.5, v - 0.52, 0.27, 0.19), x, y, STONE_LIGHT, STONE_DARK),
  stoneC: (x, y) => raised(raised(rock(x, y), (u, v) => oval(u - 0.33, v - 0.36, 0.17, 0.13), x, y, STONE_LIGHT, STONE_DARK), (u, v) => oval(u - 0.67, v - 0.68, 0.14, 0.11), x, y, STONE_LIGHT, STONE_DARK),
  sand: (x, y) => { const w = wrap((y + 0.06 * sin(TAU * x)) * 2) / 2; return over(over(hex('#ffe7a8'), abs(w + 0.03) - 0.028, WHITE, 0.6), abs(w) - 0.022, hex('#f0c069'), 0.75); },
  snow: (x, y) => {
    const c = mix(hex('#ffffff'), hex('#dcecff'), 0.35 * (0.5 + 0.5 * sin(TAU * (x + y)))), [u, v] = [x - 0.5, y - 0.5];
    let d = 9;
    for (let i = 0; i < 3; i++) { const [p, q] = turned(u, v, i * Math.PI / 3); d = min(d, pill(p, q, 0.2, 0.024, 0.024), disc(abs(p) - 0.2, q, 0.04)); }
    return over(c, d, hex('#bfdcfa'), 0.8);
  },
  woodSide: (x, y) => { // turned like a table leg: broad flutes and one round knot
    const c = mix(hex('#d99a6c'), hex('#b97450'), 0.5 + 0.5 * cos(TAU * x * 2));
    const k = (u: number, v: number) => oval(u - 0.5, v - 0.5, 0.13, 0.19);
    return over(raised(c, k, x, y, hex('#f1c493'), hex('#8f5440')), oval(x - 0.5, y - 0.5, 0.055, 0.1), hex('#b97450'));
  },
  woodTop: (x, y) => { const d = hypot(x - 0.5, y - 0.5); return over(over(hex('#c98560'), d - 0.45, hex('#ffdcab')), abs(wrap(d / 0.15 - 0.45)) * 0.15 - 0.02, d < 0.44 ? hex('#e6a877') : hex('#c98560')); },
  leavesA: (x, y) => scales(x, y),
  leavesB: (x, y) => { // a blossom among them
    const u = x - 0.5, v = y - 0.5;
    let c = over(scales(x, y), petals(u, v - 0.03, 5, 0.12, 0.085), hex('#1d7f78'), 0.6);
    c = over(c, petals(u, v, 5, 0.12, 0.08), hex('#ffb0cb'));
    return over(c, disc(u, v, 0.065), hex('#fff0b8'));
  },
  planks: (x, y) => { // two wide boards with round pegs
    const row = y < 0.5 ? 0 : 1, v = y * 2 - row - 0.5, u = wrap(x - (row ? 0.5 : 0) - 0.5);
    let c = over(hex('#c98a3f'), pill(u, v / 2, 0.49, 0.235, 0.05), mix(hex(row ? '#ffcf78' : '#f7be64'), WHITE, 0.18 * max(0, -v * 2)));
    c = over(c, disc(abs(u) - 0.38, v / 2, 0.042), hex('#c98a3f'), 0.9);
    return over(c, disc(abs(u) - 0.38, v / 2 + 0.008, 0.028), hex('#fff0c0'));
  },
  brick: (x, y) => { // fat rounded bricks, two courses
    const row = y < 0.5 ? 0 : 1, v = y - row * 0.5 - 0.25, s = x * 1 + row * 0.5, u = wrap(s - 0.5);
    let c = over(hex('#ffe3cf'), pill(u, v - 0.015, 0.455, 0.2, 0.09), hex('#a83d4c'), 0.7);
    c = over(c, pill(u, v, 0.455, 0.195, 0.09), hex('#ff9583'));
    return over(c, pill(u, v - 0.018, 0.455, 0.178, 0.085), hex(row ? '#f0685f' : '#e85a5c'));
  },
  cobble: (x, y) => {
    let c = hex('#746a9f');
    for (const [cx, cy, w, h, color] of PEBBLES) c = raised(c, (u, v) => oval(wrap(u - cx), wrap(v - cy), w, h), x, y, hex(color), hex('#51487e'));
    return c;
  },
  glass: (x, y) => {
    const u = x - 0.5, v = y - 0.5, [p, q] = turned(u + 0.1, v + 0.1, -Math.PI / 4), [r, s] = turned(u - 0.02, v - 0.02, -Math.PI / 4);
    let c = over(hex('#ffffff', 0.92), pill(u, v, 0.43, 0.43, 0.16), hex('#c8f2ff', 0.22));
    c = over(c, pill(p, q, 0.17, 0.035, 0.035), hex('#ffffff', 0.85));
    return over(c, pill(r, s, 0.08, 0.022, 0.022), hex('#ffffff', 0.75));
  },
  water: (x, y) => { // rows of round wavelets
    const row = floor(y * 2), u = wrap(x * 2 + row * 0.5) / 2, v = y - row / 2 - 0.3;
    const crest = max(abs(hypot(u, v) - 0.2) - 0.024, v + 0.05);
    return over(mix(hex('#3fc1e8', 0.8), hex('#62d3ef', 0.8), 0.5 + 0.5 * sin(TAU * y * 2)), crest, hex('#d5f8ff', 0.92));
  },
  ice: (x, y) => { // one big twinkle in pale glass
    const u = abs(x - 0.5), v = abs(y - 0.5), star = Math.sqrt(u) + Math.sqrt(v) - Math.sqrt(0.32);
    return over(over(mix(hex('#c9f4fb'), hex('#a5e3f5'), y), pill(x - 0.5, y - 0.5, 0.4, 0.4, 0.16), hex('#d9f9ff'), 0.6), star * 0.35, WHITE);
  },
  coal: treasure('#6a6685', '#3d3857', (x, y, c) => { // a liquorice wheel
    const wheel = over(over(c, disc(x, y - 0.03, 0.27), hex('#8f7f96'), 0.6), disc(x, y, 0.265), hex('#352f4d'));
    return over(wheel, swirl(x, y, 0.235, 2.3, 0.02), hex('#8d86b3'));
  }),
  gold: (x, y) => { // plain gold, all of it: a polished ingot with one gleam
    const u = x - 0.5, v = y - 0.5, [p, q] = turned(u, v, -Math.PI / 4);
    let c = over(mix(hex('#ffd84f'), hex('#ffb91f'), y), pill(u, v - 0.02, 0.38, 0.38, 0.12), hex('#e58d00'), 0.6);
    c = over(c, pill(u, v, 0.375, 0.375, 0.12), mix(hex('#fff08f'), hex('#ffc62b'), y));
    c = over(c, max(abs(q + 0.08) - 0.05, pill(u, v, 0.33, 0.33, 0.1)), hex('#fffbd8'), 0.9);
    return over(c, max(abs(q - 0.035) - 0.018, pill(u, v, 0.33, 0.33, 0.1) + p * 0), hex('#fffbd8'), 0.75);
  },
  diamond: treasure('#7fe3e6', '#2796b8', (x, y, c) => { // a round sparkle with eight points
    const a = atan2(y, x), r = 0.2 + 0.075 * cos(a * 8);
    const s = over(over(c, disc(x, y - 0.03, r + 0.01), hex('#1b7fa6'), 0.5), hypot(x, y) - r, hex('#35c4e6'));
    return over(over(s, petals(x, y, 4, 0.075, 0.055), hex('#a8f5ff')), disc(x, y, 0.06), WHITE);
  }),
  ruby: treasure('#ff8fae', '#c22a5e', (x, y, c) => over(over(over(c, heart(x, y - 0.03, 0.215), hex('#8f1a48'), 0.5), heart(x, y, 0.21), hex('#f5305f')), oval(x + 0.09, y + 0.09, 0.055, 0.035), hex('#ffd0dc'))),
  emerald: treasure('#79e0a2', '#12805a', (x, y, c) => { // two leaves on a stem
    let s = c;
    for (const side of [-1, 1]) { const [u, v] = turned(x - side * 0.105, y + 0.01, side * 0.7); s = over(over(s, leaf(u, v - 0.03, 0.105, 0.21), hex('#0a5f45'), 0.45), leaf(u, v, 0.1, 0.205), hex(side < 0 ? '#1fbd76' : '#14a368')); s = over(s, leaf(u, v, 0.016, 0.15), hex('#c6ffd9')); }
    return over(s, pill(x, y - 0.2, 0.022, 0.07, 0.02), hex('#0f8a5a'));
  }),
  lamp: (x, y) => {
    const u = x - 0.5, v = y - 0.5, d = hypot(u, v);
    const c = over(hex('#d9763f'), pill(u, v, 0.44, 0.44, 0.2), hex('#ffcf66'));
    return over(over(c, d - 0.33, hex('#ffe48f')), d - 0.2, hex('#fffbe2'));
  },
  cloud: (x, y) => { let c = WHITE; for (const [a, b, r] of [[0.3, 0.42, 0.2], [0.72, 0.66, 0.24]]) c = over(over(c, disc(x - a, y - b - 0.035, r), hex('#d3e2fb'), 0.8), disc(x - a, y - b, r), WHITE); return c; },
  white: toy('#f1eff6'), red: toy('#f04b50'), orange: toy('#ff9540'), yellow: toy('#ffd640'), green: toy('#4fbf4b'), blue: toy('#3f8ef5'),
  purple: toy('#9c66ea'), pink: toy('#ff90c8'), black: toy('#443f5e'),
} satisfies Record<string, Paint>;

/** Leaves lie over each other like roof tiles; deep sea green, so no one takes a tree for grass. */
function scales(x: number, y: number): RGBA {
  let c = hex('#219484');
  for (let row = -1; row <= 2; row++) { // the lower rows lie under the upper ones
    const k = 2 - row, u = wrap(x * 2 + (k & 1) * 0.5) / 2, v = y - k * 0.5 + 0.12;
    if (v > 0.42 || v < -0.5) continue;
    const f = (p: number, q: number) => max(leaf(p, q, 0.25, 0.4), -q - 0.3);
    c = over(over(c, f(u, v - 0.035), hex('#14706c'), 0.6), f(u, v), mix(hex('#3cc29b'), hex('#27a18c'), min(1, max(0, 0.55 - v * 1.4))));
    c = over(c, max(abs(u) - 0.012, abs(v - 0.08) - 0.12), hex('#8be8bb'), 0.4);
  }
  return c;
}

type TileName = keyof typeof PAINT;
const NAMES = Object.keys(PAINT) as TileName[];
const at = (name: TileName) => NAMES.indexOf(name);

/** Which layers a block shows: variants of the top, of the sides, and of the bottom. */
export interface Faces { top: readonly number[]; side: readonly number[]; bottom: readonly number[] }
const list = (...names: TileName[]) => names.map(at);
const same = (...names: TileName[]): Faces => { const l = list(...names); return { top: l, side: l, bottom: l }; };
const SPECIAL: Partial<Record<Block, Faces>> = {
  // mostly plain: a motif is something to find, not a pattern
  grass: { top: list('grassA', 'grassA', 'grassA', 'grassB', 'grassA', 'grassA', 'grassD', 'grassA', 'grassA', 'grassA', 'grassC'), side: list('grassSide'), bottom: list('dirtTop') },
  dirt: { top: list('dirtTop'), side: list('dirtSide'), bottom: list('dirtTop') },
  stone: same('stoneA', 'stoneA', 'stoneB', 'stoneA', 'stoneC'),
  leaves: same('leavesA', 'leavesA', 'leavesA', 'leavesA', 'leavesA', 'leavesB'),
  wood: { top: list('woodTop'), side: list('woodSide'), bottom: list('woodTop') },
};
export const FACES: readonly Faces[] = BLOCKS.map((b) => SPECIAL[b] ?? same(b as TileName));

export const TILE_COUNT = NAMES.length;
/** All layers, rows bottom-up as WebGL wants them. Pure: no GPU, no DOM. */
export const TILE_DATA = (() => {
  const out = new Uint8Array(TILE_COUNT * N * N * 4);
  let o = 0;
  for (const name of NAMES) for (let y = N - 1; y >= 0; y--) for (let x = 0; x < N; x++) {
    const c = PAINT[name]((x + 0.5) / N, (y + 0.5) / N);
    for (let k = 0; k < 4; k++) out[o++] = Math.max(0, Math.min(255, c[k] + 0.5));
  }
  return out;
})();

/** A few colours out of a block's own paint, for its crumbs. */
export const CRUMB_COLORS: readonly THREE.Color[][] = FACES.map((f) => [[0.12, 0.5], [0.5, 0.88], [0.5, 0.5], [0.3, 0.3], [0.8, 0.65]].map(([x, y], i) => {
  const o = ((i % 2 ? f.top : f.side)[0] * N * N + floor(y * N) * N + floor(x * N)) * 4;
  return new THREE.Color().setRGB(TILE_DATA[o] / 255, TILE_DATA[o + 1] / 255, TILE_DATA[o + 2] / 255, THREE.SRGBColorSpace);
}));

const made = new Map<THREE.Wrapping, THREE.DataArrayTexture>();
/** `flows` repeats, for water that slides over its block; the rest must stop at the edge. */
export function tileTexture(flows = false): THREE.DataArrayTexture {
  const wrapping = flows ? THREE.RepeatWrapping : THREE.ClampToEdgeWrapping;
  let texture = made.get(wrapping);
  if (texture) return texture;
  texture = new THREE.DataArrayTexture(TILE_DATA, N, N, TILE_COUNT);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.wrapS = texture.wrapT = wrapping;
  texture.magFilter = THREE.LinearFilter;
  texture.minFilter = THREE.LinearMipmapLinearFilter;
  texture.generateMipmaps = true;
  texture.anisotropy = 4;
  texture.needsUpdate = true;
  made.set(wrapping, texture);
  return texture;
}
