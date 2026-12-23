/**
 * Immediate-mode batches: every frame the view says what to draw, and each batch is one draw call.
 * Nothing in them survives a frame, so a new run cannot inherit or leak anything.
 */
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

export const hash = (a: number, b = 0, c = 0): number => {
  let h = Math.imul(a | 0, 374761393) ^ Math.imul(b | 0, 668265263) ^ Math.imul(c | 0, 1274126177);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
};
export const clamp = (v: number, lo = 0, hi = 1): number => Math.min(hi, Math.max(lo, v));
export const lerp = (a: number, b: number, t: number): number => a + (b - a) * t;
export const smooth = (t: number): number => { const k = clamp(t); return k * k * (3 - 2 * k); };
/** 0 at both ends, 1 in the middle. */
export const arc = (t: number): number => 4 * t * (1 - t);
export const approach = (v: number, to: number, rate: number, dt: number): number => to + (v - to) * Math.exp(-rate * dt);

const color = new THREE.Color();
const local = new THREE.Matrix4();
const pos = new THREE.Vector3();
const quat = new THREE.Quaternion();
const euler = new THREE.Euler();
const scl = new THREE.Vector3();

/** One geometry, one material, any size, turn and colour. */
export class Batch {
  readonly mesh: THREE.InstancedMesh;
  private parent: THREE.Matrix4 | null = null;
  constructor(geometry: THREE.BufferGeometry, material: THREE.Material, private readonly max: number, shadow = false) {
    this.mesh = new THREE.InstancedMesh(geometry, material, max);
    this.mesh.frustumCulled = false;
    this.mesh.castShadow = shadow;
    this.mesh.receiveShadow = shadow;
    this.mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.mesh.setColorAt(0, color.set('#fff'));
    this.mesh.count = 0;
  }
  begin(): void { this.mesh.count = 0; this.parent = null; }
  /** What follows is relative to this frame (null = the world). */
  at(parent: THREE.Matrix4 | null): this { this.parent = parent; return this; }
  add(tint: string, x: number, y: number, z: number, sx = 1, sy = sx, sz = sx, rx = 0, ry = 0, rz = 0, dim = 1): void {
    const i = this.mesh.count;
    if (i >= this.max) return;
    local.compose(pos.set(x, y, z), quat.setFromEuler(euler.set(rx, ry, rz)), scl.set(sx, sy, sz));
    if (this.parent) local.premultiply(this.parent);
    this.mesh.setMatrixAt(i, local);
    this.mesh.setColorAt(i, color.set(tint).multiplyScalar(dim));
    this.mesh.count = i + 1;
  }
  /** A box from one point to another. */
  beam(tint: string, ax: number, ay: number, az: number, bx: number, by: number, bz: number, thick: number): void {
    const dx = bx - ax, dy = by - ay, dz = bz - az;
    const flat = Math.hypot(dx, dz);
    this.add(tint, (ax + bx) / 2, (ay + by) / 2, (az + bz) / 2, thick, thick, Math.hypot(flat, dy), 0, 0, 0);
    // Aim +z along the beam: yaw, then pitch.
    const i = this.mesh.count - 1;
    quat.setFromEuler(euler.set(-Math.atan2(dy, flat), Math.atan2(dx, dz), 0, 'YXZ'));
    euler.order = 'XYZ';
    local.compose(pos.set((ax + bx) / 2, (ay + by) / 2, (az + bz) / 2), quat, scl.set(thick, thick, Math.hypot(flat, dy)));
    if (this.parent) local.premultiply(this.parent);
    if (i >= 0) this.mesh.setMatrixAt(i, local);
  }
  end(): void {
    this.mesh.visible = this.mesh.count > 0;
    this.mesh.instanceMatrix.needsUpdate = true;
    this.mesh.instanceColor!.needsUpdate = true;
  }
}

/** A round light: a pool on the ground with an edge you can see, or a soft glow in the air. */
function glowTexture(stops: readonly (readonly [number, string])[]): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = c.height = 128;
  const g = c.getContext('2d')!;
  const r = g.createRadialGradient(64, 64, 0, 64, 64, 64);
  for (const [at, tint] of stops) r.addColorStop(at, tint);
  g.fillStyle = r;
  g.fillRect(0, 0, 128, 128);
  return new THREE.CanvasTexture(c);
}
/** Zigzag cracks on nothing. */
function crackTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = c.height = 32;
  const g = c.getContext('2d')!;
  g.fillStyle = '#fff';
  for (const [x, y] of [[15, 0], [15, 3], [12, 6], [12, 9], [15, 12], [18, 15], [18, 18], [15, 21], [12, 24], [12, 27], [15, 29],
    [9, 12], [6, 12], [3, 15], [0, 15], [21, 15], [24, 12], [27, 9], [29, 9], [21, 21], [24, 24], [27, 24], [9, 24], [6, 27]]) g.fillRect(x, y, 3, 3);
  const t = new THREE.CanvasTexture(c);
  t.magFilter = t.minFilter = THREE.NearestFilter;
  t.generateMipmaps = false;
  return t;
}
function frameTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = c.height = 32;
  const g = c.getContext('2d')!;
  g.fillStyle = '#9a9a9a'; g.fillRect(0, 0, 32, 32);
  g.strokeStyle = '#fff'; g.lineWidth = 4; g.strokeRect(1, 1, 30, 30);
  return new THREE.CanvasTexture(c);
}

function arrowGeometry(): THREE.BufferGeometry { // points down, its tip at the origin
  const s = new THREE.Shape();
  s.moveTo(0, 0); s.lineTo(0.62, 0.62); s.lineTo(0.26, 0.62); s.lineTo(0.26, 1.2); s.lineTo(-0.26, 1.2); s.lineTo(-0.26, 0.62); s.lineTo(-0.62, 0.62); s.closePath();
  const g = new THREE.ExtrudeGeometry(s, { depth: 0.24, bevelEnabled: false });
  g.translate(0, 0, -0.12);
  return g;
}

/** Everything drawn by hand each frame. */
export function createDraw(scene: THREE.Object3D) {
  const box = new THREE.BoxGeometry(1, 1, 1);
  const ring = new THREE.RingGeometry(0.86, 1, 40).rotateX(-Math.PI / 2);
  const disc = new THREE.PlaneGeometry(2, 2).rotateX(-Math.PI / 2);
  const round = new THREE.CircleGeometry(1, 32).rotateX(-Math.PI / 2);
  const flag = new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(-0.5, 0, 0), new THREE.Vector3(0, -1, 0), new THREE.Vector3(0.5, 0, 0)]);
  flag.computeVertexNormals();
  const flags = mergeGeometries([flag])!;
  const add = { blending: THREE.AdditiveBlending, transparent: true, depthWrite: false, fog: false } as const;
  const flat = { transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 } as const;

  const all = {
    /** Solid, lit, any proportion: carts, posts, ribbons, pyjamas. */
    solid: new Batch(box, new THREE.MeshLambertMaterial(), 1400, true),
    /** Its own colour whatever the light: flames, windows, ticks. */
    bright: new Batch(box, new THREE.MeshBasicMaterial({ toneMapped: false }), 500),
    ring: new Batch(ring, new THREE.MeshBasicMaterial({ ...flat, opacity: 0.9 }), 160),
    round: new Batch(round, new THREE.MeshBasicMaterial({ ...flat, opacity: 0.4 }), 60),
    /** Additive light, `dim` is how strong: a pool on the ground, a glow in the air. */
    light: new Batch(disc, new THREE.MeshBasicMaterial({ ...add, map: glowTexture([[0, '#fff'], [0.5, '#b0b0b0'], [0.9, '#808080'], [0.93, '#d0d0d0'], [0.97, '#d0d0d0'], [1, '#000']]) }), 60),
    glow: new Batch(disc, new THREE.MeshBasicMaterial({ ...add, map: glowTexture([[0, '#fff'], [0.2, '#8a8a8a'], [0.5, '#2c2c2c'], [1, '#000']]) }), 160),
    arrow: new Batch(arrowGeometry(), new THREE.MeshBasicMaterial({ toneMapped: false }), 24),
    crack: new Batch(box, new THREE.MeshBasicMaterial({ color: '#20202c', alphaMap: crackTexture(), alphaTest: 0.5 }), 200),
    pennant: new Batch(flags, new THREE.MeshLambertMaterial({ side: THREE.DoubleSide }), 90),
    /** What is still missing: a depth pass first, so only the nearest face shows. */
    ghostDepth: new Batch(box, new THREE.MeshBasicMaterial({ colorWrite: false, transparent: true }), 900),
    ghost: new Batch(box, new THREE.MeshBasicMaterial({ transparent: true, opacity: 0.4, depthWrite: false, depthFunc: THREE.LessEqualDepth, map: frameTexture() }), 900),
  };
  // After the kit's silhouettes and actors: only the world makes somebody count as hidden, not a cart or a crack.
  for (const b of [all.solid, all.bright, all.crack, all.arrow, all.pennant]) b.mesh.renderOrder = 3;
  all.ghostDepth.mesh.renderOrder = 1;
  all.ghost.mesh.renderOrder = 2;
  all.ring.mesh.renderOrder = all.round.mesh.renderOrder = 3;
  all.light.mesh.renderOrder = all.glow.mesh.renderOrder = 4;
  const list = Object.values(all);
  for (const b of list) scene.add(b.mesh);
  return {
    ...all,
    begin() { for (const b of list) b.begin(); },
    end() { for (const b of list) b.end(); },
  };
}
export type Draw = ReturnType<typeof createDraw>;
