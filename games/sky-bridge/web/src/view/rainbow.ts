/** The rainbow slide: seven stripes along slidePoint(), which grows out of the castle in the night. */
import * as THREE from 'three';
import { RAINBOW_HALF, slidePoint, TREASURE, type GameState } from '../contract.ts';
import { clamp, col, smooth, type Paint } from './paint.ts';

export const STRIPES = ['#ff5a5f', '#ff9a3c', '#ffd84a', '#5fd068', '#3fb8f0', '#5a78f0', '#b066e8'] as const;
const STEPS = 110;

export class Rainbow {
  readonly mesh: THREE.Mesh;
  constructor(home: THREE.Object3D, private slide: GameState['layout']['slide']) {
    const position: number[] = [], color: number[] = [], index: number[] = [];
    const quad = (a: number[], b: number[], c: number[], d: number[], tint: THREE.Color, k: number): void => {
      const n = position.length / 3;
      position.push(...a, ...b, ...c, ...d);
      for (let i = 0; i < 4; i++) color.push(tint.r * k, tint.g * k, tint.b * k);
      index.push(n, n + 1, n + 2, n, n + 2, n + 3);
    };
    const W = (RAINBOW_HALF * 2) / 7;
    for (let i = 0; i < STEPS; i++) {
      const a = slidePoint(slide, i / STEPS), b = slidePoint(slide, (i + 1) / STEPS), y = 0.06, h = 0.7;
      for (let k = 0; k < 7; k++) {
        const z0 = -RAINBOW_HALF + k * W, z1 = z0 + W, tint = col(STRIPES[k]);
        quad([a.x, a.y - y, a.z + z0], [a.x, a.y - y, a.z + z1], [b.x, b.y - y, b.z + z1], [b.x, b.y - y, b.z + z0], tint, i % 2 ? 1 : 0.93);
      }
      const R = RAINBOW_HALF, edge = (z: number, tint: THREE.Color): void => quad([a.x, a.y - y, a.z + z], [a.x, a.y - h, a.z + z], [b.x, b.y - h, b.z + z], [b.x, b.y - y, b.z + z], tint, 0.8);
      edge(R, col(STRIPES[6])); edge(-R, col(STRIPES[0]));
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(position, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(color, 3));
    g.setIndex(index);
    this.mesh = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.DoubleSide, fog: false }));
    this.mesh.frustumCulled = false;
    home.add(this.mesh);
  }

  draw(s: GameState, p: Paint, time: number): void {
    const grown = s.phase === 'travel' ? 0 : s.phase === 'treasure' ? smooth((s.phaseTime - (TREASURE.end - 5)) / 4) : 1;
    this.mesh.visible = grown > 0;
    this.mesh.geometry.setDrawRange(0, Math.floor(STEPS * grown) * 9 * 6);
    if (!grown) return;
    // the growing end, and little lights that run ahead of the riders
    if (grown < 1) { const e = slidePoint(this.slide, grown); for (let i = 0; i < 8; i++) p.star.add('#fff2a0', e.x, e.y + 0.4 + Math.sin(time * 9 + i) * 0.4, e.z - 3 + i * 0.85, 0.8, undefined, undefined, 0, time * 5 + i, 0, 0.9); }
    if (s.phase !== 'slide') return;
    for (let i = 0; i < 26; i++) {
      const u = (i + 1 - ((time * 0.6) % 1)) / 26, t = s.slide.t - 0.1 + u * 0.4;
      if (t < 0 || t > 1) continue;
      const q = slidePoint(this.slide, t);
      for (const side of [-1, 1]) p.ball.add('#fff6cf', q.x, q.y + 0.2, q.z + side * (RAINBOW_HALF + 0.1), 0.34 * clamp(u * 6), undefined, undefined, 0, 0, 0, 0.9);
    }
  }
  dispose(): void {
    this.mesh.geometry.dispose();
    (this.mesh.material as THREE.Material).dispose();
    this.mesh.removeFromParent();
  }
}
