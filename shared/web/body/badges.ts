/**
 * Whose is it? Every lane has an animal on a disc in the lane's colour: on the avatar's chest, on their island, in the camera's
 * picture. Drawn here by code, with one thick outline round the whole animal, so that it is clear from the sofa.
 */
import * as THREE from 'three';
import { LANE_COLORS } from './picture.ts';

export type Animal = 'giraffe' | 'otter' | 'cat' | 'elephant' | 'horse';
/** By lane, as LANE_COLORS. The horse waits for a fifth player. */
export const LANE_ANIMALS: Animal[] = ['giraffe', 'otter', 'cat', 'elephant', 'horse'];
const INK = '#2b2233';

type Pen = CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D;
/** A part of an animal: its shape and its colour. `line`: only a stroke that thick. `flat`: a marking, without the outline. */
interface Part { d: string; color: string; line?: number; flat?: boolean }
const oval = (x: number, y: number, rx: number, ry = rx, tilt = 0) => `M${x - rx * Math.cos(tilt)} ${y - rx * Math.sin(tilt)}a${rx} ${ry} ${(tilt * 180) / Math.PI} 1 0 ${2 * rx * Math.cos(tilt)} ${2 * rx * Math.sin(tilt)}a${rx} ${ry} ${(tilt * 180) / Math.PI} 1 0 ${-2 * rx * Math.cos(tilt)} ${-2 * rx * Math.sin(tilt)}Z`;
const both = (part: (s: 1 | -1) => string) => part(-1) + part(1);
const eyes = (x: number, y: number, r: number): Part[] => [{ d: both((s) => oval(s * x, y, r, r * 1.2)), color: INK, flat: true }, { d: both((s) => oval(s * x + r * 0.3, y - r * 0.45, r * 0.36)), color: '#fff', flat: true }];

/** In a square from -100 to 100, y down. Later parts lie over earlier ones. */
const ANIMALS: Record<Animal, Part[]> = {
  cat: [
    { d: both((s) => `M${s * 62} -2L${s * 60} -66Q${s * 57} -76 ${s * 47} -69L${s * 8} -40Z`), color: '#fff4e2' },
    { d: both((s) => `M${s * 50} -26L${s * 50} -53L${s * 27} -38Z`), color: '#ff9fb0', flat: true },
    { d: 'M0 -48C44 -48 66 -20 66 10C66 44 38 60 0 60C-38 60 -66 44 -66 10C-66 -20 -44 -48 0 -48Z', color: '#fff4e2' },
    { d: 'M-7 -47L0 -20L7 -47ZM-27 -43L-15 -23L-13 -46ZM27 -43L15 -23L13 -46Z', color: '#f0a35a', flat: true },
    ...eyes(27, 4, 10),
    { d: 'M-9 20Q0 16 9 20Q6 30 0 31Q-6 30 -9 20Z', color: '#ff7d92', flat: true },
    { d: 'M0 30Q-3 44 -17 41M0 30Q3 44 17 41', color: INK, line: 5.5 },
    { d: both((s) => `M${s * 42} 24L${s * 80} 16M${s * 42} 34L${s * 78} 40`), color: INK, line: 5 },
  ],
  otter: [
    { d: 'M-58 76C-60 34 -40 14 0 14C40 14 60 34 58 76Z', color: '#6f4630' },
    { d: both((s) => oval(s * 47, -36, 11)), color: '#a87850' },
    { d: 'M0 -72C38 -72 58 -50 58 -20C58 10 36 26 0 26C-36 26 -58 10 -58 -20C-58 -50 -38 -72 0 -72Z', color: '#e9cda6' },
    { d: 'M0 -72C32 -72 50 -57 56 -36C38 -50 16 -46 0 -32C-16 -46 -38 -50 -56 -36C-50 -57 -32 -72 0 -72Z', color: '#a87850', flat: true },
    ...eyes(27, -22, 8.5),
    { d: both((s) => oval(s * 13, 3, 17, 12)), color: '#fff6e6', flat: true },
    { d: 'M-16 -13Q0 -22 16 -13Q14 1 0 3Q-14 1 -16 -13Z', color: INK, flat: true },
    { d: 'M0 2L0 9M-14 11Q-7 18 0 10Q7 18 14 11', color: INK, line: 5 },
    { d: both((s) => `M${s * 28} -1L${s * 70} -9M${s * 29} 7L${s * 71} 11`), color: INK, line: 4.5 },
    { d: 'M-27 50C-27 30 -14 24 0 24C14 24 27 30 27 50Q14 64 0 64Q-14 64 -27 50Z', color: '#ff8a7a' },
    { d: 'M0 30L0 58M-12 32L-7 57M12 32L7 57', color: '#d95f55', line: 4 },
    { d: both((s) => oval(s * 29, 50, 14, 11, s * 0.5)), color: '#8a5a3c' },
  ],
  giraffe: [
    { d: both((s) => `M${s * 14} -46L${s * 20} -76`), color: '#e9a63c', line: 10 },
    { d: both((s) => oval(s * 21, -78, 10)), color: '#8a4f2a' },
    { d: both((s) => `M${s * 34} -34Q${s * 62} -58 ${s * 80} -40Q${s * 70} -14 ${s * 36} -16Z`), color: '#ffd277' },
    { d: 'M0 -54C30 -54 44 -38 42 -12C40 8 34 14 34 34C34 62 20 72 0 72C-20 72 -34 62 -34 34C-34 14 -40 8 -42 -12C-44 -38 -30 -54 0 -54Z', color: '#ffd277' },
    { d: `${oval(0, -38, 11, 9)}${both((s) => oval(s * 30, -4, 8, 11))}${oval(0, -8, 8, 10)}`, color: '#c97b36', flat: true },
    { d: 'M0 22C28 22 38 34 36 48C34 66 18 73 0 73C-18 73 -34 66 -36 48C-38 34 -28 22 0 22Z', color: '#fff0d2' },
    ...eyes(24, -20, 9.5),
    { d: both((s) => oval(s * 13, 38, 4.5, 6)), color: INK, flat: true },
    { d: 'M-16 55Q0 65 16 55', color: INK, line: 5.5 },
  ],
  elephant: [
    { d: both((s) => `M${s * 28} -40C${s * 50} -70 ${s * 92} -56 ${s * 90} -14C${s * 88} 22 ${s * 62} 40 ${s * 34} 24Z`), color: '#9fb2cc' },
    { d: both((s) => `M${s * 42} -34C${s * 58} -50 ${s * 78} -40 ${s * 77} -13C${s * 76} 9 ${s * 58} 22 ${s * 42} 12Z`), color: '#ffb7c4', flat: true },
    { d: both((s) => `M${s * 20} 26Q${s * 24} 48 ${s * 40} 50Q${s * 44} 34 ${s * 38} 20Z`), color: '#ffffff' },
    { d: 'M0 -58C34 -58 48 -34 46 -8C44 14 34 24 22 28C20 44 22 52 32 54C40 56 42 70 30 73C6 78 -16 66 -18 28C-34 24 -44 14 -46 -8C-48 -34 -34 -58 0 -58Z', color: '#b9c9df' },
    ...eyes(25, -12, 9.5),
    { d: 'M-15 30Q0 36 18 30M-13 44Q2 50 19 43', color: '#7f93b0', line: 5 },
  ],
  horse: [
    { d: 'M-14 -56C-50 -56 -66 -20 -64 24Q-64 52 -74 74L-22 74Z', color: '#5a3524' },
    { d: 'M-22 -46L-14 -80Q0 -78 6 -52Z', color: '#c98550' },
    { d: 'M-24 -46C-4 -60 18 -54 28 -34L62 10C76 28 70 46 54 50C40 54 26 46 16 32C12 46 18 60 22 74L-42 74C-52 30 -50 -26 -24 -46Z', color: '#c98550' },
    { d: 'M46 -10L62 10C76 28 70 46 54 50C44 52 36 48 28 42C40 30 36 6 46 -10Z', color: '#ffe6cc', flat: true },
    { d: 'M-10 -58C10 -62 20 -46 14 -28C4 -36 -6 -40 -18 -40Z', color: '#5a3524' },
    { d: oval(17, -14, 8.5, 10), color: INK, flat: true }, { d: oval(20, -18, 3), color: '#fff', flat: true },
    { d: oval(58, 24, 4.5, 6, -0.5), color: INK, flat: true }, { d: 'M40 40Q50 40 58 37', color: INK, line: 5 },
  ],
};

/** The animal alone, `size` wide round x, y: a thick outline first, then the colours. */
export function drawAnimal(pen: Pen, animal: Animal, x: number, y: number, size: number): void {
  pen.save();
  pen.translate(x, y);
  pen.scale(size / 200, size / 200);
  pen.lineJoin = pen.lineCap = 'round';
  const parts = ANIMALS[animal].map((p) => ({ ...p, path: new Path2D(p.d) }));
  // a white border round everything, as on a sticker, then the ink
  for (const [ink, thick] of [['#ffffff', 25], [INK, 13]] as const) for (const p of parts) if (!p.flat && (!p.line || p.color !== INK)) { pen.strokeStyle = ink; pen.lineWidth = thick + (p.line ?? 0); pen.stroke(p.path); }
  for (const p of parts) {
    if (p.line) { pen.strokeStyle = p.color; pen.lineWidth = p.line; pen.stroke(p.path); continue; }
    if (!p.flat) { pen.strokeStyle = INK; pen.lineWidth = 9; pen.stroke(p.path); }
    pen.fillStyle = p.color;
    pen.fill(p.path);
  }
  pen.restore();
}

/** The whole badge: the lane's disc with a white and a dark rim, and its animal. */
export function drawBadge(pen: Pen, lane: number, x: number, y: number, size: number): void {
  for (const [r, color] of [[0.5, INK], [0.47, '#ffffff'], [0.425, LANE_COLORS[lane] ?? '#b58cf0']] as const) {
    pen.fillStyle = color;
    pen.beginPath();
    pen.arc(x, y, size * r, 0, 7);
    pen.fill();
  }
  drawAnimal(pen, LANE_ANIMALS[lane % LANE_ANIMALS.length], x, y, size * 0.8);
}

const made = new Map<number, THREE.CanvasTexture>();
/** Shared by everybody who shows this lane's badge: do not dispose it. */
export function badgeTexture(lane: number): THREE.CanvasTexture {
  let t = made.get(lane);
  if (!t) {
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = 256;
    drawBadge(canvas.getContext('2d')!, lane, 128, 128, 254);
    t = new THREE.CanvasTexture(canvas);
    t.colorSpace = THREE.SRGBColorSpace;
    t.anisotropy = 4;
    made.set(lane, t);
  }
  return t;
}
