/** Geometry authoring: merge coloured primitives into one BufferGeometry (optionally skinned). */
import * as THREE from 'three';

type V3 = [number, number, number];
export interface Part {
  c: number | string;         // colour
  c2?: number | string;       // colour at the top (vertical gradient in the part's own space)
  snow?: number;              // blend to snow white where the final normal points up (threshold)
  p?: V3; r?: V3; s?: V3 | number;
  bone?: number;
  flat?: boolean;
}

const m = new THREE.Matrix4();
const n3 = new THREE.Matrix3();
const q = new THREE.Quaternion();
const e = new THREE.Euler();
const v = new THREE.Vector3();
const ps = new THREE.Vector3();
const sc = new THREE.Vector3();
const c1 = new THREE.Color();
const c2 = new THREE.Color();
const cc = new THREE.Color();
const SNOW = new THREE.Color('#eef4ff');

export class Builder {
  private pos: number[] = [];
  private nor: number[] = [];
  private col: number[] = [];
  private idx: number[] = [];
  private bone: number[] = [];

  add(src: THREE.BufferGeometry, part: Part): this {
    let g = src;
    if (part.flat) {
      g = src.index ? src.toNonIndexed() : src.clone();
      g.computeVertexNormals();
    }
    const s = part.s ?? 1;
    if (typeof s === 'number') sc.set(s, s, s); else sc.fromArray(s);
    ps.fromArray(part.p ?? [0, 0, 0]);
    q.setFromEuler(e.fromArray(part.r ?? [0, 0, 0]) as THREE.Euler);
    m.compose(ps, q, sc);
    n3.getNormalMatrix(m);
    g.computeBoundingBox();
    const bb = g.boundingBox!;
    const P = g.attributes.position;
    const N = g.attributes.normal;
    const start = this.pos.length / 3;
    c1.set(part.c);
    c2.set(part.c2 ?? part.c);
    const h = Math.max(1e-6, bb.max.y - bb.min.y);
    for (let i = 0; i < P.count; i++) {
      v.fromBufferAttribute(P, i);
      cc.copy(c1).lerp(c2, (v.y - bb.min.y) / h);
      v.applyMatrix4(m);
      this.pos.push(v.x, v.y, v.z);
      v.fromBufferAttribute(N, i).applyMatrix3(n3).normalize();
      this.nor.push(v.x, v.y, v.z);
      if (part.snow !== undefined) cc.lerp(SNOW, THREE.MathUtils.smoothstep(v.y, part.snow - 0.12, part.snow + 0.12));
      this.col.push(cc.r, cc.g, cc.b);
      this.bone.push(part.bone ?? 0);
    }
    const mirrored = sc.x * sc.y * sc.z < 0;
    const count = g.index ? g.index.count : P.count;
    for (let i = 0; i < count; i += 3) {
      const a = g.index ? g.index.getX(i) : i;
      const b = g.index ? g.index.getX(i + 1) : i + 1;
      const c = g.index ? g.index.getX(i + 2) : i + 2;
      if (mirrored) this.idx.push(start + a, start + c, start + b);
      else this.idx.push(start + a, start + b, start + c);
    }
    g.dispose();
    src.dispose();
    return this;
  }

  build(skinned = false): THREE.BufferGeometry {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.pos, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(this.nor, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(this.col, 3));
    if (skinned) {
      const n = this.bone.length;
      const si = new Uint16Array(n * 4);
      const sw = new Float32Array(n * 4);
      for (let i = 0; i < n; i++) { si[i * 4] = this.bone[i]; sw[i * 4] = 1; }
      g.setAttribute('skinIndex', new THREE.BufferAttribute(si, 4));
      g.setAttribute('skinWeight', new THREE.BufferAttribute(sw, 4));
    }
    g.setIndex(this.idx);
    return g;
  }
}

// ---- primitives, low-poly but round ----------------------------------------
export const ball = (r = 1, w = 14, h = 10) => new THREE.SphereGeometry(r, w, h);
export const ico = (r = 1, d = 1) => new THREE.IcosahedronGeometry(r, d);
export const cone = (r: number, h: number, n = 10) => new THREE.ConeGeometry(r, h, n);
export const cyl = (a: number, b: number, h: number, n = 12) => new THREE.CylinderGeometry(a, b, h, n);
export const caps = (r: number, l: number, n = 10) => new THREE.CapsuleGeometry(r, l, 4, n);
export const tor = (R: number, r: number, a = Math.PI * 2, ts = 20, rs = 7) => new THREE.TorusGeometry(R, r, rs, ts, a);
export const tube = (pts: V3[], r: number, n = 12, rs = 7) =>
  new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts.map((p) => new THREE.Vector3(...p))), n, r, rs);
export function extrude(shape: THREE.Shape, depth: number, bevel = 0.04, seg = 6) {
  const g = new THREE.ExtrudeGeometry(shape, {
    depth, bevelEnabled: bevel > 0, bevelSize: bevel, bevelThickness: bevel, bevelSegments: 2, curveSegments: seg,
  });
  g.translate(0, 0, -depth / 2);
  return g;
}
export function starShape(R: number, r: number, n = 5) {
  const s = new THREE.Shape();
  for (let i = 0; i < n * 2; i++) {
    const a = (i / (n * 2)) * Math.PI * 2 + Math.PI / 2;
    const k = i % 2 ? r : R;
    if (i) s.lineTo(Math.cos(a) * k, Math.sin(a) * k); else s.moveTo(Math.cos(a) * k, Math.sin(a) * k);
  }
  s.closePath();
  return s;
}
export function roundRect(w: number, h: number, r: number) {
  const s = new THREE.Shape();
  const x = w / 2, y = h / 2;
  s.moveTo(-x + r, -y); s.lineTo(x - r, -y); s.quadraticCurveTo(x, -y, x, -y + r);
  s.lineTo(x, y - r); s.quadraticCurveTo(x, y, x - r, y);
  s.lineTo(-x + r, y); s.quadraticCurveTo(-x, y, -x, y - r);
  s.lineTo(-x, -y + r); s.quadraticCurveTo(-x, -y, -x + r, -y);
  return s;
}
