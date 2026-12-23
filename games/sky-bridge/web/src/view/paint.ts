/**
 * Immediate-mode drawing of everything that is not a block: each shape is one instanced mesh that is
 * emptied and refilled every frame, so the dragon, the cart, the sheep and all the effects together
 * cost a handful of draw calls. `at(matrix)` makes the next shapes parts of a moving body.
 */
import * as THREE from 'three';

const pos = new THREE.Vector3(), quat = new THREE.Quaternion(), size = new THREE.Vector3(), euler = new THREE.Euler(), m = new THREE.Matrix4();
const colors = new Map<string, THREE.Color>();
export function col(hex: string): THREE.Color {
  let c = colors.get(hex);
  if (!c) colors.set(hex, c = new THREE.Color(hex));
  return c;
}

/** Place `out` at x, y, z; turned by ry, then rx, then rz. */
export function frame(out: THREE.Matrix4, x: number, y: number, z: number, ry = 0, rx = 0, rz = 0, sx = 1, sy = sx, sz = sx): THREE.Matrix4 {
  return out.compose(pos.set(x, y, z), quat.setFromEuler(euler.set(rx, ry, rz, 'YXZ')), size.set(sx, sy, sz));
}

/** Lambert whose instances may glow and be see-through (iFx = glow, alpha). */
function material(clear: boolean): THREE.MeshLambertMaterial {
  const mat = new THREE.MeshLambertMaterial(clear ? { transparent: true, depthWrite: false } : {});
  mat.onBeforeCompile = (sh) => {
    sh.vertexShader = `attribute vec2 iFx; varying vec2 vFx;\n${sh.vertexShader}`.replace('#include <begin_vertex>', '#include <begin_vertex>\nvFx = iFx;');
    sh.fragmentShader = `varying vec2 vFx;\n${sh.fragmentShader}`
      .replace('#include <color_fragment>', `#include <color_fragment>\n${clear ? 'diffuseColor.a *= vFx.y;' : ''}`)
      .replace('#include <emissivemap_fragment>', 'totalEmissiveRadiance += diffuseColor.rgb * vFx.x;');
  };
  mat.customProgramCacheKey = () => `sky-bridge-${clear}`;
  return mat;
}

export class Batch {
  readonly mesh: THREE.InstancedMesh;
  parent: THREE.Matrix4 | null = null;
  private n = 0;
  private fx: THREE.InstancedBufferAttribute;
  private tint: THREE.InstancedBufferAttribute;

  constructor(home: THREE.Object3D, geometry: THREE.BufferGeometry, private cap: number, clear = false, order = clear ? 6 : 3) {
    this.mesh = new THREE.InstancedMesh(geometry, material(clear), cap);
    this.fx = new THREE.InstancedBufferAttribute(new Float32Array(cap * 2), 2);
    this.tint = this.mesh.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(cap * 3), 3);
    geometry.setAttribute('iFx', this.fx);
    for (const a of [this.mesh.instanceMatrix, this.fx, this.tint]) a.setUsage(THREE.DynamicDrawUsage);
    this.mesh.frustumCulled = false;
    this.mesh.castShadow = !clear;
    this.mesh.receiveShadow = !clear;
    this.mesh.renderOrder = order; // 0 before the silhouettes of the kit, 3 after them
    this.mesh.count = 0;
    home.add(this.mesh);
  }
  begin(): void { this.n = 0; this.parent = null; }
  add(color: string, x: number, y: number, z: number, sx: number, sy = sx, sz = sx, rx = 0, ry = 0, rz = 0, glow = 0, alpha = 1): void {
    if (this.n >= this.cap || alpha <= 0.005 || !(Math.abs(x + y + z + sx + sy + sz + rx + ry + rz) < 1e6)) return;
    frame(m, x, y, z, ry, rx, rz, sx, sy, sz);
    if (this.parent) m.premultiply(this.parent);
    m.toArray(this.mesh.instanceMatrix.array, this.n * 16);
    col(color).toArray(this.tint.array, this.n * 3);
    this.fx.setXY(this.n++, glow, alpha);
  }
  end(): void {
    this.mesh.count = this.n;
    this.mesh.visible = this.n > 0;
    if (!this.n) return;
    for (const a of [this.mesh.instanceMatrix, this.tint, this.fx]) {
      a.clearUpdateRanges();
      a.addUpdateRange(0, this.n * a.itemSize);
      a.needsUpdate = true;
    }
  }
  dispose(): void {
    this.mesh.geometry.dispose();
    (this.mesh.material as THREE.Material).dispose();
    this.mesh.dispose();
    this.mesh.removeFromParent();
  }
}

function starShape(): THREE.BufferGeometry {
  const s = new THREE.Shape();
  for (let i = 0; i < 10; i++) {
    const r = i % 2 ? 0.26 : 0.55, a = Math.PI / 2 + (i * Math.PI) / 5;
    if (i) s.lineTo(Math.cos(a) * r, Math.sin(a) * r); else s.moveTo(Math.cos(a) * r, Math.sin(a) * r);
  }
  return new THREE.ExtrudeGeometry(s, { depth: 0.14, bevelEnabled: true, bevelSize: 0.05, bevelThickness: 0.07, bevelSegments: 1 }).translate(0, 0, -0.07);
}
/** A cut stone: flat top, pointed foot. */
function gemShape(): THREE.BufferGeometry {
  return new THREE.LatheGeometry([[0, -0.55], [0.42, 0.08], [0.26, 0.34], [0, 0.34]].map(([x, y]) => new THREE.Vector2(x, y)), 6).toNonIndexed().rotateY(0.3);
}
function gemFlat(): THREE.BufferGeometry { const g = gemShape(); g.computeVertexNormals(); return g; }

export class Paint {
  readonly box: Batch; readonly ball: Batch; readonly gem: Batch; readonly star: Batch;
  readonly glass: Batch; readonly bubble: Batch;
  /** Big solid things: what stands behind them shows as a silhouette. */
  readonly wall: Batch;
  /** Always in front of everything. */
  readonly mark: Batch;
  private all: Batch[];
  constructor(home: THREE.Object3D, order = 3) {
    this.all = [
      this.mark = new Batch(home, gemFlat(), 12, false, 8),
      this.wall = new Batch(home, new THREE.BoxGeometry(1, 1, 1), 1500, false, 0),
      this.box = new Batch(home, new THREE.BoxGeometry(1, 1, 1), 3000, false, order),
      this.ball = new Batch(home, new THREE.SphereGeometry(0.5, 14, 10), 300, false, order),
      this.gem = new Batch(home, gemFlat(), 90),
      this.star = new Batch(home, starShape(), 140),
      this.glass = new Batch(home, new THREE.BoxGeometry(1, 1, 1), 700, true),
      this.bubble = new Batch(home, new THREE.SphereGeometry(0.5, 16, 12), 160, true),
    ];
    const over = this.mark.mesh.material as THREE.Material;
    over.depthTest = false; over.transparent = true;
    this.mark.mesh.castShadow = this.mark.mesh.receiveShadow = false;
  }
  /** The next shapes are given in this body's own space; null = the world. */
  at(parent: THREE.Matrix4 | null): void { for (const b of this.all) b.parent = parent; }
  begin(): void { for (const b of this.all) b.begin(); }
  end(): void { for (const b of this.all) b.end(); }
  dispose(): void { for (const b of this.all) b.dispose(); }
}

export const clamp = (v: number, a = 0, b = 1): number => Math.min(b, Math.max(a, v));
export const mix = (a: number, b: number, t: number): number => a + (b - a) * t;
export const smooth = (t: number): number => { const k = clamp(t); return k * k * (3 - 2 * k); };
/** 0 -> 1 with an overshoot. */
export const pop = (t: number): number => { const k = clamp(t) - 1; return 1 + 2.9 * k * k * k + 1.9 * k * k; };
/** The same number for the same key, 0..1. */
export const hash = (a: number, b = 0, c = 0): number => { const s = Math.sin(a * 127.1 + b * 311.7 + c * 74.7) * 43758.5453; return s - Math.floor(s); };
