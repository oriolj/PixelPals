/**
 * Arms and legs that bend like stuffed toys: soft tubes along the tracked joints, with no balls or steps where they meet.
 * All of one person's limbs are one mesh whose points are worked out again every frame: some 2500 of them, far below a millisecond.
 */
import * as THREE from 'three';

const AROUND = 16, COS = Array.from({ length: AROUND + 1 }, (_, i) => Math.cos((i / AROUND) * 2 * Math.PI)), SIN = Array.from({ length: AROUND + 1 }, (_, i) => Math.sin((i / AROUND) * 2 * Math.PI));
/** How much of the way to the next joint a bend takes. */
const BEND = 0.42;

/** Something round a limb: cloth, skin, a cuff. `cut`: its outline, [where, radius]; where: 0 at the limb's first point, 1 at the second, and so on. It may turn back into itself, for a thick edge. */
export interface Sleeve { cut: [number, number][]; color: THREE.Color; rough?: number; smooth?: number; /** Folds: how much further out, at a place and an angle. */ fold?: (t: number, angle: number) => number }
interface Ring { limb: number; t: number; radius: number[]; slope: number[] }
const p = new THREE.Vector3(), way = new THREE.Vector3(), side = new THREE.Vector3(), up = new THREE.Vector3(), from = new THREE.Vector3(), to = new THREE.Vector3();

export class Limbs {
  readonly mesh: THREE.Mesh;
  private readonly rings: Ring[] = [];

  constructor(private readonly limbs: { points: THREE.Vector3[]; sleeves: Sleeve[] }[], material: THREE.Material) {
    const colors: number[] = [], rough: number[] = [], index: number[] = [];
    limbs.forEach(({ sleeves }, limb) => {
      for (const s of sleeves) {
        const steps = s.smooth ?? Math.max(4, s.cut.length * 3), line = new THREE.SplineCurve(s.cut.map(([t, r]) => new THREE.Vector2(t, r)));
        for (let i = 0; i <= steps; i++) {
          const { x: t, y: r } = line.getPoint(i / steps), d = line.getTangent(i / steps), radius: number[] = [], slope: number[] = [];
          for (let k = 0; k <= AROUND; k++) {
            const angle = (k / AROUND) * 2 * Math.PI, e = 0.01, more = s.fold ? (s.fold(t + e, angle) - s.fold(t - e, angle)) / (2 * e) : 0;
            radius.push(r + (s.fold?.(t, angle) ?? 0));
            slope.push(Math.atan2(d.y + more * d.x, d.x)); // in radii per joint: made real with the limb's length
            colors.push(s.color.r, s.color.g, s.color.b);
            rough.push(s.rough ?? 0.9);
          }
          if (i) { const n = this.rings.length * (AROUND + 1), m = n - AROUND - 1; for (let k = 0; k < AROUND; k++) index.push(m + k, n + k, m + k + 1, m + k + 1, n + k, n + k + 1); }
          this.rings.push({ limb, t, radius, slope });
        }
      }
    });
    const g = new THREE.BufferGeometry(), count = this.rings.length * (AROUND + 1);
    for (const name of ['position', 'normal']) g.setAttribute(name, new THREE.BufferAttribute(new Float32Array(count * 3), 3).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
    g.setAttribute('rough', new THREE.Float32BufferAttribute(rough, 1));
    g.setIndex(index);
    this.mesh = new THREE.Mesh(g, material);
    this.mesh.castShadow = this.mesh.receiveShadow = true;
    this.mesh.frustumCulled = false;
  }

  /** After the points have moved. */
  update(): void {
    const { position, normal } = this.mesh.geometry.attributes, P = position.array, N = normal.array;
    let limb = -1, last = 9, n = 0;
    for (const ring of this.rings) {
      const { points } = this.limbs[ring.limb], fast = along(points, ring.t);
      if (ring.limb !== limb || ring.t < last - 0.2) up.set(0, 0, 1); // a new sleeve starts: otherwise its rings turn along with the limb
      limb = ring.limb; last = ring.t;
      up.addScaledVector(way, -up.dot(way));
      if (up.lengthSq() < 1e-4) up.set(1, 0, 0).addScaledVector(way, -way.x);
      side.crossVectors(way, up.normalize());
      for (let k = 0; k <= AROUND; k++, n += 3) {
        const c = COS[k], s = SIN[k], r = ring.radius[k], x = side.x * c + up.x * s, y = side.y * c + up.y * s, z = side.z * c + up.z * s;
        P[n] = p.x + x * r; P[n + 1] = p.y + y * r; P[n + 2] = p.z + z * r;
        const a = Math.cos(ring.slope[k]) * fast, b = -Math.sin(ring.slope[k]), long = 1 / (Math.hypot(a, b) || 1);
        N[n] = (x * a + way.x * b) * long; N[n + 1] = (y * a + way.y * b) * long; N[n + 2] = (z * a + way.z * b) * long;
      }
    }
    position.needsUpdate = normal.needsUpdate = true;
  }
}

/** Puts `p` on the rounded line through the points and `way` along it. Returns how much line there is per joint. */
function along(points: THREE.Vector3[], t: number): number {
  const end = points.length - 1, k = Math.round(t), i = Math.min(end - 1, Math.max(0, Math.floor(t)));
  if (k > 0 && k < end && Math.abs(t - k) < BEND) {
    const s = (t - k + BEND) / (2 * BEND), corner = points[k];
    from.lerpVectors(corner, points[k - 1], BEND);
    to.lerpVectors(corner, points[k + 1], BEND);
    p.set(0, 0, 0).addScaledVector(from, (1 - s) ** 2).addScaledVector(corner, 2 * s * (1 - s)).addScaledVector(to, s * s);
    way.set(0, 0, 0).addScaledVector(from, -(1 - s)).addScaledVector(corner, 1 - 2 * s).addScaledVector(to, s).divideScalar(BEND);
  } else {
    p.lerpVectors(points[i], points[i + 1], t - i);
    way.subVectors(points[i + 1], points[i]);
  }
  const fast = way.length();
  if (fast > 1e-5) way.divideScalar(fast); else way.set(0, -1, 0);
  return fast;
}
