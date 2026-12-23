/** The treasure cart: planks, four wheels, a push bar, and a chest that fills with stars. */
import * as THREE from 'three';
import { TREASURE, type GameState } from '../contract.ts';
import { clamp, frame, hash, pop, smooth, type Paint } from './paint.ts';

const body = new THREE.Matrix4();
const WHEEL = 0.36;

export function drawCart(s: GameState, p: Paint, time: number): void {
  const c = s.cart, open = s.phase === 'travel' ? 0 : s.phase === 'treasure' ? pop((s.phaseTime - TREASURE.openAt) / 0.7) * +(s.phaseTime > TREASURE.openAt) : 1;
  const hop = Math.sin(clamp(1 - c.hop) * Math.PI) * c.hop, rattle = s.phase === 'travel' ? Math.sin(c.roll * 9) * 0.012 : 0;
  const waiting = s.phase === 'treasure' && !open ? Math.sin(time * 40) * 0.05 * smooth(s.phaseTime / TREASURE.openAt) : 0;
  frame(body, c.x, c.y + hop * 0.5 + rattle, c.z, c.heading, -hop * 0.16, c.tilt * 0.42 + waiting);
  p.at(body);
  const b = p.wall;
  // wheels: three crossed boxes read as round
  for (const x of [-0.78, 0.78]) for (const z of [-0.6, 0.62]) {
    for (let i = 0; i < 3; i++) b.add('#7a4a2a', x, WHEEL, z, 0.17, WHEEL * 2, WHEEL * 0.95, c.roll / WHEEL + (i * Math.PI) / 3);
    b.add('#ffd24a', x * 1.04, WHEEL, z, 0.2, 0.2, 0.2, c.roll / WHEEL);
  }
  b.add('#a9713f', 0, 0.52, 0, 1.4, 0.18, 2.05);
  for (let i = -2; i <= 2; i++) b.add(i % 2 ? '#d9a466' : '#e6b679', 0, 0.64, i * 0.4, 1.46, 0.1, 0.36);
  b.add('#ff6b5a', 0, 0.62, 1.05, 1.5, 0.3, 0.12);
  for (const x of [-0.5, 0.5]) { b.add('#a9713f', x, 0.85, -1.16, 0.12, 0.85, 0.12, -0.5); b.add('#ffe37a', x, 0.64, 1.13, 0.2, 0.2, 0.08, 0, 0, 0, 0.9); }
  b.add('#3f8f86', 0, 1.2, -1.36, 1.3, 0.14, 0.14);
  // the chest
  b.add('#8f4fb8', 0, 0.97, 0, 1.15, 0.54, 1.35);
  b.add('#3a2450', 0, 1.245, 0, 0.98, 0.03, 1.18);
  for (const z of [-0.5, 0.5]) b.add('#ffd24a', 0, 0.97, z, 1.2, 0.58, 0.13, 0, 0, 0, 0.12);
  b.add('#ffd24a', 0, 1.19, 0, 1.2, 0.1, 1.4, 0, 0, 0, 0.12);
  // the lid hangs at the far side and shows its contents to the camera
  const a = 0.5 + open * 1.45, hx = -0.58, hy = 1.26;
  const lid = (color: string, u: number, v: number, w: number, h: number, d: number, glow = 0): void => {
    b.add(color, hx + Math.cos(a) * u - Math.sin(a) * v, hy + Math.sin(a) * u + Math.cos(a) * v, 0, w, h, d, 0, 0, a, glow);
  };
  lid('#a45fd0', 0.58, 0.13, 1.18, 0.26, 1.38); lid('#a45fd0', 0.58, 0.32, 0.8, 0.16, 1.36); lid('#ffd24a', 1.16, 0.1, 0.1, 0.3, 0.34, 0.2);
  // what is inside
  const n = Math.min(14, Math.ceil(s.treasure / 2));
  for (let i = 0; i < n; i++) p.star.add('#ffdf52', (hash(i) - 0.4) * 0.7, 1.26 + hash(i, 1) * 0.12 + Math.floor(i / 6) * 0.13, (hash(i, 2) - 0.5) * 1, 0.42, undefined, undefined, hash(i, 3) * 2, i * 1.3, 0, 0.45);
  p.at(null);
  if (open > 0 && s.phase !== 'slide') {
    p.bubble.add('#ffe88a', c.x, c.y + 1.7, c.z, 2.2 + Math.sin(time * 3) * 0.15, undefined, undefined, 0, 0, 0, 0.9, 0.22 * clamp(open));
    for (let i = 0; i < 16; i++) {
      const u = (time * 0.45 + i / 16) % 1, r = 0.3 + u * 1.7;
      p.star.add(i % 3 ? '#ffdf52' : '#fff6cf', c.x + Math.cos(i * 2.4 + time) * r, c.y + 1.5 + u * 4.2, c.z + Math.sin(i * 2.4 + time) * r, 0.75 * Math.sin(u * Math.PI) * clamp(open), undefined, undefined, 0, time * 3 + i, 0, 0.7);
    }
  }
  if (c.brake && s.phase === 'travel' && Math.hypot(c.vx, c.vz) > 0.8) {
    for (let i = 0; i < 14; i++) {
      const u = (time * 3.2 + hash(i)) % 1, side = i % 2 ? 0.75 : -0.75;
      b.add(i % 3 ? '#ffc23a' : '#fff3b0', c.x - 0.7 - u * 1.3, c.y + 0.1 + Math.sin(u * 3.1) * (0.3 + hash(i, 1) * 0.5), c.z + side + (hash(i, 2) - 0.5) * u * 1.4, 0.13 * (1 - u) + 0.03, undefined, undefined, u * 6, 0, u * 4, 1);
    }
  }
}
