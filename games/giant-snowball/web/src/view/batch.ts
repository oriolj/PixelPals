/**
 * Immediate-mode instancing: every frame each batch is emptied and refilled with
 * what is visible. Nothing is created or destroyed when a round changes.
 */
import * as THREE from 'three';

const m = new THREE.Matrix4();
const q = new THREE.Quaternion();
const s = new THREE.Vector3();
const e = new THREE.Euler();

export class Batch {
  readonly mesh: THREE.InstancedMesh;
  private n = 0;
  private cap: number;
  private tinted: boolean;

  constructor(parent: THREE.Object3D, geo: THREE.BufferGeometry, mat: THREE.Material, cap: number, opts: { cast?: boolean; receive?: boolean; tint?: boolean } = {}) {
    this.cap = cap;
    this.tinted = !!opts.tint;
    this.mesh = new THREE.InstancedMesh(geo, mat, cap);
    this.mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    if (this.tinted) {
      this.mesh.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(cap * 3).fill(1), 3);
      this.mesh.instanceColor.setUsage(THREE.DynamicDrawUsage);
    }
    this.mesh.frustumCulled = false;
    this.mesh.castShadow = !!opts.cast;
    this.mesh.receiveShadow = !!opts.receive;
    this.mesh.count = 0;
    this.mesh.visible = false;
    parent.add(this.mesh);
  }

  begin() { this.n = 0; }

  matrix(mat: THREE.Matrix4, tint?: THREE.Color) {
    if (this.n >= this.cap) return;
    mat.toArray(this.mesh.instanceMatrix.array, this.n * 16);
    if (this.tinted && tint) tint.toArray(this.mesh.instanceColor!.array, this.n * 3);
    this.n++;
  }

  /** position, euler (YXZ order), scale */
  add(pos: THREE.Vector3, rx: number, ry: number, rz: number, sx: number, sy = sx, sz = sx, tint?: THREE.Color) {
    if (this.n >= this.cap) return;
    q.setFromEuler(e.set(rx, ry, rz, 'YXZ'));
    this.matrix(m.compose(pos, q, s.set(sx, sy, sz)), tint);
  }

  end() {
    this.mesh.count = this.n;
    this.mesh.visible = this.n > 0;
    if (!this.n) return;
    const im = this.mesh.instanceMatrix;
    im.clearUpdateRanges();
    im.addUpdateRange(0, this.n * 16);
    im.needsUpdate = true;
    if (this.tinted) {
      const ic = this.mesh.instanceColor!;
      ic.clearUpdateRanges();
      ic.addUpdateRange(0, this.n * 3);
      ic.needsUpdate = true;
    }
  }
}

/** Soft transparent quads in one draw call: halos, ground rings, shock waves. */
export class FxBatch {
  readonly mesh: THREE.Mesh;
  private geo = new THREE.InstancedBufferGeometry();
  private mat4: THREE.InstancedBufferAttribute;
  private col: THREE.InstancedBufferAttribute;
  private shape: THREE.InstancedBufferAttribute;
  private n = 0;
  private cap: number;
  private attrs: THREE.InstancedBufferAttribute[];
  readonly material: THREE.ShaderMaterial;

  constructor(parent: THREE.Object3D, cap: number) {
    this.cap = cap;
    const quad = new THREE.PlaneGeometry(2, 2);
    this.geo.index = quad.index;
    this.geo.setAttribute('position', quad.attributes.position);
    const inst = (n: number) => new THREE.InstancedBufferAttribute(new Float32Array(cap * n), n).setUsage(THREE.DynamicDrawUsage) as THREE.InstancedBufferAttribute;
    // centre (xyz) + size, colour + alpha, kind (0 disc, 1 ring, 2 burst) + thickness + lies flat + spin
    this.mat4 = inst(4); this.col = inst(4); this.shape = inst(4);
    this.attrs = [this.mat4, this.col, this.shape];
    this.geo.setAttribute('aPos', this.mat4);
    this.geo.setAttribute('aCol', this.col);
    this.geo.setAttribute('aShape', this.shape);
    this.material = new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, toneMapped: false,
      polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -8,
      vertexShader: /* glsl */`
        attribute vec4 aPos; attribute vec4 aCol; attribute vec4 aShape;
        varying vec2 vUv; varying vec4 vCol; varying vec4 vShape; varying float vFog;
        void main(){
          vUv = position.xy; vCol = aCol; vShape = aShape;
          vec4 mv;
          if (aShape.z > 0.5) mv = viewMatrix * vec4(aPos.xyz + vec3(position.x, 0.0, -position.y) * aPos.w, 1.0);
          else { mv = viewMatrix * vec4(aPos.xyz, 1.0); mv.xy += position.xy * aPos.w; }
          vFog = smoothstep(60.0, 150.0, -mv.z);
          gl_Position = projectionMatrix * mv;
        }`,
      fragmentShader: /* glsl */`
        varying vec2 vUv; varying vec4 vCol; varying vec4 vShape; varying float vFog;
        void main(){
          float r = length(vUv);
          float a;
          if (vShape.x < 0.5) a = pow(max(0.0, 1.0 - r), 1.6);
          else if (vShape.x < 1.5) { float w = vShape.y; a = smoothstep(1.0, 1.0 - w * 0.35, r) * smoothstep(1.0 - w, 1.0 - w * 0.6, r); }
          else { float an = atan(vUv.y, vUv.x) + vShape.w; float ray = 0.5 + 0.5 * cos(an * 10.0); a = pow(max(0.0, 1.0 - r), 1.3) * mix(0.25, 1.0, smoothstep(0.35, 0.75, ray)); }
          a *= vCol.a * (1.0 - vFog);
          if (a < 0.004) discard;
          gl_FragColor = vec4(vCol.rgb, a);
        }`,
    });
    this.mesh = new THREE.Mesh(this.geo, this.material);
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 5;
    parent.add(this.mesh);
  }

  begin() { this.n = 0; }

  /** colour is raw sRGB. */
  add(pos: THREE.Vector3, size: number, c: THREE.Vector3, alpha: number, kind = 0, thick = 0.25, flat = false, spin = 0) {
    if (this.n >= this.cap || alpha <= 0.004) return;
    const i = this.n++;
    this.mat4.setXYZW(i, pos.x, pos.y, pos.z, size);
    this.col.setXYZW(i, c.x, c.y, c.z, alpha);
    this.shape.setXYZW(i, kind, thick, flat ? 1 : 0, spin);
  }

  end() {
    this.geo.instanceCount = this.n;
    this.mesh.visible = this.n > 0;
    for (const a of this.attrs) {
      a.clearUpdateRanges();
      a.addUpdateRange(0, this.n * 4);
      a.needsUpdate = true;
    }
  }
}
export const raw = (hex: string) => {
  const c = new THREE.Color().setStyle(hex, THREE.LinearSRGBColorSpace);
  return new THREE.Vector3(c.r, c.g, c.b);
};
