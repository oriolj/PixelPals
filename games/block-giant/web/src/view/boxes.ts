/** Loose coloured boxes of any proportion, all in one draw call: eyes, ropes, rings, folk, petals. */
import * as THREE from 'three';

const unit = new THREE.BoxGeometry(1, 1, 1);
const local = new THREE.Matrix4();
const tint = new THREE.Color();
const euler = new THREE.Euler();
const q = new THREE.Quaternion();
const p = new THREE.Vector3();
const size = new THREE.Vector3();

export class Boxes {
  readonly mesh: THREE.InstancedMesh;
  private colors = new Map<string, THREE.Color>();
  /** Everything added next is placed in this frame of reference. */
  base: THREE.Matrix4 | null = null;

  constructor(max: number, glow: boolean) {
    const material = glow ? new THREE.MeshBasicMaterial() : new THREE.MeshLambertMaterial();
    this.mesh = new THREE.InstancedMesh(unit, material, max);
    this.mesh.frustumCulled = false;
    this.mesh.castShadow = this.mesh.receiveShadow = !glow;
    this.mesh.setColorAt(0, tint.set('#fff'));
    this.mesh.count = 0;
  }
  begin(): void { this.mesh.count = 0; this.base = null; }
  add(color: string, x: number, y: number, z: number, sx: number, sy: number, sz: number, rx = 0, ry = 0, rz = 0): void {
    const n = this.mesh.count;
    if (n >= this.mesh.instanceMatrix.count) return;
    local.compose(p.set(x, y, z), q.setFromEuler(euler.set(rx, ry, rz)), size.set(sx, sy, sz));
    if (this.base) local.premultiply(this.base);
    this.mesh.setMatrixAt(n, local);
    let c = this.colors.get(color);
    if (!c) this.colors.set(color, c = new THREE.Color(color));
    this.mesh.setColorAt(n, c);
    this.mesh.count++;
  }
  /** A square outline: flat on the ground, or standing up facing z. */
  ring(color: string, x: number, y: number, z: number, half: number, thick: number, upright = false, turn = 0): void {
    for (let i = 0; i < 4; i++) {
      const a = turn + (i * Math.PI) / 2, c = Math.cos(a) * half, s = Math.sin(a) * half, l = half * 2 + thick;
      if (upright) this.add(color, x + c, y + s, z, thick, l, thick, 0, 0, a);
      else this.add(color, x + c, y, z + s, thick, thick, l, 0, -a, 0);
    }
  }
  end(): void {
    this.mesh.instanceMatrix.needsUpdate = true;
    this.mesh.instanceColor!.needsUpdate = true;
  }
}

/** Cheap deterministic hash, 0..1. */
export function hash(a: number, b = 0): number {
  const v = Math.sin(a * 127.1 + b * 311.7) * 43758.5453;
  return v - Math.floor(v);
}
export const clamp01 = (v: number): number => Math.max(0, Math.min(1, v));
export const smooth = (v: number): number => { const t = clamp01(v); return t * t * (3 - 2 * t); };
export const mix = (a: number, b: number, k: number): number => a + (b - a) * k;
export const damp = (a: number, b: number, rate: number, dt: number): number => mix(a, b, 1 - Math.exp(-rate * dt));

const FOLK = ['#e86a5a', '#4fb286', '#6a7fdb', '#e8a33f', '#b05fc0', '#3fb0b8'];
const SKIN = ['#f3c8a0', '#c98d5e', '#8c5a3a', '#ffe0c2'];
/** One of the little block people: seven boxes. joy 0..1 = arms up and hopping. */
export function folk(b: Boxes, id: number, x: number, y: number, z: number, yaw: number, time: number, joy: number, stride = 0, scale = 1): void {
  const phase = time * 7 + id * 1.7;
  const hop = joy > 0.5 ? Math.abs(Math.sin(phase)) * 0.7 : 0;
  const keep = b.base;
  const m = new THREE.Matrix4().makeRotationY(yaw).scale(size.set(scale, scale, scale));
  m.setPosition(x, y + hop, z);
  b.base = keep ? m.premultiply(keep) : m;
  const c = FOLK[id % FOLK.length], skin = SKIN[(id * 7) % SKIN.length], w = Math.sin(phase * 1.3) * 0.5 * stride;
  b.add('#4a4460', -0.17, 0.2, w * 0.4, 0.24, 0.42, 0.26, w);
  b.add('#4a4460', 0.17, 0.2, -w * 0.4, 0.24, 0.42, 0.26, -w);
  b.add(c, 0, 0.72, 0, 0.66, 0.62, 0.42);
  b.add(skin, 0, 1.3, 0, 0.62, 0.56, 0.56);
  b.add(FOLK[(id + 3) % FOLK.length], 0, 1.62, 0, 0.72, 0.18, 0.68);
  for (const s of [-1, 1]) {
    b.add('#2b2b38', s * 0.14, 1.34, 0.29, 0.09, 0.13, 0.04);
    if (joy > 0.5) b.add(c, s * 0.47, 1.1 + Math.sin(phase * 2 + s) * 0.06, 0, 0.18, 0.62, 0.2, 0, 0, -s * 0.5);
    else b.add(c, s * 0.42, 0.72, 0, 0.18, 0.55, 0.2, s * w);
  }
  b.base = keep;
}
