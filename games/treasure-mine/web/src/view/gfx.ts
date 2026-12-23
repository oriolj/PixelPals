/** Small instanced batches the kit does not have: long thin boxes, glowing boxes, soft lights. Plus shared maths. */
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import type { Minerals } from './minerals.ts';

export const clamp01 = (x: number): number => (x > 0 ? (x < 1 ? x : 1) : 0); // NaN gives 0
export const lerp = (a: number, b: number, k: number): number => a + (b - a) * k;
export const smooth = (x: number): number => { const t = clamp01(x); return t * t * (3 - 2 * t); };
export const ease = (rate: number, dt: number): number => 1 - Math.exp(-rate * dt);
/** Keeps a NaN out of the scene. */
export const num = (x: number, other = 0): number => (Number.isFinite(x) ? x : other);
export const hash = (a: number, b = 0, c = 0): number => {
  let h = Math.imul(a | 0, 374761393) ^ Math.imul(b | 0, 668265263) ^ Math.imul(c | 0, 1274126177);
  h = Math.imul(h ^ (h >>> 13), 1103515245);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
};

const colors = new Map<string, THREE.Color>();
export function color(hex: string): THREE.Color {
  let c = colors.get(hex);
  if (!c) colors.set(hex, c = new THREE.Color(hex));
  return c;
}

const cube = new THREE.BoxGeometry(1, 1, 1);
const base = new THREE.Matrix4(), one = new THREE.Matrix4();
const at = new THREE.Vector3(), turn = new THREE.Quaternion(), angles = new THREE.Euler(0, 0, 0, 'YXZ'), size = new THREE.Vector3();

/** Boxes of any proportion and colour, one draw call. Everything is relative to the last at(). */
export class Boxes {
  readonly object: THREE.InstancedMesh;
  private n = 0;
  constructor(private max: number, glowing = false, shadow = !glowing) {
    const mat = glowing ? new THREE.MeshBasicMaterial({ toneMapped: false }) : new THREE.MeshLambertMaterial();
    this.object = new THREE.InstancedMesh(cube, mat, max);
    this.object.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(max * 3), 3);
    this.object.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.object.instanceColor.setUsage(THREE.DynamicDrawUsage);
    this.object.castShadow = shadow;
    this.object.receiveShadow = !glowing;
    this.object.frustumCulled = false;
    this.object.renderOrder = 3;
    this.object.count = 0;
  }
  begin(): void { this.n = 0; }
  at(x: number, y: number, z: number, ry = 0, s = 1, rx = 0, rz = 0): this {
    base.compose(at.set(num(x), num(y), num(z)), turn.setFromEuler(angles.set(num(rx), num(ry), num(rz))), size.setScalar(num(s, 1)));
    return this;
  }
  matrix(m: THREE.Matrix4): this { base.copy(m); return this; }
  box(x: number, y: number, z: number, sx: number, sy: number, sz: number, c: string, rx = 0, ry = 0, rz = 0): this {
    if (this.n >= this.max) return this;
    one.compose(at.set(x, y, z), turn.setFromEuler(angles.set(rx, ry, rz)), size.set(sx, sy, sz)).premultiply(base);
    one.toArray(this.object.instanceMatrix.array, this.n * 16);
    color(c).toArray(this.object.instanceColor!.array, this.n * 3);
    this.n++;
    return this;
  }
  end(): void {
    const o = this.object, c = o.instanceColor!;
    o.count = this.n;
    o.visible = this.n > 0;
    if (!this.n) return;
    o.instanceMatrix.clearUpdateRanges(); o.instanceMatrix.addUpdateRange(0, this.n * 16); o.instanceMatrix.needsUpdate = true;
    c.clearUpdateRanges(); c.addUpdateRange(0, this.n * 3); c.needsUpdate = true;
  }
}

/** Soft additive lights that always face the camera. */
export class Halos {
  readonly object: THREE.Mesh;
  private where: THREE.InstancedBufferAttribute;
  private tint: THREE.InstancedBufferAttribute;
  private geo = new THREE.InstancedBufferGeometry();
  private n = 0;
  constructor(private max: number) {
    const quad = new THREE.PlaneGeometry(2, 2);
    this.geo.index = quad.index;
    this.geo.setAttribute('position', quad.attributes.position);
    this.where = new THREE.InstancedBufferAttribute(new Float32Array(max * 4), 4);
    this.tint = new THREE.InstancedBufferAttribute(new Float32Array(max * 4), 4);
    this.geo.setAttribute('aWhere', this.where.setUsage(THREE.DynamicDrawUsage));
    this.geo.setAttribute('aTint', this.tint.setUsage(THREE.DynamicDrawUsage));
    this.object = new THREE.Mesh(this.geo, new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false,
      vertexShader: /* glsl */`attribute vec4 aWhere; attribute vec4 aTint; varying vec4 vC; varying vec2 vP;
        void main(){ vC = aTint; vP = position.xy; vec4 v = viewMatrix * vec4(aWhere.xyz, 1.0); v.xy += position.xy * aWhere.w; gl_Position = projectionMatrix * v; }`,
      fragmentShader: /* glsl */`varying vec4 vC; varying vec2 vP;
        void main(){
          float r = length(vP), soft = pow(max(0.0, 1.0 - r), 2.0);
          float star = max(0.0, 1.0 - r) * smoothstep(0.1, 0.0, min(abs(vP.x), abs(vP.y)) / max(0.05, 1.0 - r));
          gl_FragColor = vec4(vC.rgb * 0.55 * (vC.a < 0.0 ? star * 1.4 + soft * 0.3 : soft) * abs(vC.a), 1.0);
          #include <colorspace_fragment>
        }`,
    }));
    this.object.frustumCulled = false;
    this.object.renderOrder = 20;
  }
  begin(): void { this.n = 0; }
  add(x: number, y: number, z: number, radius: number, c: string, strength = 1): void {
    if (this.n >= this.max || !Number.isFinite(x + y + z + radius + strength)) return;
    const t = color(c);
    this.where.setXYZW(this.n, x, y, z, radius);
    this.tint.setXYZW(this.n, t.r, t.g, t.b, strength);
    this.n++;
  }
  /** A four-pointed twinkle. */
  star(x: number, y: number, z: number, radius: number, c: string, strength = 1): void { this.add(x, y, z, radius, c, -Math.max(0.001, strength)); }
  end(): void {
    this.geo.instanceCount = this.n;
    this.object.visible = this.n > 0;
    if (this.n) this.where.needsUpdate = this.tint.needsUpdate = true;
  }
}

/** What every scene draws with, each frame between begin() and end(). */
export interface Pens { solid: Boxes; bright: Boxes; halos: Halos; gems: Minerals; gold: Polished }

/** An eased camera; every scene says where it wants to be. */
export class Rig {
  private eye = new THREE.Vector3();
  private look = new THREE.Vector3();
  private bump = 0;
  private fresh = true;
  private t = 0;
  constructor(private camera: THREE.PerspectiveCamera) {}
  cut(): void { this.fresh = true; }
  shake(a: number): void { this.bump = Math.min(0.5, Math.max(this.bump, a)); }
  aim(ex: number, ey: number, ez: number, lx: number, ly: number, lz: number, rate: number, dt: number, fov = 40, roll = 0): void {
    if (!Number.isFinite(ex + ey + ez + lx + ly + lz + fov + roll)) return;
    const k = this.fresh ? 1 : ease(rate, dt);
    this.fresh = false;
    this.eye.lerp(at.set(ex, ey, ez), k);
    this.look.lerp(at.set(lx, ly, lz), k);
    this.t += dt;
    this.bump *= Math.exp(-7 * dt);
    const c = this.camera;
    c.up.set(0, 1, 0);
    c.position.copy(this.eye);
    c.position.y += Math.sin(this.t * 41) * this.bump * 0.5;
    c.position.x += Math.sin(this.t * 33) * this.bump * 0.3;
    c.lookAt(this.look);
    if (roll) c.rotateZ(roll);
    if (Math.abs(c.fov - fov) > 0.01) { c.fov = fov; c.updateProjectionMatrix(); }
    c.updateMatrixWorld();
  }
}

export { GEM_COLOR } from './minerals.ts';

/** Polished gold bricks, one draw call. */
export class Polished {
  readonly object: THREE.InstancedMesh;
  private n = 0;
  constructor(private max: number) {
    const mat = new THREE.MeshPhongMaterial({ shininess: 35, specular: '#6a5020' });
    mat.onBeforeCompile = (sh) => { sh.fragmentShader = sh.fragmentShader.replace('#include <opaque_fragment>', `outgoingLight += diffuseColor.rgb * 0.12;\n#include <opaque_fragment>`); };
    mat.customProgramCacheKey = () => 'polished-brick';
    this.object = new THREE.InstancedMesh(new RoundedBoxGeometry(1, 1, 1, 1, 0.09), mat, max);
    this.object.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(max * 3), 3);
    this.object.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.object.instanceColor.setUsage(THREE.DynamicDrawUsage);
    this.object.castShadow = this.object.receiveShadow = true;
    this.object.frustumCulled = false;
    this.object.renderOrder = 3;
  }
  begin(): void { this.n = 0; }
  add(c: string, x: number, y: number, z: number, s = 1, rx = 0, ry = 0, rz = 0): void {
    if (this.n >= this.max || !Number.isFinite(x + y + z + s + rx + ry + rz)) return;
    one.compose(at.set(x, y, z), turn.setFromEuler(angles.set(rx, ry, rz)), size.setScalar(s)).toArray(this.object.instanceMatrix.array, this.n * 16);
    color(c).toArray(this.object.instanceColor!.array, this.n * 3);
    this.n++;
  }
  end(): void {
    this.object.count = this.n;
    this.object.visible = this.n > 0;
    if (this.n) this.object.instanceMatrix.needsUpdate = this.object.instanceColor!.needsUpdate = true;
  }
}
