/** Every prop, as merged vertex-coloured geometry. Items are about 1 m, face +z, centred on the origin. */
import * as THREE from 'three';
import type { ItemKind } from '../contract.ts';
import { ball, Builder, caps, cone, cyl, extrude, ico, roundRect, starShape, tor, tube } from './geo.ts';
import { hash } from './bend.ts';

const PI = Math.PI;
const WHITE = '#f4f8ff';

// ---------------------------------------------------------------- the ten things
export function itemGeometries(): Record<ItemKind, THREE.BufferGeometry> {
  const carrot = new Builder()
    .add(new THREE.LatheGeometry([[0.001, -0.62], [0.07, -0.55], [0.15, -0.3], [0.23, 0], [0.27, 0.22], [0.2, 0.36], [0.001, 0.4]].map(([x, y]) => new THREE.Vector2(x, y)), 12), { c: '#ff6a10', c2: '#ff8c2a' })
    .add(tor(0.2, 0.018, PI, 10, 4), { c: '#d9500a', p: [0, 0, 0], r: [PI / 2, 0, 0], s: [1.1, 1.1, 1] })
    .add(tor(0.13, 0.018, PI, 10, 4), { c: '#d9500a', p: [0, -0.28, 0], r: [PI / 2, 0, 0.4], s: [1.1, 1.1, 1] });
  for (const [x, z, a] of [[0, 0, 0], [0.09, 0.03, -0.5], [-0.09, -0.02, 0.5], [0, -0.08, 0.1]])
    carrot.add(caps(0.055, 0.26, 7), { c: '#2f9e3c', c2: '#6fd44f', p: [x * 1.6, 0.52, z], r: [0, 0, a] });

  const hat = new Builder()
    .add(cyl(0.56, 0.56, 0.08, 20), { c: '#2d2a4a', p: [0, -0.3, 0] })
    .add(cyl(0.4, 0.34, 0.66, 18), { c: '#37335c', c2: '#4a4478', p: [0, 0.05, 0] })
    .add(cyl(0.365, 0.355, 0.15, 18), { c: '#e8364a', p: [0, -0.17, 0] })
    .add(ball(0.08, 8, 6), { c: '#ffd23f', p: [0.12, -0.17, 0.35] });

  const scarf = new Builder()
    .add(tor(0.36, 0.13, PI * 2, 20, 8), { c: '#e23b8a', r: [PI / 2 - 0.25, 0, 0], p: [0, 0.18, 0], s: [1.05, 1.05, 1] })
    .add(ball(0.15, 10, 8), { c: '#ff5aa5', p: [0.1, 0.07, 0.4] })
    .add(extrude(roundRect(0.22, 0.62, 0.06), 0.06, 0.03, 3), { c: '#e23b8a', p: [0.02, -0.28, 0.42], r: [0.05, 0, -0.16] })
    .add(extrude(roundRect(0.22, 0.5, 0.06), 0.06, 0.03, 3), { c: '#ff5aa5', p: [0.24, -0.2, 0.38], r: [0.05, 0, 0.3] });
  for (const [x, y, r] of [[0.0, -0.18, -0.16], [-0.03, -0.38, -0.16], [0.28, -0.2, 0.3]])
    scarf.add(new THREE.BoxGeometry(0.27, 0.07, 0.13), { c: '#fff1c9', p: [x, y, 0.42], r: [0.05, 0, r] });

  const button = new Builder()
    .add(cyl(0.46, 0.46, 0.14, 22), { c: '#19b8a6', r: [PI / 2, 0, 0] })
    .add(tor(0.4, 0.085, PI * 2, 22, 7), { c: '#33d6c0', p: [0, 0, 0.06] });
  for (const [x, y] of [[-0.13, -0.13], [0.13, -0.13], [-0.13, 0.13], [0.13, 0.13]])
    button.add(cyl(0.07, 0.07, 0.03, 10), { c: '#0b5a58', r: [PI / 2, 0, 0], p: [x, y, 0.075] });

  const glasses = new Builder();
  for (const x of [-0.29, 0.29]) {
    glasses.add(tor(0.23, 0.055, PI * 2, 20, 7), { c: '#ff3f7f', p: [x, 0, 0.1] })
      .add(cyl(0.22, 0.22, 0.04, 20), { c: '#1c1b38', c2: '#40407a', p: [x, 0, 0.09], r: [PI / 2, 0, 0] })
      .add(caps(0.025, 0.12, 6), { c: '#ffffff', p: [x - 0.07, 0.08, 0.125], r: [0, 0, -0.7] })
      .add(caps(0.035, 0.4, 6), { c: '#ff3f7f', p: [x * 1.75, 0.03, -0.12], r: [PI / 2, 0, 0] });
  }
  glasses.add(tor(0.075, 0.035, PI, 8, 6), { c: '#ff3f7f', p: [0, 0.03, 0.1] });

  const banana = new Builder();
  const curve: [number, number, number][] = [];
  for (let i = 0; i <= 8; i++) { const a = -PI * 0.95 + (i / 8) * PI * 0.9; curve.push([Math.cos(a) * 0.52, Math.sin(a) * 0.52 + 0.28, 0]); }
  banana.add(tube(curve, 0.155, 16, 8), { c: '#ffc814', c2: '#ffe14d' })
    .add(ball(0.15, 8, 6), { c: '#7a4b1c', p: curve[0], s: [0.9, 0.9, 0.9] })
    .add(ball(0.156, 8, 6), { c: '#7a4b1c', p: curve[8], s: [0.8, 0.8, 0.8] })
    .add(caps(0.05, 0.14, 6), { c: '#6b4218', p: [curve[8][0], curve[8][1] + 0.15, 0] });

  const flower = new Builder();
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * PI * 2;
    flower.add(ball(0.21, 9, 7), { c: '#ff5fb0', c2: '#ff9bd2', p: [Math.cos(a) * 0.3, Math.sin(a) * 0.3 + 0.12, 0], s: [1, 1, 0.5] });
  }
  flower.add(ball(0.2, 10, 8), { c: '#ffd23f', p: [0, 0.12, 0.08], s: [1, 1, 0.7] })
    .add(caps(0.045, 0.4, 6), { c: '#38a83f', p: [0, -0.42, -0.05] })
    .add(ball(0.14, 8, 6), { c: '#4fc552', p: [0.15, -0.42, -0.03], s: [1.2, 0.5, 0.4], r: [0, 0, 0.5] });

  const duck = new Builder()
    .add(ball(0.42, 14, 10), { c: '#ffc21a', c2: '#ffd83f', p: [0, -0.18, 0], s: [1.15, 0.8, 0.95] })
    .add(cone(0.2, 0.36, 8), { c: '#ffc21a', p: [-0.44, 0.02, 0], r: [0, 0, 0.8] })
    .add(ball(0.29, 14, 10), { c: '#ffd83f', p: [0.16, 0.28, 0.05] })
    .add(ball(0.13, 9, 6), { c: '#ff7a1a', p: [0.36, 0.22, 0.17], s: [1.5, 0.55, 1.1], r: [0, -0.6, 0] })
    .add(ball(0.06, 8, 6), { c: '#1c1b30', p: [0.17, 0.37, 0.31] })
    .add(ball(0.06, 8, 6), { c: '#1c1b30', p: [0.4, 0.37, 0.09] })
    .add(ball(0.022, 5, 4), { c: '#fff', p: [0.19, 0.395, 0.36] })
    .add(ball(0.22, 9, 6), { c: '#f5ac10', p: [-0.06, -0.12, 0.36], s: [1.2, 0.7, 0.4] });

  const star = new Builder()
    .add(extrude(starShape(0.56, 0.3), 0.16, 0.08, 2), { c: '#ffb400', c2: '#ffe04a' })
    .add(ball(0.05, 7, 5), { c: '#4a2a10', p: [-0.12, 0.06, 0.17], s: [1, 1.5, 0.5] })
    .add(ball(0.05, 7, 5), { c: '#4a2a10', p: [0.12, 0.06, 0.17], s: [1, 1.5, 0.5] })
    .add(tor(0.09, 0.022, PI, 8, 4), { c: '#4a2a10', p: [0, -0.06, 0.17], r: [0, 0, PI] });

  const mitten = new Builder()
    .add(ball(0.33, 12, 9), { c: '#8a45e0', c2: '#a566f2', p: [0, 0.12, 0], s: [1, 1.25, 0.62] })
    .add(ball(0.15, 9, 7), { c: '#9a55ec', p: [0.32, 0.02, 0], s: [1, 1.5, 0.8], r: [0, 0, -0.6] })
    .add(cyl(0.29, 0.29, 0.2, 14), { c: '#fff1f8', p: [0, -0.38, 0], s: [1, 1, 0.7] })
    .add(extrude(starShape(0.13, 0.065), 0.03, 0.01, 2), { c: '#ffd23f', p: [0, 0.15, 0.2] });

  const all = { carrot, hat, scarf, button, glasses, banana, flower, duck, star, mitten };
  const out = {} as Record<ItemKind, THREE.BufferGeometry>;
  for (const k of Object.keys(all) as ItemKind[]) out[k] = all[k].build();
  return out;
}

// ---------------------------------------------------------------- ownership rings
/** Blue is a plain round ring; orange has two little ears, so colour is not the only clue. */
export function ringGeometry(kid: 0 | 1): THREE.BufferGeometry {
  const c = kid === 0 ? '#0f6bff' : '#ff7a00';
  const lite = kid === 0 ? '#8fc4ff' : '#ffd08a';
  const b = new Builder()
    .add(tor(1, 0.105, PI * 2, 34, 8), { c })
    .add(tor(1, 0.035, PI * 2, 34, 5), { c: lite, p: [0, 0, 0.095] });
  if (kid === 1) for (const s of [-1, 1]) b.add(cone(0.24, 0.42, 4), { c, p: [s * 0.62, 1.02, 0], r: [0, 0, -s * 0.5], s: [1, 1, 0.45] });
  else for (const s of [-1, 1]) b.add(ball(0.17, 10, 8), { c, p: [s * 1.06, 0, 0] });
  return b.build();
}

// ---------------------------------------------------------------- nature
function lump(seed: number, detail: number, rough: number) {
  const g = ico(1, detail);
  const p = g.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), y = p.getY(i), z = p.getZ(i);
    const k = 1 + rough * (Math.sin(x * 2.7 + seed) + Math.sin(y * 3.1 + seed * 2.1) + Math.sin(z * 2.9 + seed * 3.7)) / 3;
    p.setXYZ(i, x * k, y * k, z * k);
  }
  g.computeVertexNormals();
  return g;
}

/** A plump spruce about 1 unit tall per tier set; rests on y = 0, height 1. */
export function treeGeometry(variant: number): THREE.BufferGeometry {
  const b = new Builder().add(cyl(0.05, 0.065, 0.2, 7), { c: '#7a4a35', p: [0, 0.08, 0] });
  const tiers = variant === 1 ? 3 : 4;
  const wide = [0.33, 0.4, 0.28][variant];
  const green = [['#1f7a68', '#36a583'], ['#2b7f55', '#55b46c'], ['#1d6f78', '#38a0a0']][variant];
  for (let i = 0; i < tiers; i++) {
    const t = i / tiers;
    const r = wide * (1 - t * 0.68);
    const h = 0.42 * (1 - t * 0.3);
    const y = 0.14 + t * 0.66;
    const tilt = (hash(variant, i) - 0.5) * 0.1;
    b.add(cone(r, h, 9), { c: green[0], c2: green[1], p: [0, y + h / 2, 0], r: [tilt, i * 0.6, tilt], flat: true });
    b.add(cone(r * 0.72, h * 0.72, 9), { c: '#dbe8ff', c2: '#ffffff', p: [0.008, y + h / 2 + h * 0.165, 0], r: [tilt, i * 0.6 + 0.3, tilt], flat: true });
  }
  return b.build();
}

export function rockGeometry(variant: number): THREE.BufferGeometry {
  return new Builder()
    .add(lump(variant * 5 + 1, 1, 0.35), { c: '#6a6590', c2: '#9088b4', s: [1.05, 0.95, 1], p: [0, 0.4, 0], snow: 0.62, flat: true })
    .add(lump(variant * 5 + 3, 1, 0.3), { c: '#625c88', c2: '#8a82b0', s: 0.5, p: [variant ? -0.85 : 0.85, 0.2, 0.3], snow: 0.6, flat: true })
    .build();
}

export function heapGeometry(): THREE.BufferGeometry {
  const b = new Builder();
  const c = '#bcd9ff', c2 = '#ffffff';
  b.add(ico(0.62, 3), { c, c2, p: [0, 0.34, 0], s: [1, 0.95, 1] })
    .add(ico(0.46, 2), { c, c2, p: [-0.6, 0.2, 0.16] })
    .add(ico(0.5, 2), { c, c2, p: [0.56, 0.22, 0.14] })
    .add(ico(0.36, 2), { c, c2, p: [0.05, 0.14, 0.62] })
    .add(ico(0.4, 2), { c, c2, p: [-0.08, 0.86, -0.05] });
  return b.build();
}

// ---------------------------------------------------------------- set pieces
export function iceBlockGeometry(): THREE.BufferGeometry {
  const g = lump(2, 1, 0.0);
  const p = g.attributes.position;
  for (let i = 0; i < p.count; i++) { // squash the ball into a chunky, chipped box
    const f = (v: number) => Math.sign(v) * Math.min(0.5, Math.abs(v) * 0.86);
    p.setXYZ(i, f(p.getX(i)), f(p.getY(i)), f(p.getZ(i)));
  }
  return new Builder().add(g, { c: '#3f9fe6', c2: '#bfeaff', flat: true })
    .add(new THREE.BoxGeometry(0.7, 0.14, 0.6), { c: '#ffffff', p: [0, 0.5, 0] }).build();
}
export const shardGeometry = () => new Builder().add(new THREE.OctahedronGeometry(0.5, 0), { c: '#5fb8f5', c2: '#e6f8ff', s: [0.55, 1, 0.4], flat: true }).build();

/** 1.3 m high at the far (-z) lip, unit half width and length: scaled by the thing. */
export function rampGeometry(kid: 0 | 1): THREE.BufferGeometry {
  const c = kid === 0 ? '#1f74f5' : '#ff7a08';
  const pale = kid === 0 ? '#d4e8ff' : '#ffeccf';
  const H = 1.3;
  const side = new THREE.Shape([new THREE.Vector2(0, -0.6), new THREE.Vector2(0, 0.02), new THREE.Vector2(1, H), new THREE.Vector2(1, -0.6)]);
  const b = new Builder()
    .add(new THREE.ExtrudeGeometry(side, { depth: 2, bevelEnabled: false }), { c: '#a9cdf5', c2: '#e8f4ff', r: [0, PI / 2, 0], p: [-1, 0, 0] });
  const a = Math.atan2(H, 1);
  const L = Math.hypot(1, H);
  const on = (t: number, lift: number): [number, number, number] => [0, t * H + lift * Math.cos(a), -t - lift * -Math.sin(a) * 1];
  const plate = new THREE.BoxGeometry(1.9, 0.05, L);
  b.add(plate, { c, p: on(0.5, 0.03), r: [a, 0, 0] });
  for (const x of [-0.97, 0.97]) b.add(new THREE.BoxGeometry(0.1, 0.2, L), { c: pale, p: [x, on(0.5, 0.06)[1], on(0.5, 0.06)[2]], r: [a, 0, 0] });
  for (const t of [0.2, 0.48, 0.76]) for (const s of [-1, 1]) {
    const q = on(t, 0.075);
    const bar = new THREE.BoxGeometry(0.72, 0.03, 0.2);
    bar.rotateY(-s * 0.62);
    b.add(bar, { c: '#ffffff', p: [s * 0.27, q[1], q[2]], r: [a, 0, 0] });
  }
  return b.build();
}

/** A turbo pad: a red plate with three yellow arrows pointing downhill (-z), 4 m wide and long. */
export function turboGeometry(): THREE.BufferGeometry {
  const b = new Builder().add(new THREE.BoxGeometry(3.8, 0.1, 4), { c: '#e8383d' });
  for (const z of [-1.2, 0, 1.2]) for (const s of [-1, 1]) {
    const bar = new THREE.BoxGeometry(1.7, 0.08, 0.5);
    bar.rotateY(-s * 0.6);
    b.add(bar, { c: '#ffe14a', p: [s * 0.68, 0.08, z] });
  }
  return b.build();
}

/** Poles and icy arch spanning the hill. Bells and doors are separate. */
export function gateGeometry(): THREE.BufferGeometry {
  const b = new Builder();
  for (const s of [-1, 1]) {
    b.add(cyl(0.55, 0.8, 5.4, 9), { c: '#4fa9ea', c2: '#d5f1ff', p: [s * 11.6, 2.3, 0], flat: true })
      .add(ico(0.95, 1), { c: '#e6f3ff', c2: '#ffffff', p: [s * 11.6, 5.2, 0] })
      .add(ico(1.3, 1), { c: '#c9ddfb', c2: '#ffffff', p: [s * 11.9, 0, 0.2], s: [1.2, 0.7, 1] });
  }
  const arc: [number, number, number][] = [];
  for (let i = 0; i <= 10; i++) { const x = -11.6 + (i / 10) * 23.2; arc.push([x, 5.0 + 1.5 * (1 - (x / 11.6) ** 2), 0]); }
  b.add(tube(arc, 0.42, 30, 8), { c: '#6fc0f5', c2: '#e4f6ff' });
  for (let i = 0; i < 27; i++) {
    const x = -10.8 + i * 0.83, y = 5.0 + 1.5 * (1 - (x / 11.6) ** 2);
    const l = 0.4 + hash(i, 3) * 0.7;
    b.add(cone(0.13, l, 6), { c: '#eafaff', c2: '#7cc8f5', p: [x, y - 0.32 - l / 2, 0.05], r: [PI, 0, 0] });
  }
  for (let i = 0; i < 14; i++) {
    const x = -10.6 + i * 1.63, y = 5.36 + 1.5 * (1 - (x / 11.6) ** 2);
    b.add(ico(0.55, 1), { c: '#dfeeff', c2: '#ffffff', p: [x, y, 0], s: [1.5, 0.5, 0.95] });
  }
  return b.build();
}
/** One leaf of the gate: x from 0 (hinge) to 1 (middle), unit wide, 3.6 high. */
export function doorGeometry(): THREE.BufferGeometry {
  const b = new Builder();
  for (let i = 0; i < 7; i++) {
    const x = 0.08 + i * 0.142;
    b.add(cyl(0.022, 0.026, 3.4, 7), { c: '#58aeea', c2: '#dff5ff', p: [x, 1.8, 0], s: [1, 1, 11] })
      .add(cone(0.045, 0.6, 7), { c: '#ffffff', p: [x, 3.7, 0], s: [1, 1, 11] });
  }
  for (const y of [0.7, 2.7]) b.add(new THREE.BoxGeometry(1, 0.26, 0.34), { c: '#8fd0f8', p: [0.5, y, 0] });
  return b.build();
}
/** A big bell hanging from the origin, with an ear bow for the orange one. */
export function bellGeometry(kid: 0 | 1): THREE.BufferGeometry {
  const c = kid === 0 ? '#0f63f0' : '#ff7300';
  const c2 = kid === 0 ? '#5aa9ff' : '#ffb14a';
  const prof = [[0.001, 0], [0.22, -0.03], [0.42, -0.25], [0.5, -0.65], [0.62, -1.0], [0.86, -1.25], [0.88, -1.36], [0.74, -1.36], [0.5, -1.1]].map(([x, y]) => new THREE.Vector2(x, y)).reverse();
  const b = new Builder()
    .add(new THREE.LatheGeometry(prof, 18), { c, c2 })
    .add(tor(0.72, 0.07, PI * 2, 22, 6), { c: '#fff4d0', p: [0, -1.12, 0], r: [PI / 2, 0, 0] })
    .add(ball(0.22, 10, 8), { c: '#ffd23f', p: [0, -1.42, 0] })
    .add(tor(0.16, 0.06, PI * 2, 12, 6), { c: '#ffd23f', p: [0, 0.12, 0] });
  if (kid === 1) for (const s of [-1, 1]) b.add(cone(0.24, 0.4, 4), { c, p: [s * 0.36, 0.02, 0], r: [0, 0, -s * 0.6], s: [1, 1, 0.5] });
  return b.build();
}

export function poleGeometry(): THREE.BufferGeometry {
  const b = new Builder();
  for (let i = 0; i < 5; i++) b.add(cyl(0.085, 0.085, 0.36, 8), { c: i % 2 ? '#ffffff' : '#ff4a5e', p: [0, 0.18 + i * 0.36, 0] });
  return b.add(ball(0.17, 8, 6), { c: '#ffd23f', p: [0, 1.86, 0] }).build();
}
export function lanternGeometry(): THREE.BufferGeometry {
  return new Builder()
    .add(cyl(0.09, 0.12, 3, 8), { c: '#5b3a4a', c2: '#7a5260', p: [0, 1.5, 0] })
    .add(caps(0.07, 0.8, 6), { c: '#6c4656', p: [0.36, 2.92, 0], r: [0, 0, PI / 2] })
    .add(cone(0.42, 0.34, 6), { c: '#4a3040', p: [0.72, 2.78, 0] })
    .add(cone(0.34, 0.2, 8), { c: '#ffffff', p: [0.72, 2.92, 0] })
    .add(cyl(0.3, 0.3, 0.07, 6), { c: '#4a3040', p: [0.72, 2.12, 0] }).build();
}
export const lampGeometry = () => new Builder().add(cyl(0.25, 0.21, 0.46, 6), { c: '#ffb23f', c2: '#fff0a8' }).build();

export const puffGeometry = () => new Builder().add(ico(1, 1), { c: '#d3e4ff', c2: '#ffffff' }).build();
export const sparkGeometry = () => new Builder().add(ball(1, 7, 5), { c: '#ffffff' }).build();
export const starGeometry = () => new Builder().add(extrude(starShape(1, 0.5), 0.2, 0.12, 1), { c: '#ffb300', c2: '#ffe873' }).build();
export const leafGeometry = () => new Builder().add(ball(0.5, 8, 6), { c: '#c5622d', c2: '#e8963e', s: [1, 0.3, 0.6] }).build();
export const twigGeometry = () => new Builder()
  .add(caps(0.07, 0.9, 6), { c: '#6b4630', c2: '#8a5c3c', r: [0, 0, 0.3] })
  .add(caps(0.05, 0.4, 6), { c: '#7a5036', p: [0.12, 0.25, 0], r: [0, 0, -0.7] }).build();

/** Rolled snow: a lumpy sphere of radius 1 with a wound band, dents in blue. */
export function snowballGeometry(): THREE.BufferGeometry {
  const g = new THREE.IcosahedronGeometry(1, 22);
  const p = g.attributes.position;
  const col = new Float32Array(p.count * 3);
  const v = new THREE.Vector3();
  const lo = new THREE.Color('#b4cff8'), hi = new THREE.Color('#fbfdff'), c = new THREE.Color();
  const dents: THREE.Vector3[] = [];
  for (let i = 0; i < 46; i++) {
    const y = 1 - (2 * (i + 0.5)) / 46, r = Math.sqrt(1 - y * y), a = i * 2.39996 + hash(i) * 0.5;
    dents.push(new THREE.Vector3(Math.cos(a) * r, y, Math.sin(a) * r));
  }
  for (let i = 0; i < p.count; i++) {
    v.fromBufferAttribute(p, i).normalize();
    let d = 0;
    for (let k = 0; k < dents.length; k++) {
      const size = 0.13 + 0.09 * hash(k, 5);
      d = Math.max(d, 1 - THREE.MathUtils.smoothstep(v.distanceTo(dents[k]), size * 0.35, size * 1.25));
    }
    const band = Math.abs(v.x + 0.13 * Math.sin(Math.atan2(v.y, v.z) * 2));
    const seam = Math.exp(-((band - 0.34) ** 2) / 0.0016);
    const lum = Math.sin(v.x * 5 + v.y * 3) * Math.sin(v.y * 4.4 + v.z * 5) * 0.012;
    const k = 1 + lum - d * 0.034 - seam * 0.028;
    p.setXYZ(i, v.x * k, v.y * k, v.z * k);
    c.copy(hi).lerp(lo, Math.min(1, d * 0.75 + seam * 0.6));
    c.toArray(col, i * 3);
  }
  g.setAttribute('color', new THREE.BufferAttribute(col, 3));
  g.deleteAttribute('uv');
  g.computeVertexNormals();
  // icosahedron faces are separate: average normals by position so it shades round
  const n = g.attributes.normal;
  const map = new Map<string, THREE.Vector3>();
  const key = (i: number) => `${p.getX(i).toFixed(4)},${p.getY(i).toFixed(4)},${p.getZ(i).toFixed(4)}`;
  for (let i = 0; i < p.count; i++) {
    const k = key(i);
    const a = map.get(k) ?? new THREE.Vector3();
    a.add(v.fromBufferAttribute(n, i));
    map.set(k, a);
  }
  for (let i = 0; i < p.count; i++) { v.copy(map.get(key(i))!).normalize(); n.setXYZ(i, v.x, v.y, v.z); }
  return g;
}

// ---------------------------------------------------------------- icons for the join screen
export function padIcon(): THREE.BufferGeometry {
  const s = new THREE.Shape();
  s.moveTo(-0.62, 0.34);
  s.lineTo(0.62, 0.34); s.bezierCurveTo(1.0, 0.34, 1.12, -0.1, 1.12, -0.45);
  s.bezierCurveTo(1.1, -0.72, 0.8, -0.72, 0.62, -0.42); s.quadraticCurveTo(0.52, -0.24, 0.36, -0.22);
  s.lineTo(-0.36, -0.22); s.quadraticCurveTo(-0.52, -0.24, -0.62, -0.42);
  s.bezierCurveTo(-0.8, -0.72, -1.1, -0.72, -1.12, -0.45); s.bezierCurveTo(-1.12, -0.1, -1.0, 0.34, -0.62, 0.34);
  return new Builder()
    .add(extrude(s, 0.22, 0.07, 8), { c: '#565d96', c2: '#7f88c8' })
    .add(new THREE.BoxGeometry(0.36, 0.12, 0.08), { c: WHITE, p: [-0.6, 0.05, 0.2] })
    .add(new THREE.BoxGeometry(0.12, 0.36, 0.08), { c: WHITE, p: [-0.6, 0.05, 0.2] })
    .add(cyl(0.13, 0.15, 0.14, 12), { c: '#2b2e50', p: [-0.27, -0.09, 0.2], r: [PI / 2, 0, 0] })
    .add(cyl(0.13, 0.15, 0.14, 12), { c: '#2b2e50', p: [0.27, -0.09, 0.2], r: [PI / 2, 0, 0] })
    .add(ball(0.075, 8, 6), { c: '#ffd23f', p: [0.6, 0.21, 0.19] })
    .add(ball(0.075, 8, 6), { c: '#5bd06a', p: [0.44, 0.05, 0.19] })
    .add(ball(0.075, 8, 6), { c: '#49b6ff', p: [0.76, 0.05, 0.19] }).build();
}
export function keyIcon(): THREE.BufferGeometry {
  return new Builder()
    .add(extrude(roundRect(0.95, 0.95, 0.2), 0.2, 0.06, 5), { c: '#8d97c8', c2: '#aab3dd', p: [0, -0.06, -0.04] })
    .add(extrude(roundRect(0.72, 0.72, 0.16), 0.12, 0.05, 5), { c: '#e8edff', c2: '#ffffff', p: [0, 0.03, 0.14] }).build();
}
/** A speech card behind the two icons, rimmed in the seat's colour, its tail pointing at the sleeper. */
export function cardIcon(rim: string): THREE.BufferGeometry {
  const tail = (k: number) => new THREE.Shape([new THREE.Vector2(-0.24 * k, -0.6), new THREE.Vector2(0.24 * k, -0.6), new THREE.Vector2(-0.14, -0.6 - 0.36 * k)]);
  return new Builder()
    .add(extrude(roundRect(2.62, 1.38, 0.4), 0.06, 0.03, 6), { c: rim, p: [0, 0, -0.06] })
    .add(extrude(tail(1.25), 0.05, 0.03, 2), { c: rim, p: [-0.14, 0, -0.06] })
    .add(extrude(roundRect(2.4, 1.16, 0.32), 0.06, 0.02, 6), { c: '#ffffff', p: [0, 0, 0] })
    .add(extrude(tail(0.8), 0.05, 0.02, 2), { c: '#ffffff', p: [-0.14, 0.07, 0] }).build();
}
/** The part that pulses: unit red/green button dome facing +z. */
export const buttonIcon = () => new Builder().add(ball(1, 14, 8), { c: '#ff2f4d', c2: '#ff7a86', s: [1, 1, 0.6] }).build();
export function playIcon(): THREE.BufferGeometry {
  const s = new THREE.Shape();
  s.moveTo(-0.38, 0.5); s.lineTo(0.55, 0); s.lineTo(-0.38, -0.5); s.closePath();
  return new Builder().add(extrude(s, 0.16, 0.12, 4), { c: '#2fb457', c2: '#6fe07f' }).build();
}

/** "Another friend": a fat arrow head pointing right, white with the seat's rim. Turn it for the left one. */
export function arrowIcon(rim: string): THREE.BufferGeometry {
  const head = (k: number, r: number) => {
    const s = new THREE.Shape();
    s.moveTo(-0.3 * k, 0.5 * k); s.quadraticCurveTo(-0.3 * k - r, 0, -0.3 * k, -0.5 * k); s.lineTo(0.5 * k, 0); s.closePath();
    return s;
  };
  return new Builder()
    .add(extrude(head(1, 0), 0.08, 0.13, 6), { c: rim })
    .add(extrude(head(0.72, 0), 0.1, 0.08, 6), { c: '#ffffff', p: [0.01, 0, 0.14] }).build();
}
/** "Up or down changes places": an up-down arrow, then me and somebody else going round each other. */
export function swapIcon(mine: string): THREE.BufferGeometry {
  const dark = '#565d96', other = '#b4bbda';
  const b = new Builder()
    .add(extrude(roundRect(2.5, 1.06, 0.36), 0.06, 0.03, 6), { c: mine, p: [0, 0, -0.06] })
    .add(extrude(roundRect(2.32, 0.88, 0.29), 0.06, 0.02, 6), { c: WHITE })
    .add(new THREE.BoxGeometry(0.13, 0.36, 0.06), { c: dark, p: [-0.82, 0, 0.08] });
  const tip = (x: number, y: number, r: number, k = 1, c = dark) => {
    const s = new THREE.Shape([new THREE.Vector2(-0.17 * k, 0), new THREE.Vector2(0.17 * k, 0), new THREE.Vector2(0, 0.2 * k)]);
    b.add(extrude(s, 0.04, 0.02, 2), { c, p: [x, y, 0.08], r: [0, 0, r] });
  };
  tip(-0.82, 0.15, 0); tip(-0.82, -0.15, PI);
  for (const [x, c] of [[-0.18, mine], [0.82, other]] as const) {
    b.add(ball(0.14, 14, 10), { c, p: [x, 0.09, 0.08], s: [1, 1, 0.5] })
      .add(new THREE.SphereGeometry(0.22, 14, 8, 0, PI * 2, 0, PI / 2), { c, p: [x, -0.24, 0.08], s: [1, 0.85, 0.4] });
  }
  for (const s of [1, -1]) {
    b.add(tor(0.3, 0.035, PI * 0.62, 12, 6), { c: dark, p: [0.32, s * 0.02, 0.1], r: [0, 0, PI * 0.19 + (s < 0 ? PI : 0)], s: [1, 0.95, 1] });
    tip(0.32 + s * 0.25, s * 0.17, s > 0 ? PI + 0.55 : 0.55, 0.6);
  }
  return b.build();
}

// ---------------------------------------------------------------- village
export function cabinGeometry(): THREE.BufferGeometry {
  const b = new Builder()
    .add(new THREE.BoxGeometry(4.4, 2.6, 3.8), { c: '#8a4f38', c2: '#b06a48', p: [0, 1.2, 0] });
  for (let i = 0; i < 4; i++) b.add(new THREE.BoxGeometry(4.5, 0.07, 3.9), { c: '#6d3b2a', p: [0, 0.45 + i * 0.6, 0] });
  const gable = new THREE.Shape([new THREE.Vector2(-2.2, 0), new THREE.Vector2(2.2, 0), new THREE.Vector2(0, 2.1)]);
  b.add(new THREE.ExtrudeGeometry(gable, { depth: 3.8, bevelEnabled: false }), { c: '#a5603f', p: [0, 2.5, -1.9] });
  for (const s of [-1, 1]) {
    const L = 3.7;
    b.add(new THREE.BoxGeometry(L, 0.2, 5), { c: '#5f3527', p: [s * 1.42, 3.5, 0], r: [0, 0, -s * 0.76] })
      .add(extrude(roundRect(L + 0.15, 0.55, 0.26), 4.9, 0.12, 4), { c: '#cfe0fb', c2: '#ffffff', p: [s * 1.6, 3.78, 0], r: [0, 0, -s * 0.76] });
  }
  b.add(new THREE.BoxGeometry(0.7, 1.7, 0.7), { c: '#8f8aa8', p: [1.2, 4.7, -0.7] })
    .add(ico(0.5, 1), { c: '#fff', p: [1.2, 5.6, -0.7], s: [1, 0.45, 1] })
    .add(new THREE.BoxGeometry(1.0, 1.7, 0.12), { c: '#4a2a22', p: [0, 0.85, 1.93] })
    .add(ico(1.1, 1), { c: '#dbe8ff', c2: '#fff', p: [-2.3, 0, 1.6], s: [1.3, 0.5, 1] })
    .add(ico(1.1, 1), { c: '#dbe8ff', c2: '#fff', p: [2.4, 0, 1.2], s: [1.3, 0.6, 1.4] });
  return b.build();
}
export function cabinWindows(): THREE.BufferGeometry {
  const b = new Builder();
  for (const x of [-1.35, 1.35]) b.add(extrude(roundRect(0.85, 0.85, 0.1), 0.1, 0.0, 3), { c: '#ffab38', c2: '#ffe08a', p: [x, 1.45, 1.92] });
  b.add(cyl(0.42, 0.42, 0.1, 14), { c: '#ffc355', p: [0, 3.35, 1.92], r: [PI / 2, 0, 0] });
  return b.build();
}
export function cloudGeometry(): THREE.BufferGeometry {
  const b = new Builder();
  for (const [x, y, r] of [[0, 0, 1], [-1.1, -0.2, 0.72], [1.15, -0.18, 0.78], [2, -0.36, 0.5], [-1.95, -0.38, 0.45], [0.5, 0.42, 0.7]])
    b.add(ico(r, 2), { c: '#000000', c2: '#ffffff', p: [x, y, 0], s: [1, 0.72, 0.7] });
  return b.build();
}
