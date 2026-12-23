/** The six fossils and their pieces, all our own creatures, all friends: big eyes, a smile and a party cap. */
import { FOSSILS, type BoneKind } from '../contract.ts';
import type { Boxes, Pens } from './gfx.ts';
import type { Place } from './props.ts';

const BONE = '#fff3da', SHADE = '#e6d2ab', INK = '#3a2a55', DARK = '#a4631f';
const CAP = ['#ff7f6b', '#5fd08a', '#ffd84a', '#5fb0ff', '#ff8fd0', '#b08bff'];

/** One piece as it lies in the rock, about 1.2 wide, looking at +z. */
export function bone(p: Pens, place: Place, kind: BoneKind, t = 0): void {
  const b = place(p.solid);
  switch (kind) {
    case 'skull':
      b.box(-0.12, 0.1, 0, 0.8, 0.66, 0.24, BONE).box(0.36, -0.04, 0, 0.44, 0.36, 0.22, BONE).box(0.14, -0.32, 0, 0.72, 0.12, 0.2, SHADE);
      b.box(-0.06, 0.14, 0.13, 0.32, 0.32, 0.04, INK).box(0, 0.2, 0.16, 0.12, 0.12, 0.03, '#ffffff').box(0.48, 0.04, 0.12, 0.08, 0.08, 0.03, INK);
      return;
    case 'ribs':
      b.box(0, 0.36, 0, 1.24, 0.16, 0.2, BONE);
      for (let i = 0; i < 4; i++) { const x = -0.45 + i * 0.3, h = 0.62 - Math.abs(i - 1.5) * 0.12; b.box(x, 0.3 - h / 2, 0.04, 0.13, h, 0.18, i % 2 ? BONE : SHADE).box(x + 0.08, 0.3 - h, 0.04, 0.2, 0.12, 0.18, i % 2 ? BONE : SHADE); }
      return;
    case 'tail':
      for (let i = 0; i < 7; i++) { const s = 0.36 - i * 0.038; b.box(-0.52 + i * 0.19, -0.22 + i * i * 0.017, 0, 0.16, s, s * 0.7, i % 2 ? SHADE : BONE, 0, 0, i * 0.09); }
      return;
    case 'foot': // a print in a slab
      b.box(0, 0, -0.03, 1.2, 1.2, 0.14, BONE).box(0, -0.2, 0.05, 0.46, 0.42, 0.04, '#9a6b48');
      for (const [x, y] of [[-0.33, 0.12], [0, 0.3], [0.33, 0.12]]) b.box(x, y, 0.05, 0.2, 0.3, 0.04, '#9a6b48', 0, 0, -x * 1.1);
      return;
    case 'shell': return spiral(b, 0, 0, 0, 1, (i) => (i % 2 ? '#ffb27a' : BONE));
    case 'wing':
      b.box(-0.5, 0.3, 0, 0.2, 0.2, 0.2, BONE);
      for (let i = 0; i < 3; i++) { const a = -0.1 - i * 0.42, l = 1.15 - i * 0.16; b.box(-0.45 + Math.cos(a) * l / 2, 0.3 + Math.sin(a) * l / 2, 0.04, l, 0.12, 0.13, BONE, 0, 0, a); }
      for (let i = 0; i < 2; i++) { const a = -0.31 - i * 0.42, l = 0.8 - i * 0.1; b.box(-0.45 + Math.cos(a) * l / 2, 0.3 + Math.sin(a) * l / 2, -0.03, l, 0.3, 0.05, '#ffc9a0', 0, 0, a); }
      return;
    case 'sail':
      b.box(0, -0.4, 0, 1.2, 0.16, 0.2, BONE);
      for (let i = 0; i < 5; i++) { const h = 0.95 - Math.abs(i - 2) * 0.2; b.box(-0.48 + i * 0.24, -0.36 + h / 2, 0, 0.2, h, 0.08, i % 2 ? '#ff8f6b' : '#ffb12e').box(-0.48 + i * 0.24, -0.36 + h / 2, 0.04, 0.07, h + 0.08, 0.1, BONE); }
      return;
    case 'horns':
      b.box(0, -0.12, 0, 1.1, 0.44, 0.14, SHADE).box(0, -0.12, 0.05, 0.86, 0.26, 0.1, '#ff9fc4');
      for (const s of [-1, 1]) for (let i = 0; i < 4; i++) b.box(s * (0.28 + i * 0.07), 0.14 + i * 0.17, 0.08, 0.24 - i * 0.05, 0.2, 0.2 - i * 0.04, BONE, 0, 0, -s * 0.3);
      return;
    case 'egg': {
      const wob = Math.sin(t * 7) * Math.max(0, Math.sin(t * 1.3)) * 0.12;
      for (const [y, w, h] of [[-0.12, 0.92, 0.62], [-0.12, 0.72, 0.86], [0.22, 0.66, 0.5], [0.36, 0.42, 0.46]]) b.box(-y * wob, y, 0, w, h, w * 0.4, BONE, 0, 0, wob);
      for (const [x, y, s, c] of [[-0.24, -0.1, 0.2, '#7fd6c0'], [0.2, -0.28, 0.24, '#ff9fc4'], [0.1, 0.22, 0.18, '#7fd6c0'], [-0.12, -0.4, 0.14, '#ffc04a']] as const) b.box(x, y, 0.19, s, s, 0.04, c, 0, 0, 0.6);
      return;
    }
    case 'neck':
      for (let i = 0; i < 6; i++) b.box(-0.42 + i * 0.13 + Math.sin(i * 1.1) * 0.07, -0.5 + i * 0.2, 0, 0.34 - i * 0.018, 0.17, 0.22, i % 2 ? SHADE : BONE, 0, 0, -0.45);
  }
}
/** A shell curled up like a snail's, about `size` wide. */
function spiral(b: Boxes, x: number, y: number, z: number, size: number, paint: (i: number) => string): void {
  for (let i = 0; i < 17; i++) {
    const a = i * 0.62, r = (0.05 + i * 0.0245) * size, s = (0.13 + i * 0.0175) * size;
    b.box(x + Math.cos(a) * r, y + Math.sin(a) * r, z + (17 - i) * 0.004, s, s * 0.8, 0.26 * size, paint(i), 0, 0, a);
  }
}

export interface Life {
  walk?: number; party?: boolean;
  /** The picture on the gate: pieces that are not found yet are only a dark shape. */
  found?: readonly boolean[];
}
/** A whole creature. Faces +x, about 1.7 tall at scale 1, feet at 0. */
export function creature(p: Pens, place: Place, index: number, t: number, { walk = 0, party = false, found }: Life = {}): void {
  const b = place(p.solid), { creature: kind, pieces } = FOSSILS[index];
  const has = (piece: number): boolean => !found || found[piece];
  /** Draws with the colour of a piece, or as a dark shape. */
  const pen = (piece: BoneKind, nth = 0) => {
    const ok = has(pieces.indexOf(piece) + nth);
    const draw = (x: number, y: number, z: number, sx: number, sy: number, sz: number, c: string, rx = 0, ry = 0, rz = 0) => { b.box(x, y, z, sx, sy, sz, ok ? c : DARK, rx, ry, rz); return draw; };
    return draw;
  };
  const sway = Math.sin(t * (party ? 7 : 2.4)), bob = Math.abs(Math.cos(t * 9)) * 0.06 * walk, step = Math.sin(t * 9) * walk;
  const skull = (x: number, y: number, k = 1, beak = false): void => {
    const d = pen('skull'), seen = has(pieces.indexOf('skull'));
    d(x, y, 0, 0.58 * k, 0.44 * k, 0.5 * k, BONE)(x + 0.34 * k, y - 0.06 * k, 0, (beak ? 0.5 : 0.3) * k, (beak ? 0.16 : 0.26) * k, (beak ? 0.24 : 0.4) * k, beak ? '#ffc98a' : BONE);
    d(x + 0.2 * k, y - (0.27 + (party ? Math.abs(sway) * 0.08 : 0.02)) * k, 0, (beak ? 0.7 : 0.5) * k, 0.09 * k, (beak ? 0.2 : 0.38) * k, SHADE)(x - 0.1 * k, y + 0.27 * k, 0, 0.3 * k, 0.1 * k, 0.34 * k, CAP[index]);
    if (!seen) return;
    for (const z of [-1, 1]) {
      b.box(x + 0.06 * k, y + 0.05 * k, z * 0.25 * k, 0.24 * k, 0.24 * k, 0.04, INK);
      if (!beak) b.box(x + 0.34 * k, y + 0.09 * k, z * 0.06, 0.06, 0.06, 0.04, INK);
      place(p.bright).box(x + 0.1 * k, y + 0.08 * k, z * 0.28 * k, 0.11 * k, 0.11 * k, 0.03, '#a8fff0');
    }
    place(p.solid);
  };
  const tail = (x: number, y: number, n = 5): void => { const d = pen('tail'); for (let i = 0; i < n; i++) d(x - i * 0.17, y + i * 0.05, Math.sin(t * 6 + i * 0.7) * 0.05 * (i + 1), 0.15, 0.14 - i * 0.015, 0.14 - i * 0.015, i % 2 ? BONE : SHADE); };

  switch (kind) {
    case 'curl': { // a snail of stone that hops along
      const hop = Math.abs(Math.sin(t * 6)) * 0.18 * (walk || (party ? 1 : 0));
      const foot = pen('foot'), shell = pen('shell');
      for (let i = 0; i < 6; i++) foot(-0.42 + i * 0.22, 0.1 + hop + Math.sin(t * 6 + i) * 0.03, 0, 0.2, 0.2, 0.46, i % 2 ? '#ffc9a0' : '#ffdcb8');
      spiral({ box: shell } as unknown as Boxes, -0.18, 0.8 + hop, 0, 1.25, (i) => (i % 2 ? '#ffb27a' : BONE));
      tail(-0.62, 0.14 + hop, 4);
      skull(0.78, 0.66 + hop + sway * 0.03, 0.95);
      return;
    }
    case 'flapper': { // never lands
      const y = 1 + Math.sin(t * 4) * 0.1, up = Math.sin(t * 8) * (found ? 0 : 0.55) + 0.25, ribs = pen('ribs');
      for (let i = 0; i < 4; i++) ribs(-0.3 + i * 0.2, y, 0, 0.16, 0.2, 0.24, i % 2 ? SHADE : BONE)(-0.3 + i * 0.2, y - 0.16, 0, 0.08, 0.22, 0.3, BONE);
      for (const z of [-0.1, 0.1]) ribs(-0.45, y - 0.28, z, 0.1, 0.34, 0.08, SHADE, 0, 0, -0.5);
      // On the gate the wings are spread flat, so that each is seen as one piece.
      for (const [n, s] of [[0, -1], [1, 1]] as const) {
        const w = pen('wing', n);
        for (let i = 0; i < 4; i++) {
          const out = 0.3 + i * 0.3, lift = Math.sin(up) * out, side = Math.cos(up) * out;
          if (found) w(s * (0.15 + out) - 0.05, y + 0.25 + 0.1 * i, -0.1, 0.32, 0.1, 0.1, BONE)(s * (0.15 + out) - 0.05, y + 0.02 + 0.1 * i, -0.12, 0.28, 0.46 - i * 0.07, 0.06, i % 2 ? '#ffc9a0' : '#ffb27a');
          else w(0.15, y + 0.1 + lift, s * side, 0.12, 0.1, 0.32, BONE, -s * up)(-0.12 + i * 0.03, y + 0.08 + lift, s * side, 0.5 - i * 0.09, 0.05, 0.3, i % 2 ? '#ffc9a0' : '#ffb27a', -s * up);
        }
      }
      skull(0.62, y + 0.3, 0.86, true);
      pen('skull')(0.28, y + 0.5, 0, 0.4, 0.12, 0.12, CAP[index], 0, 0, -0.5);
      return;
    }
    default: {
      const long = kind === 'longneck' ? 4 : kind === 'runner' ? 4 : 5, hip = { runner: 0.62, sail: 0.5, nester: 0.46, longneck: 0.66 }[kind];
      const ribs = pen('ribs');
      for (let i = 0; i < long; i++) {
        const x = (i - (long - 1) / 2) * 0.24;
        ribs(x, hip + 0.3 + bob, 0, 0.2, 0.16, 0.18, i % 2 ? SHADE : BONE);
        for (const z of [-1, 1]) ribs(x, hip + 0.14 + bob, z * 0.2, 0.09, 0.3, 0.09, BONE, z * 0.35);
        if (kind === 'sail') pen('sail')(x, hip + 0.55 + bob + (i === 2 ? 0.12 : 0), 0, 0.17, 0.4 + (2 - Math.abs(i - 2)) * 0.18, 0.08, ['#ffb12e', '#ff7f6b'][i % 2]);
      }
      const back = -(long - 1) * 0.12 - 0.18, legs = pieces.includes('foot') ? pen('foot') : ribs;
      if (pieces.includes('tail')) tail(back, hip + 0.3 + bob);
      else for (let i = 0; i < 3; i++) ribs(back - i * 0.13, hip + 0.26 + bob - i * 0.03, 0, 0.13, 0.13 - i * 0.025, 0.13, i % 2 ? BONE : SHADE);
      for (const [x, z, a] of [[back + 0.1, 0.16, step], [back + 0.1, -0.16, -step], [-back - 0.1, 0.16, -step], [-back - 0.1, -0.16, step]] as const) {
        legs(x + a * 0.12, hip / 2 + 0.05, z, 0.12, hip, 0.12, BONE, 0, 0, a * 0.5)(x + a * 0.24 + 0.06, 0.06 + Math.max(0, a) * 0.1, z, 0.26, 0.12, 0.2, SHADE);
      }
      let hx = -back - 0.16, hy = hip + 0.28 + bob;
      const neck = { runner: 2, sail: 1, nester: 0, longneck: 5 }[kind], spine = kind === 'longneck' ? pen('neck') : ribs;
      for (let i = 0; i < neck; i++) { hx += 0.1; hy += 0.14; spine(hx, hy, 0, 0.19, 0.19, 0.19, i % 2 ? SHADE : BONE); }
      hx += 0.16; hy += 0.2 + sway * 0.03;
      skull(hx, hy, 1, kind === 'nester');
      if (kind !== 'nester') return;
      const horns = pen('horns'), egg = pen('egg');
      horns(hx - 0.3, hy + 0.12, 0, 0.12, 0.8, 0.86, SHADE, 0, 0, 0.25)(hx - 0.25, hy + 0.14, 0, 0.08, 0.6, 0.66, '#ff9fc4', 0, 0, 0.25)(hx + 0.45, hy + 0.12, 0, 0.12, 0.22, 0.12, BONE, 0, 0, -0.3);
      for (const z of [-0.17, 0.17]) horns(hx + 0.2, hy + 0.34, z, 0.14, 0.26, 0.14, BONE, 0, 0, -0.5)(hx + 0.31, hy + 0.52, z, 0.09, 0.2, 0.09, SHADE, 0, 0, -0.4);
      // the nest on its back, and who is in it
      const y = hip + 0.44 + bob, peek = found ? 0 : 0.12 + 0.08 * Math.sin(t * 5);
      egg(-0.12, y, 0, 0.72, 0.14, 0.56, '#d9a83f')(-0.12, y + 0.22, 0, 0.42, 0.36, 0.4, BONE)(-0.16, y + 0.24, 0.2, 0.12, 0.12, 0.03, '#7fd6c0')(0, y + 0.16, 0.2, 0.1, 0.1, 0.03, '#ff9fc4');
      if (found) { egg(-0.12, y + 0.46, 0, 0.28, 0.2, 0.28, BONE); return; }
      b.box(-0.1, y + 0.44 + peek, 0, 0.28, 0.24, 0.26, BONE).box(0.08, y + 0.4 + peek, 0, 0.14, 0.12, 0.18, BONE).box(-0.14, y + 0.62 + peek, 0, 0.22, 0.12, 0.24, '#fffaf0');
      for (const z of [-1, 1]) b.box(-0.04, y + 0.48 + peek, z * 0.135, 0.1, 0.12, 0.02, INK);
    }
  }
}
