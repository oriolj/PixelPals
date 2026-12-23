/**
 * The friends to choose from (CAST). Each is ONE skinned mesh with rigid parts (one
 * draw call), posed by code: a mode sets targets, everything eases. They are modelled
 * facing +z, feet at y = 0. Any seat can be any friend: the clothes (scarf, mittens)
 * carry the seat's colour, and nobody's fur wears another seat's blue or orange.
 */
import * as THREE from 'three';
import { SEAT_COLORS, type Seat } from '../contract.ts';
import { ball, Builder, caps, cone, cyl, extrude, roundRect, tor, tube } from './geo.ts';

const PI = Math.PI;
type V3 = [number, number, number];
const B = { root: 0, body: 1, head: 2, armL: 3, armR: 4, legL: 5, legR: 6, eyes: 7, lids: 8, open: 9, smile: 10, tail: 11, scarf: 12 } as const;
const PARENT = [-1, 0, 1, 1, 1, 0, 0, 2, 2, 2, 2, 1, 1];

/** `big`: modelled at the grown-up's size; the others are modelled at a kid's. */
interface Spec { pivots: V3[]; build(b: Builder, wear: Wear, seat: Seat): void; height: number; big?: true }

/** What tells the seats apart, whoever is inside. */
interface Wear { c: string; stripe: string; mitt: string; cuff: string }
const WEAR: readonly Wear[] = [
  { c: '#ee2f45', stripe: '#ffd9c9', mitt: '#e8404f', cuff: '#fff0dc' },
  { c: '#2478ff', stripe: '#d5e8ff', mitt: '#2f80ff', cuff: '#ffffff' },
  { c: '#ff8c12', stripe: '#fff0cf', mitt: '#ff9620', cuff: '#ffffff' },
];

function face(b: Builder, eye: V3, r: number, gap: number, opts: { sclera?: string; mouth: V3; mouthR: number; cheek?: number; cheekColor?: string }) {
  for (const s of [-1, 1]) {
    const x = s * gap;
    if (opts.sclera) b.add(ball(r * 1.32, 14, 10), { c: opts.sclera, p: [x, eye[1], eye[2] - r * 0.28], s: [1, 1.15, 0.55], bone: B.eyes });
    b.add(ball(r, 14, 10), { c: '#1b1730', p: [x - s * r * 0.12, eye[1], eye[2]], s: [1, 1.2, 0.6], bone: B.eyes })
      .add(ball(r * 0.36, 8, 6), { c: '#ffffff', p: [x + r * 0.22, eye[1] + r * 0.45, eye[2] + r * 0.5], s: [1, 1, 0.6], bone: B.eyes })
      .add(ball(r * 0.17, 6, 5), { c: '#ffffff', p: [x - r * 0.35, eye[1] - r * 0.45, eye[2] + r * 0.5], bone: B.eyes })
      .add(tor(r * 0.95, r * 0.24, PI, 12, 6), { c: '#1b1730', p: [x, eye[1] + r * 0.2, eye[2] + r * 0.12], r: [0.1, 0, PI], bone: B.lids });
    if (opts.cheek) b.add(ball(opts.cheek, 10, 8), { c: opts.cheekColor ?? '#ff8fa8', p: [x * 1.72, eye[1] - r * 1.5, eye[2] - r * 0.75], s: [1.15, 0.75, 0.45], bone: B.head });
  }
  const m = opts.mouth;
  b.add(tor(opts.mouthR, opts.mouthR * 0.2, PI, 12, 5), { c: '#3a1f33', p: m, r: [0.25, 0, PI], bone: B.smile })
    .add(ball(opts.mouthR * 1.15, 12, 8), { c: '#7a1f3a', p: [m[0], m[1] - opts.mouthR * 0.7, m[2] - opts.mouthR * 0.2], s: [1, 1.1, 0.55], bone: B.open })
    .add(ball(opts.mouthR * 0.75, 10, 6), { c: '#ff7f96', p: [m[0], m[1] - opts.mouthR * 1.2, m[2] + opts.mouthR * 0.14], s: [1, 0.6, 0.5], bone: B.open });
}

function scarf(b: Builder, y: number, R: number, r: number, c: string, stripe: string, squash = 1) {
  b.add(tor(R, r, PI * 2, 22, 8), { c, p: [0, y, 0], r: [PI / 2, 0, 0], s: [1, squash, 1.05], bone: B.body })
    .add(ball(r * 1.15, 10, 8), { c, p: [R * 0.45, y - r * 0.2, -R * squash * 0.92], bone: B.body });
  // two tails flying behind, seen all the time from the chase camera
  for (const [dx, len, tilt] of [[0.45, 4.6, 0.12], [0.14, 3.8, -0.1]]) {
    for (let i = 0; i < 3; i++) {
      const t = (i + 0.5) / 3;
      b.add(new THREE.BoxGeometry(r * 1.5, (len * r) / 3 * 1.02, r * 0.55, 2, 1, 1), {
        c: i === 1 ? stripe : c, p: [R * dx + tilt * t * len * r, y - r * 0.4 - t * len * r, -R * squash * 1.0 - r * 0.45], r: [0, 0, tilt], bone: B.scarf,
      });
    }
  }
}

const BEAR: Spec = {
  height: 2.5,
  big: true,
  pivots: [[0, 0, 0], [0, 0.62, 0], [0, 1.62, 0.02], [0.66, 1.42, 0.05], [-0.66, 1.42, 0.05], [0.32, 0.5, 0], [-0.32, 0.5, 0], [0, 2.14, 0.5], [0, 2.14, 0.5], [0, 1.86, 0.8], [0, 1.86, 0.8], [0, 0.7, -0.6], [0, 1.55, -0.5]],
  build(b, wear) {
    const fur = '#a5643a', dark = '#7d4527', pale = '#efc493';
    b.add(ball(0.78, 28, 20), { c: dark, c2: fur, p: [0, 0.98, 0], s: [1, 1.02, 0.88], bone: B.body })
      .add(ball(0.58, 26, 20), { c: '#e5b27c', c2: pale, p: [0, 0.92, 0.34], s: [0.88, 0.98, 0.72], bone: B.body })
      .add(ball(0.2, 10, 8), { c: pale, p: [0, 0.72, -0.72], bone: B.tail });
    b.add(ball(0.62, 22, 16), { c: fur, c2: '#bd7848', p: [0, 2.06, 0.05], s: [1.08, 0.95, 0.95], bone: B.head });
    for (const s of [-1, 1]) {
      b.add(ball(0.23, 12, 10), { c: fur, p: [s * 0.5, 2.54, 0], s: [1, 1, 0.6], bone: B.head })
        .add(ball(0.14, 10, 8), { c: '#f0a58c', p: [s * 0.5, 2.54, 0.1], s: [1, 1, 0.5], bone: B.head })
        .add(caps(0.21, 0.52, 12), { c: dark, c2: fur, p: [s * 0.72, 1.12, 0.05], r: [0, 0, s * 0.12], bone: s > 0 ? B.armL : B.armR })
        .add(ball(0.25, 12, 10), { c: wear.mitt, p: [s * 0.76, 0.76, 0.07], bone: s > 0 ? B.armL : B.armR })
        .add(tor(0.2, 0.07, PI * 2, 14, 6), { c: wear.cuff, p: [s * 0.745, 0.95, 0.065], r: [PI / 2, 0, 0], bone: s > 0 ? B.armL : B.armR })
        .add(caps(0.27, 0.2, 12), { c: dark, c2: fur, p: [s * 0.34, 0.36, 0], bone: s > 0 ? B.legL : B.legR })
        .add(ball(0.27, 12, 8), { c: dark, p: [s * 0.36, 0.14, 0.12], s: [1, 0.55, 1.35], bone: s > 0 ? B.legL : B.legR });
    }
    b.add(ball(0.3, 14, 10), { c: pale, c2: '#ffdfb5', p: [0, 1.9, 0.53], s: [1.15, 0.85, 0.85], bone: B.head })
      .add(ball(0.12, 10, 8), { c: '#2a1a26', p: [0, 2.03, 0.8], s: [1.3, 0.85, 0.8], bone: B.head });
    face(b, [0, 2.2, 0.585], 0.105, 0.245, { sclera: '#fffaf0', mouth: [0, 1.88, 0.78], mouthR: 0.1, cheek: 0.1, cheekColor: '#ff8f7a' });
    scarf(b, 1.52, 0.5, 0.17, wear.c, wear.stripe, 0.92);
  },
};

const PENGUIN: Spec = {
  height: 1.75,
  pivots: [[0, 0, 0], [0, 0.25, 0], [0, 1.02, 0], [0.42, 0.95, 0], [-0.42, 0.95, 0], [0.2, 0.2, 0], [-0.2, 0.2, 0], [0, 1.37, 0.4], [0, 1.37, 0.4], [0, 1.12, 0.52], [0, 1.12, 0.52], [0, 0.3, -0.4], [0, 1.0, -0.3]],
  build(b, wear, seat) {
    const home = seat === 1; // blue feathers only on the blue kid
    const blue = home ? SEAT_COLORS[1] : '#4a4d60', deep = home ? '#1c56c4' : '#30323f';
    b.add(ball(0.52, 28, 20), { c: deep, c2: blue, p: [0, 0.64, 0], s: [1, 1.14, 0.92], bone: B.body })
      .add(ball(0.42, 26, 20), { c: '#e8efff', c2: '#ffffff', p: [0, 0.6, 0.2], s: [0.92, 1.1, 0.8], bone: B.body })
      .add(cone(0.16, 0.3, 6), { c: deep, p: [0, 0.27, -0.5], r: [-2.1, 0, 0], s: [1.3, 1, 0.6], bone: B.tail })
      .add(ball(0.5, 22, 16), { c: blue, c2: home ? '#5aa0ff' : '#686c82', p: [0, 1.36, 0], s: [1.04, 0.96, 0.94], bone: B.head });
    for (const s of [-1, 1]) {
      b.add(ball(0.265, 14, 12), { c: '#ffffff', p: [s * 0.17, 1.37, 0.245], s: [0.98, 1.12, 0.84], bone: B.head })
        .add(ball(0.2, 12, 10), { c: deep, c2: blue, p: [s * 0.53, 0.7, 0], s: [0.42, 1.55, 0.9], r: [0, 0, s * 0.16], bone: s > 0 ? B.armL : B.armR })
        .add(ball(0.19, 12, 8), { c: '#ff9a1f', p: [s * 0.2, 0.09, 0.14], s: [1, 0.45, 1.45], bone: s > 0 ? B.legL : B.legR });
    }
    b.add(ball(0.24, 12, 10), { c: '#ffffff', p: [0, 1.2, 0.27], s: [1.2, 0.8, 0.8], bone: B.head })
      .add(cone(0.12, 0.26, 10), { c: '#ff9a1f', c2: '#ffc04a', p: [0, 1.24, 0.56], r: [PI / 2, 0, 0], s: [1.35, 1, 0.75], bone: B.head });
    face(b, [0, 1.42, 0.445], 0.095, 0.17, { mouth: [0, 1.12, 0.48], mouthR: 0.07, cheek: 0.075 });
    // bobble hat
    b.add(new THREE.SphereGeometry(0.5, 18, 8, 0, PI * 2, 0, PI * 0.42), { c: home ? '#fff3f3' : wear.c, c2: home ? '#ffffff' : wear.c, p: [0, 1.42, -0.03], s: [1.08, 1.06, 1.0], r: [-0.18, 0, 0], bone: B.head })
      .add(tor(0.475, 0.085, PI * 2, 22, 7), { c: home ? '#bfe0ff' : wear.stripe, p: [0, 1.56, -0.04], r: [PI / 2 - 0.18, 0, 0], s: [1.03, 0.98, 1], bone: B.head })
      .add(ball(0.15, 10, 8), { c: home ? '#7fc0ff' : wear.stripe, c2: home ? '#d5ecff' : '#ffffff', p: [0, 2.0, -0.12], bone: B.head });
    scarf(b, 1.0, 0.34, 0.105, home ? '#ffffff' : wear.c, home ? '#7fc0ff' : wear.stripe, 0.95);
  },
};

const FOX: Spec = {
  height: 1.8,
  pivots: [[0, 0, 0], [0, 0.25, 0], [0, 1.02, 0], [0.36, 0.95, 0.02], [-0.36, 0.95, 0.02], [0.18, 0.25, 0], [-0.18, 0.25, 0], [0, 1.4, 0.4], [0, 1.4, 0.4], [0, 1.13, 0.55], [0, 1.13, 0.55], [0, 0.35, -0.35], [0, 1.0, -0.28]],
  build(b, wear, seat) {
    const home = seat === 2; // bright orange only on the orange kid, russet on the others
    const fur = home ? SEAT_COLORS[2] : '#b5512f', deep = home ? '#ee6c10' : '#96402a', lite = home ? '#ffb347' : '#cd6d45', brown = '#5a2f2a';
    b.add(ball(0.45, 28, 20), { c: deep, c2: fur, p: [0, 0.62, 0], s: [1, 1.2, 0.9], bone: B.body })
      .add(ball(0.34, 26, 20), { c: '#fff1dd', c2: '#ffffff', p: [0, 0.66, 0.2], s: [0.9, 1.15, 0.86], bone: B.body })
      .add(ball(0.49, 22, 16), { c: fur, c2: lite, p: [0, 1.36, 0], s: [1.1, 0.94, 0.92], bone: B.head });
    for (const s of [-1, 1]) {
      b.add(ball(0.25, 14, 10), { c: '#fff6ea', p: [s * 0.27, 1.19, 0.2], s: [1.05, 0.78, 0.9], r: [0, 0, s * 0.35], bone: B.head })
        .add(cone(0.23, 0.52, 10), { c: fur, c2: brown, p: [s * 0.35, 1.88, -0.02], r: [0, 0, -s * 0.22], s: [1, 1, 0.55], bone: B.head })
        .add(cone(0.13, 0.32, 8), { c: '#ffd9c0', p: [s * 0.345, 1.81, 0.09], r: [0.1, 0, -s * 0.22], s: [1, 1, 0.5], bone: B.head })
        .add(caps(0.115, 0.3, 10), { c: brown, c2: fur, p: [s * 0.42, 0.74, 0.03], r: [0, 0, s * 0.22], bone: s > 0 ? B.armL : B.armR })
        .add(ball(0.135, 10, 8), { c: home ? brown : wear.mitt, p: [s * 0.46, 0.55, 0.04], bone: s > 0 ? B.armL : B.armR })
        .add(ball(0.17, 12, 8), { c: brown, p: [s * 0.19, 0.11, 0.12], s: [1, 0.6, 1.4], bone: s > 0 ? B.legL : B.legR })
        .add(caps(0.14, 0.1, 10), { c: brown, c2: deep, p: [s * 0.18, 0.24, 0.02], bone: s > 0 ? B.legL : B.legR });
    }
    b.add(ball(0.17, 12, 10), { c: '#ffffff', p: [0, 1.22, 0.44], s: [1.05, 0.72, 1.15], bone: B.head })
      .add(ball(0.075, 10, 8), { c: '#2a1a26', p: [0, 1.29, 0.62], s: [1.25, 0.9, 0.8], bone: B.head });
    face(b, [0, 1.45, 0.41], 0.09, 0.19, { sclera: '#ffffff', mouth: [0, 1.17, 0.58], mouthR: 0.065, cheek: 0.07 });
    // the famous tail
    b.add(ball(0.2, 12, 10), { c: deep, p: [0, 0.42, -0.5], s: [0.9, 0.9, 1.2], bone: B.tail })
      .add(ball(0.28, 14, 10), { c: fur, p: [0, 0.62, -0.76], s: [0.95, 1.2, 1], bone: B.tail })
      .add(ball(0.27, 14, 10), { c: lite, p: [0, 0.95, -0.86], s: [0.95, 1.15, 0.95], bone: B.tail })
      .add(cone(0.24, 0.42, 12), { c: '#ffffff', p: [0, 1.32, -0.82], r: [0.15, 0, 0], bone: B.tail });
    scarf(b, 1.0, 0.32, 0.1, home ? '#fff4e2' : wear.c, home ? '#ffb347' : wear.stripe, 0.95);
  },
};

/** What the kid-sized animals below share: body, head, limbs, mittens and scarf. Each adds its own face, ears and tail. */
function critter(b: Builder, wear: Wear, o: { fur: string; lite: string; deep: string; belly: string; limb?: string; foot?: string }) {
  const limb = o.limb ?? o.deep;
  b.add(ball(0.46, 28, 20), { c: o.deep, c2: o.fur, p: [0, 0.62, 0], s: [1, 1.18, 0.9], bone: B.body })
    .add(ball(0.35, 26, 20), { c: o.belly, c2: '#ffffff', p: [0, 0.65, 0.2], s: [0.9, 1.12, 0.86], bone: B.body })
    .add(ball(0.5, 22, 16), { c: o.fur, c2: o.lite, p: [0, 1.36, 0], s: [1.1, 0.95, 0.92], bone: B.head });
  for (const s of [-1, 1]) {
    const arm = s > 0 ? B.armL : B.armR, leg = s > 0 ? B.legL : B.legR;
    b.add(caps(0.12, 0.3, 10), { c: limb, c2: o.limb ?? o.fur, p: [s * 0.42, 0.74, 0.03], r: [0, 0, s * 0.22], bone: arm })
      .add(ball(0.155, 12, 10), { c: wear.mitt, p: [s * 0.465, 0.53, 0.04], bone: arm })
      .add(tor(0.115, 0.045, PI * 2, 12, 6), { c: wear.cuff, p: [s * 0.445, 0.64, 0.035], r: [PI / 2, 0, s * 0.22], bone: arm })
      .add(caps(0.14, 0.1, 10), { c: limb, p: [s * 0.18, 0.24, 0.02], bone: leg })
      .add(ball(0.17, 12, 8), { c: o.foot ?? limb, p: [s * 0.19, 0.11, 0.12], s: [1, 0.6, 1.4], bone: leg });
  }
  scarf(b, 1.0, 0.33, 0.115, wear.c, wear.stripe, 0.95);
}

const CAT: Spec = {
  height: 1.8,
  pivots: FOX.pivots,
  build(b, wear) {
    const fur = '#858aa3', lite = '#a9aec4', deep = '#6a6f8a', dark = '#4b4f68';
    critter(b, wear, { fur, lite, deep, belly: '#eceef6', foot: '#ffffff' });
    for (const s of [-1, 1]) {
      b.add(cone(0.21, 0.4, 10), { c: fur, c2: deep, p: [s * 0.33, 1.84, -0.02], r: [0, 0, -s * 0.28], s: [1.1, 1, 0.55], bone: B.head })
        .add(cone(0.125, 0.25, 8), { c: '#ff9db5', p: [s * 0.325, 1.79, 0.08], r: [0.1, 0, -s * 0.28], s: [1.1, 1, 0.5], bone: B.head })
        .add(ball(0.13, 12, 10), { c: '#ffffff', p: [s * 0.095, 1.21, 0.44], s: [1, 0.8, 0.8], bone: B.head });
      for (const i of [0, 1]) {
        b.add(caps(0.012, 0.3, 5), { c: '#ffffff', p: [s * 0.42, 1.25 - i * 0.09, 0.42], r: [0, s * 0.35, PI / 2 + s * (0.16 - i * 0.28)], bone: B.head })
          .add(caps(0.035, 0.16, 6), { c: dark, p: [s * 0.52, 1.42 - i * 0.13, 0.08], r: [0, 0, PI / 2 + s * 0.15], bone: B.head });
      }
    }
    for (const x of [-0.13, 0, 0.13]) b.add(caps(0.035, x ? 0.12 : 0.2, 6), { c: dark, p: [x, 1.765 - Math.abs(x) * 0.25, 0.24], r: [-0.95, 0, 0], bone: B.head });
    b.add(ball(0.06, 10, 8), { c: '#ff7d9c', p: [0, 1.285, 0.545], s: [1.25, 0.85, 0.8], bone: B.head });
    face(b, [0, 1.45, 0.42], 0.095, 0.2, { sclera: '#e9ffd8', mouth: [0, 1.17, 0.54], mouthR: 0.06, cheek: 0.065 });
    b.add(tube([[0, 0.38, -0.34], [0, 0.42, -0.68], [0.06, 0.78, -0.86], [0.02, 1.1, -0.74]], 0.085, 14, 8), { c: fur, bone: B.tail })
      .add(ball(0.12, 10, 8), { c: dark, p: [0.02, 1.13, -0.72], s: [0.9, 1.3, 0.9], bone: B.tail });
  },
};

const DOG: Spec = {
  height: 1.8,
  pivots: FOX.pivots,
  build(b, wear) {
    const fur = '#f0dfc4', lite = '#fff4e0', deep = '#d9c19c', brown = '#87502f';
    critter(b, wear, { fur, lite, deep, belly: '#fff8ec', foot: brown });
    b.add(ball(0.2, 14, 10), { c: brown, p: [0.215, 1.5, 0.315], s: [1, 1.15, 0.6], r: [-0.15, 0.45, 0], bone: B.head }) // the patch round one eye
      .add(ball(0.3, 14, 10), { c: brown, p: [-0.12, 0.72, -0.24], s: [0.9, 0.8, 0.7], bone: B.body });
    for (const s of [-1, 1]) {
      b.add(ball(0.2, 14, 10), { c: '#6d3f26', c2: brown, p: [s * 0.55, 1.4, -0.02], s: [0.5, 1.6, 0.95], r: [0, 0, s * 0.2], bone: B.head });
    }
    b.add(ball(0.21, 14, 10), { c: '#fff8ec', c2: '#ffffff', p: [0, 1.22, 0.42], s: [1.15, 0.78, 1.05], bone: B.head })
      .add(ball(0.095, 12, 8), { c: '#2a1a26', p: [0, 1.32, 0.62], s: [1.3, 0.85, 0.8], bone: B.head });
    face(b, [0, 1.48, 0.42], 0.092, 0.2, { sclera: '#ffffff', mouth: [0, 1.18, 0.62], mouthR: 0.075, cheek: 0.065 });
    b.add(ball(0.06, 10, 8), { c: '#ff7f96', p: [0.03, 1.085, 0.6], s: [1, 1.3, 0.45], bone: B.head }) // tongue out
      .add(tube([[0, 0.45, -0.36], [0, 0.62, -0.6], [0, 0.9, -0.66]], 0.085, 10, 8), { c: fur, bone: B.tail })
      .add(ball(0.12, 10, 8), { c: brown, p: [0, 0.93, -0.66], s: [0.9, 1.35, 0.9], bone: B.tail });
  },
};

const BUNNY: Spec = {
  height: 2.3,
  pivots: FOX.pivots,
  build(b, wear) {
    const fur = '#d99ac6', lite = '#f0bfdd', deep = '#c280b0';
    critter(b, wear, { fur, lite, deep, belly: '#fff0f8', foot: '#fff0f8' });
    for (const s of [-1, 1]) {
      // one ear up, one ear bent
      const tip: V3 = s > 0 ? [0.27, 2.38, -0.06] : [-0.52, 2.12, 0.06];
      const mid: V3 = s > 0 ? [0.24, 2.05, -0.04] : [-0.27, 2.16, -0.02];
      b.add(tube([[s * 0.19, 1.7, 0], mid, tip], 0.125, 12, 9), { c: fur, c2: lite, bone: B.head })
        .add(ball(0.125, 10, 8), { c: lite, p: tip, bone: B.head })
        .add(ball(0.115, 12, 10), { c: '#ffffff', p: [s * 0.085, 1.22, 0.44], s: [1, 0.85, 0.8], bone: B.head });
    }
    b.add(caps(0.055, 0.42, 8), { c: '#ff8fb4', p: [0.235, 2.08, 0.065], r: [0, 0, -0.08], s: [1, 1, 0.5], bone: B.head })
      .add(ball(0.06, 10, 8), { c: '#ff5f8c', p: [0, 1.295, 0.53], s: [1.2, 0.85, 0.8], bone: B.head });
    face(b, [0, 1.46, 0.42], 0.095, 0.195, { sclera: '#ffffff', mouth: [0, 1.17, 0.52], mouthR: 0.06, cheek: 0.07, cheekColor: '#ff7fa8' });
    b.add(new THREE.BoxGeometry(0.095, 0.085, 0.04), { c: '#ffffff', p: [0, 1.085, 0.545], bone: B.head })
      .add(ball(0.19, 12, 10), { c: '#ffffff', p: [0, 0.45, -0.46], bone: B.tail });
  },
};

const PANDA: Spec = {
  height: 1.85,
  pivots: FOX.pivots,
  build(b, wear) {
    const dark = '#34323f';
    critter(b, wear, { fur: '#ececf4', lite: '#ffffff', deep: '#cfcfde', belly: '#ffffff', limb: dark, foot: '#26242f' });
    for (const s of [-1, 1]) {
      b.add(ball(0.18, 12, 10), { c: dark, p: [s * 0.4, 1.78, -0.03], s: [1, 1, 0.65], bone: B.head })
        .add(ball(0.17, 14, 10), { c: dark, p: [s * 0.225, 1.42, 0.335], s: [0.95, 1.25, 0.6], r: [0, s * 0.45, s * 0.5], bone: B.head });
    }
    b.add(ball(0.17, 12, 10), { c: '#ffffff', p: [0, 1.22, 0.4], s: [1.15, 0.75, 0.95], bone: B.head })
      .add(ball(0.075, 10, 8), { c: dark, p: [0, 1.29, 0.55], s: [1.3, 0.85, 0.8], bone: B.head });
    face(b, [0, 1.44, 0.43], 0.085, 0.195, { sclera: '#ffffff', mouth: [0, 1.18, 0.55], mouthR: 0.065, cheek: 0.075 });
    b.add(ball(0.13, 10, 8), { c: dark, p: [0, 0.42, -0.44], bone: B.tail });
  },
};

/** A toy robot made of blocks, with a wind-up key for a tail. */
const ROBOT: Spec = {
  height: 1.95,
  pivots: FOX.pivots,
  build(b, wear) {
    const mint = '#58c48f', lite = '#8fe3b6', deep = '#3a9c70', grey = '#8a8fa6', pale = '#f2fff7';
    const block = (w: number, h: number, d: number) => extrude(roundRect(w - 0.08, h - 0.08, 0.05), d - 0.08, 0.04, 3);
    b.add(block(0.8, 0.82, 0.62), { c: deep, c2: mint, p: [0, 0.62, 0], bone: B.body })
      .add(block(0.5, 0.42, 0.1), { c: pale, p: [0, 0.58, 0.31], bone: B.body })
      .add(block(1.04, 0.82, 0.8), { c: mint, c2: lite, p: [0, 1.4, 0], bone: B.head })
      .add(block(0.86, 0.6, 0.1), { c: pale, p: [0, 1.4, 0.4], bone: B.head })
      .add(cyl(0.035, 0.035, 0.24, 8), { c: grey, p: [0, 1.9, 0], bone: B.head })
      .add(ball(0.11, 12, 10), { c: wear.c, p: [0, 2.06, 0], bone: B.head });
    // three buttons in front, air slits at the back of the head
    ['#ff5d73', '#ffd23f', '#6b7bff'].forEach((c, i) => b.add(new THREE.BoxGeometry(0.1, 0.1, 0.06), { c, p: [(i - 1) * 0.15, 0.5, 0.37], bone: B.body }));
    for (let i = 0; i < 3; i++) b.add(new THREE.BoxGeometry(0.56, 0.07, 0.05), { c: pale, p: [0, 1.56 - i * 0.16, -0.4], bone: B.head });
    for (const s of [-1, 1]) {
      const arm = s > 0 ? B.armL : B.armR, leg = s > 0 ? B.legL : B.legR;
      b.add(cyl(0.13, 0.13, 0.12, 12), { c: grey, p: [s * 0.57, 1.4, 0], r: [0, 0, PI / 2], bone: B.head })
        .add(block(0.2, 0.44, 0.22), { c: grey, p: [s * 0.51, 0.76, 0.02], bone: arm })
        .add(block(0.29, 0.27, 0.31), { c: wear.mitt, p: [s * 0.52, 0.48, 0.02], bone: arm })
        .add(block(0.25, 0.09, 0.27), { c: wear.cuff, p: [s * 0.515, 0.62, 0.02], bone: arm })
        .add(block(0.24, 0.24, 0.24), { c: grey, p: [s * 0.2, 0.22, 0], bone: leg })
        .add(block(0.3, 0.16, 0.44), { c: deep, p: [s * 0.2, 0.08, 0.08], bone: leg });
    }
    face(b, [0, 1.47, 0.47], 0.1, 0.2, { mouth: [0, 1.26, 0.48], mouthR: 0.075, cheek: 0.07 });
    b.add(cyl(0.04, 0.04, 0.24, 8), { c: '#ffc93a', p: [0, 0.55, -0.4], r: [PI / 2, 0, 0], bone: B.tail });
    for (const s of [-1, 1]) b.add(tor(0.09, 0.04, PI * 2, 14, 6), { c: '#ffc93a', p: [s * 0.1, 0.55, -0.54], bone: B.tail });
    scarf(b, 1.01, 0.36, 0.115, wear.c, wear.stripe, 1);
  },
};

/** The first three are the defaults of seats 0, 1, 2 (see @shared/runtime/picks.ts). */
const SPECS: readonly Spec[] = [BEAR, PENGUIN, FOX, CAT, DOG, BUNNY, PANDA, ROBOT];
/** How many friends there are to choose from. */
export const CAST = SPECS.length;

export type Mode = 'push' | 'sled' | 'stand' | 'sleep' | 'wave' | 'cheer' | 'dance' | 'reach';

/** eased channels */
const CH = 24;
const enum C { bx, bz, by, tw, hy, hx, hz, lx, lz, rx, rz, gl, gr, tail, scarfX, open, sleep, crouch, scarfZ }

export class Character {
  readonly mesh: THREE.SkinnedMesh;
  /** Multiply mesh.scale by this: any friend fits the grown-up's seat and the kids'. */
  readonly size: number;
  /** Height at that size. */
  readonly height: number;
  private bones: THREE.Bone[] = [];
  private rest: THREE.Vector3[] = [];
  private now = new Float32Array(CH);
  private aim = new Float32Array(CH);
  private t: number;
  private blink = 1;
  private hop = 0;
  private hopV = 0;
  mode: Mode = 'stand';
  /** 0..1 how fast the ground moves, for run cycles and the scarf */
  speed = 0;
  /** -1..1 lean into a turn (+ = towards the character's own left) */
  lean = 0;
  /** seconds left of throwing the arms up */
  joy = 0;
  wobble = 0;
  /** extra look: yaw, radians */
  look = 0;
  beat = 0;

  constructor(parent: THREE.Object3D, readonly seat: Seat, readonly pick: number, mat: THREE.Material) {
    const spec = SPECS[pick];
    this.size = seat === 0 ? (spec.big ? 1 : 1.36) : spec.big ? 0.72 : 1;
    this.height = spec.height * this.size;
    this.t = seat * 1.7;
    const b = new Builder();
    spec.build(b, WEAR[seat], seat);
    const inverses: THREE.Matrix4[] = [];
    spec.pivots.forEach((p, i) => {
      const bone = new THREE.Bone();
      const parentPivot = PARENT[i] < 0 ? [0, 0, 0] : spec.pivots[PARENT[i]];
      const r = new THREE.Vector3(p[0] - parentPivot[0], p[1] - parentPivot[1], p[2] - parentPivot[2]);
      bone.position.copy(r);
      this.rest.push(r);
      this.bones.push(bone);
      if (PARENT[i] >= 0) this.bones[PARENT[i]].add(bone);
      inverses.push(new THREE.Matrix4().makeTranslation(-p[0], -p[1], -p[2]));
    });
    this.mesh = new THREE.SkinnedMesh(b.build(true), mat);
    this.mesh.add(this.bones[0]);
    this.mesh.bind(new THREE.Skeleton(this.bones, inverses), new THREE.Matrix4());
    this.mesh.frustumCulled = false;
    this.mesh.castShadow = true;
    this.mesh.receiveShadow = true;
    this.mesh.rotation.order = 'YXZ';
    parent.add(this.mesh);
  }

  /** Goes on from where the seat's previous friend was. */
  follow(o: Character) {
    this.now.set(o.now);
    this.mode = o.mode; this.speed = o.speed; this.lean = o.lean; this.joy = o.joy; this.look = o.look; this.beat = o.beat;
  }

  /** a little jump on the spot */
  jump(v = 4.2) { if (this.hop <= 0.02) this.hopV = v; }

  update(dt: number) {
    this.t += dt;
    const t = this.t, a = this.aim, n = this.now;
    this.joy = Math.max(0, this.joy - dt);
    this.wobble = Math.max(0, this.wobble - dt * 1.6);
    a.fill(0);
    const wave = Math.sin(t * 11);
    const breathe = Math.sin(t * 2.2);
    a[C.by] = breathe * 0.012;
    a[C.lz] = 0.12; a[C.rz] = -0.12;
    a[C.scarfX] = 0.12 + this.speed * (1.15 + 0.16 * Math.sin(t * 13)) + 0.05 * breathe;
    a[C.scarfZ] = this.speed * 0.22 * Math.sin(t * 9);
    a[C.tail] = Math.sin(t * 3) * 0.25;
    a[C.hy] = this.look;
    let k = 9;
    switch (this.mode) {
      case 'push': {
        const f = t * (6 + this.speed * 9);
        const s = Math.sin(f);
        a[C.bx] = 0.42; a[C.hx] = -0.3;
        a[C.lx] = -1.75 + s * 0.1; a[C.rx] = -1.75 - s * 0.1; a[C.lz] = -0.12; a[C.rz] = 0.12;
        a[C.gl] = s * 0.95 * (0.3 + this.speed); a[C.gr] = -s * 0.95 * (0.3 + this.speed);
        a[C.by] = Math.abs(Math.cos(f)) * 0.09 * this.speed;
        a[C.tw] = s * 0.09; a[C.bz] = s * 0.05;
        k = 16;
        break;
      }
      case 'sled':
        a[C.bx] = 0.1; a[C.gl] = -1.15; a[C.gr] = -1.15; a[C.crouch] = 0.12;
        a[C.lx] = -0.9; a[C.rx] = -0.9; a[C.lz] = 0.25; a[C.rz] = -0.25;
        a[C.bz] = -this.lean * 0.42; a[C.hz] = this.lean * 0.2;
        a[C.hy] += -this.lean * 0.25;
        break;
      case 'sleep':
        a[C.sleep] = 1; a[C.crouch] = 0.2; a[C.bx] = 0.16; a[C.hx] = 0.3; a[C.hz] = 0.24 + breathe * 0.03; a[C.hy] = 0;
        a[C.by] = breathe * 0.02; a[C.gl] = -1.2; a[C.gr] = -1.2; a[C.lx] = -0.4; a[C.rx] = -0.4; a[C.tail] = 0;
        k = 5;
        break;
      case 'wave':
        a[C.rz] = -2.55 + wave * 0.38; a[C.bz] = 0.06; a[C.hz] = -0.12; a[C.open] = 1; a[C.lz] = 0.35;
        a[C.by] = Math.abs(Math.sin(t * 5.5)) * 0.05;
        break;
      case 'reach': {
        a[C.lz] = 0.5 + 0.1 * breathe; a[C.rz] = -0.5 - 0.1 * breathe; a[C.lx] = -0.7; a[C.rx] = -0.7; a[C.hx] = -0.1;
        break;
      }
      case 'dance': {
        const p = this.beat * PI + (this.seat === 2 ? PI : 0);
        const s = Math.sin(p);
        a[C.bz] = s * 0.2; a[C.hz] = -s * 0.2; a[C.tw] = Math.sin(p * 0.5) * 0.35;
        a[C.lz] = 1.7 + s * 0.85; a[C.rz] = -1.7 + s * 0.85;
        a[C.by] = Math.abs(s) * 0.16; a[C.gl] = Math.max(0, s) * -0.6; a[C.gr] = Math.max(0, -s) * -0.6;
        a[C.open] = 1; a[C.tail] = s * 0.6;
        k = 18;
        break;
      }
      case 'cheer': break;
      default:
        a[C.hz] = Math.sin(t * 0.9) * 0.05;
    }
    if (this.joy > 0 || this.mode === 'cheer') {
      a[C.lz] = 2.65 + wave * 0.18; a[C.rz] = -2.65 + wave * 0.18; a[C.lx] = 0; a[C.rx] = 0; a[C.open] = 1; a[C.hx] = -0.22;
      k = 18;
    }
    if (this.wobble > 0) {
      const w = this.wobble;
      a[C.bz] += Math.sin(t * 24) * 0.4 * w; a[C.hz] += Math.sin(t * 24 + 1.4) * 0.5 * w;
      a[C.lz] += 1.1 * w; a[C.rz] -= 1.1 * w;
      k = 22;
    }
    const e = 1 - Math.exp(-k * dt);
    for (let i = 0; i < CH; i++) n[i] += (a[i] - n[i]) * e;

    // small jump
    if (this.hopV !== 0 || this.hop > 0) {
      this.hop += this.hopV * dt; this.hopV -= 22 * dt;
      if (this.hop <= 0) { this.hop = 0; this.hopV = 0; }
    }

    const b = this.bones, r = this.rest;
    const sq = 1 + (this.hop > 0 ? 0.08 : 0);
    b[B.root].position.y = this.hop;
    b[B.root].scale.set(1 / Math.sqrt(sq), sq, 1 / Math.sqrt(sq));
    b[B.body].position.y = r[B.body].y + n[C.by] - n[C.crouch];
    b[B.body].rotation.set(n[C.bx], n[C.tw], n[C.bz]);
    b[B.head].rotation.set(n[C.hx], n[C.hy], n[C.hz]);
    b[B.armL].rotation.set(n[C.lx], 0, n[C.lz]);
    b[B.armR].rotation.set(n[C.rx], 0, n[C.rz]);
    b[B.legL].rotation.x = n[C.gl];
    b[B.legR].rotation.x = n[C.gr];
    b[B.legL].position.y = r[B.legL].y - n[C.crouch] * 0.5;
    b[B.legR].position.y = r[B.legR].y - n[C.crouch] * 0.5;
    b[B.tail].rotation.set(0, n[C.tail] * 0.6, n[C.tail]);
    b[B.scarf].rotation.set(n[C.scarfX], 0, n[C.scarfZ]);

    const cycle = (t + this.seat * 1.3) % 3.4;
    this.blink = cycle < 0.13 ? 0 : 1;
    const awake = n[C.sleep] > 0.5 ? 0 : this.blink;
    const show = (bone: THREE.Bone, on: number) => bone.scale.setScalar(on > 0.01 ? on : 0.0001);
    show(b[B.eyes], awake);
    show(b[B.lids], awake ? 0 : 1);
    show(b[B.open], n[C.open] > 0.06 ? n[C.open] : 0);
    show(b[B.smile], n[C.open] > 0.4 ? 0 : 1);
  }
}

/** A chunky sled facing +z like its rider. */
export function sledGeometry(kid: 0 | 1): THREE.BufferGeometry {
  const c = kid === 0 ? '#1f6df0' : '#ff7d0a', lite = kid === 0 ? '#7ab8ff' : '#ffc66b';
  const b = new Builder();
  for (const s of [-1, 1]) {
    b.add(new THREE.BoxGeometry(0.1, 0.09, 1.7), { c: '#ffd65a', p: [s * 0.42, 0.06, -0.05] })
      .add(tor(0.24, 0.055, PI * 0.75, 10, 6), { c: '#ffd65a', p: [s * 0.42, 0.3, 0.8], r: [0, PI / 2, 0], s: 1 });
    for (const z of [-0.6, 0, 0.55]) b.add(new THREE.BoxGeometry(0.09, 0.24, 0.1), { c: '#c98b2a', p: [s * 0.4, 0.2, z] });
  }
  for (let i = -2; i <= 2; i++) b.add(caps(0.11, 1.35, 8), { c: i % 2 ? lite : c, p: [i * 0.21, 0.36, -0.02], r: [PI / 2, 0, 0], s: [1, 1, 0.6] });
  b.add(caps(0.1, 0.95, 8), { c, p: [0, 0.42, 0.72], r: [0, 0, PI / 2] })
    .add(caps(0.1, 0.95, 8), { c, p: [0, 0.42, -0.74], r: [0, 0, PI / 2] });
  return b.build();
}
