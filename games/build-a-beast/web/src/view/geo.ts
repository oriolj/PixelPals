/** Little models from primitives, one vertex-coloured geometry each, ready for a Batch. */
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import type { DecoKind, TrickKind } from '../contract.ts';

type Spot = { x?: number; y?: number; z?: number; rx?: number; ry?: number; rz?: number; sx?: number; sy?: number; sz?: number };
const m = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler();

export class Builder {
  private list: THREE.BufferGeometry[] = [];
  add(source: THREE.BufferGeometry, color: string, o: Spot = {}): this {
    const g = source.index ? source.toNonIndexed() : source;
    g.deleteAttribute('uv');
    m.compose(new THREE.Vector3(o.x ?? 0, o.y ?? 0, o.z ?? 0), q.setFromEuler(e.set(o.rx ?? 0, o.ry ?? 0, o.rz ?? 0)), new THREE.Vector3(o.sx ?? 1, o.sy ?? 1, o.sz ?? 1));
    g.applyMatrix4(m);
    const c = new THREE.Color(color), n = g.attributes.position.count, a = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) c.toArray(a, i * 3);
    g.setAttribute('color', new THREE.BufferAttribute(a, 3));
    this.list.push(g);
    return this;
  }
  box(w: number, h: number, d: number, color: string, o?: Spot) { return this.add(new THREE.BoxGeometry(w, h, d), color, o); }
  ball(r: number, color: string, o?: Spot, detail = 12) { return this.add(new THREE.SphereGeometry(r, detail, Math.ceil(detail * 0.7)), color, o); }
  cyl(r1: number, r2: number, h: number, color: string, o?: Spot, sides = 16) { return this.add(new THREE.CylinderGeometry(r1, r2, h, sides), color, o); }
  torus(r: number, t: number, color: string, o?: Spot, sides = 28) { return this.add(new THREE.TorusGeometry(r, t, 8, sides), color, o); }
  shape(points: [number, number][], depth: number, color: string, o?: Spot) {
    const g = new THREE.ExtrudeGeometry(new THREE.Shape(points.map(([x, y]) => new THREE.Vector2(x, y))), { depth, bevelEnabled: true, bevelSize: depth * 0.3, bevelThickness: depth * 0.3, bevelSegments: 1, steps: 1 });
    g.translate(0, 0, -depth / 2);
    return this.add(g, color, o);
  }
  build(): THREE.BufferGeometry { return mergeGeometries(this.list, false); }
}
const B = () => new Builder();

const starPoints = (r: number, inner = 0.5): [number, number][] => Array.from({ length: 10 }, (_, i) => {
  const a = (i / 10) * Math.PI * 2 + Math.PI / 2, k = i % 2 ? r * inner : r;
  return [Math.cos(a) * k, Math.sin(a) * k];
});
const heartPoints = (r: number): [number, number][] => Array.from({ length: 24 }, (_, i) => {
  const t = (i / 24) * Math.PI * 2;
  return [r * Math.sin(t) ** 3, (r / 16) * (13 * Math.cos(t) - 5 * Math.cos(2 * t) - 2 * Math.cos(3 * t) - Math.cos(4 * t))];
});

// ---- decorations. Face kinds look along +z; standing kinds (STANDS) grow along +y from the origin. --------
export type Sticker = Exclude<DecoKind, 'paint'>;
export const STANDS: ReadonlySet<DecoKind> = new Set(['hat', 'crown']);
const petals = Array.from({ length: 6 }, (_, i) => (i / 6) * Math.PI * 2);
export const DECOS: Record<Sticker, () => THREE.BufferGeometry> = {
  hat: () => B().cyl(0.95, 0.95, 0.14, '#6a3fd0', { y: 0.07 }).cyl(0.62, 0.56, 1.05, '#7d4fe8', { y: 0.6 }).cyl(0.64, 0.64, 0.24, '#ffd84a', { y: 0.28 })
    .ball(0.2, '#ff5f9a', { y: 1.22 }).build(),
  eyes: () => {
    const b = B();
    for (const s of [-1, 1]) b.ball(0.46, '#ffffff', { x: s * 0.46, z: 0.16, sz: 0.7 }, 16).ball(0.23, '#22223a', { x: s * 0.4, y: -0.06, z: 0.4, sz: 0.6 }).ball(0.08, '#ffffff', { x: s * 0.4 + 0.08, y: 0.06, z: 0.53 }, 8);
    return b.build();
  },
  bow: () => B().add(new THREE.ConeGeometry(0.5, 0.8, 4), '#ff4f86', { x: -0.45, z: 0.22, rz: -Math.PI / 2, sz: 0.55 })
    .add(new THREE.ConeGeometry(0.5, 0.8, 4), '#ff4f86', { x: 0.45, z: 0.22, rz: Math.PI / 2, sz: 0.55 })
    .box(0.24, 0.7, 0.16, '#e23a70', { x: -0.2, y: -0.45, z: 0.14, rz: -0.35 }).box(0.24, 0.7, 0.16, '#e23a70', { x: 0.2, y: -0.45, z: 0.14, rz: 0.35 })
    .ball(0.23, '#ffd1e0', { z: 0.32 }).build(),
  flower: () => {
    const b = B();
    for (const a of petals) b.ball(0.3, '#ffffff', { x: Math.cos(a) * 0.44, y: Math.sin(a) * 0.44, z: 0.16, sz: 0.5 }, 10);
    return b.ball(0.3, '#ffc92e', { z: 0.24, sz: 0.8 }).build();
  },
  star: () => B().shape(starPoints(0.78), 0.26, '#ffcf2e', { z: 0.22 }).build(),
  crown: () => {
    const b = B().add(new THREE.CylinderGeometry(0.72, 0.66, 0.46, 20, 1), '#ffc62e', { y: 0.24 });
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2, x = Math.cos(a) * 0.62, z = Math.sin(a) * 0.62;
      b.add(new THREE.ConeGeometry(0.2, 0.5, 4), '#ffc62e', { x, y: 0.68, z }).ball(0.11, i % 2 ? '#ff4f6a' : '#46b8ff', { x: x * 1.02, y: 0.95, z: z * 1.02 }, 8);
    }
    return b.build();
  },
  heart: () => B().shape(heartPoints(0.74), 0.26, '#ff3f62', { z: 0.22 }).build(),
  glasses: () => {
    const b = B().box(0.3, 0.12, 0.12, '#26263c', { z: 0.24 });
    for (const s of [-1, 1]) b.torus(0.42, 0.11, '#26263c', { x: s * 0.54, z: 0.24 }).cyl(0.4, 0.4, 0.08, '#6fd8ff', { x: s * 0.54, z: 0.22, rx: Math.PI / 2 });
    return b.build();
  },
  banana: () => {
    const b = B();
    for (let i = 0; i < 7; i++) {
      const a = -0.95 + i * 0.32;
      b.box(0.3 - Math.abs(i - 3) * 0.035, 0.32, 0.3 - Math.abs(i - 3) * 0.035, i === 0 || i === 6 ? '#7a5a2e' : '#ffe04a', { x: Math.sin(a) * 0.85, y: 0.6 - Math.cos(a) * 0.85, z: 0.24, rz: a + Math.PI / 2 });
    }
    return b.build();
  },
};

// ---- ride targets, in the colour of their child ----------------------------------------------------------
const cubeEdge = (b: Builder, s: number, t: number, color: string) => {
  for (const u of [-1, 1]) for (const v of [-1, 1]) {
    b.box(s + t, t, t, color, { y: u * s / 2, z: v * s / 2 }).box(t, s + t, t, color, { x: u * s / 2, z: v * s / 2 }).box(t, t, s + t, color, { x: u * s / 2, y: v * s / 2 });
  }
  return b;
};
export const targetGeometry = (look: number, main: string, light: string, dark: string): THREE.BufferGeometry => {
  if (look === 0) { // balloon
    return B().ball(1.15, main, { y: 0.35, sy: 1.15 }, 18).ball(0.28, '#ffffff', { x: -0.45, y: 0.95, z: 0.82, sz: 0.4 }, 8).add(new THREE.ConeGeometry(0.28, 0.35, 8), dark, { y: -1.05 })
      .box(0.07, 1.1, 0.07, '#ffffff', { y: -1.7 }).box(0.45, 0.12, 0.45, light, { y: 0.35, sx: 5.3, sz: 5.3 }).build();
  }
  if (look === 1) { // present
    return B().box(1.9, 1.6, 1.9, main).box(2.1, 0.45, 2.1, light, { y: 0.9 }).box(0.42, 2.12, 2.16, '#ffffff', { y: 0.12 }).box(2.16, 2.12, 0.42, '#ffffff', { y: 0.12 })
      .torus(0.38, 0.14, '#ffffff', { x: -0.36, y: 1.45, rz: 0.5 }, 12).torus(0.38, 0.14, '#ffffff', { x: 0.36, y: 1.45, rz: -0.5 }, 12).build();
  }
  if (look === 2) { // star box
    const b = cubeEdge(B().box(1.9, 1.9, 1.9, main), 1.9, 0.2, light);
    for (let i = 0; i < 4; i++) {
      const a = (i * Math.PI) / 2;
      b.shape(starPoints(0.68), 0.12, '#ffffff', { x: Math.sin(a) * 1, z: Math.cos(a) * 1, ry: a });
    }
    for (const x of [-0.7, -0.2, 0.3, 0.8]) b.box(0.16, 0.7, 0.05, dark, { x, y: -1.35 });
    return b.build();
  }
  const b = B(); // bubble cloud
  for (const [x, y, z, r] of [[0, 0, 0, 1], [-0.95, -0.25, 0.1, 0.68], [0.95, -0.2, 0, 0.72], [0.35, 0.72, 0.05, 0.62], [-0.45, 0.62, 0, 0.55]]) b.ball(r, main, { x, y, z }, 14).ball(r * 0.2, '#ffffff', { x: x - r * 0.4, y: y + r * 0.45, z: z + r * 0.75 }, 6);
  return b.ball(0.13, '#26263c', { x: -0.3, y: 0.05, z: 0.95 }, 8).ball(0.13, '#26263c', { x: 0.3, y: 0.05, z: 0.95 }, 8).box(0.3, 0.08, 0.08, '#26263c', { y: -0.2, z: 0.97 }).build();
};

// ---- the rest ----------------------------------------------------------------------------------------------
const trickBits: Record<TrickKind, () => THREE.BufferGeometry> = {
  confetti: () => B().box(0.55, 0.36, 0.06, '#ffffff').build(),
  fire: () => B().ball(0.3, '#ffffff', {}, 8).add(new THREE.ConeGeometry(0.22, 0.5, 6), '#ffffff', { y: 0.35 }).build(),
  water: () => B().ball(0.26, '#ffffff', {}, 8).add(new THREE.ConeGeometry(0.2, 0.4, 6), '#ffffff', { y: 0.26 }).build(),
  bubbles: () => B().ball(0.36, '#ffffff', {}, 12).build(),
  stars: () => B().shape(starPoints(0.42), 0.14, '#ffffff').build(),
  snow: () => B().box(0.72, 0.13, 0.13, '#ffffff').box(0.72, 0.13, 0.13, '#ffffff', { rz: Math.PI / 3 }).box(0.72, 0.13, 0.13, '#ffffff', { rz: -Math.PI / 3 }).build(),
  mud: () => B().ball(0.3, '#ffffff', { sy: 0.8 }, 6).ball(0.18, '#ffffff', { x: 0.26, y: 0.1 }, 6).build(),
  hearts: () => B().shape(heartPoints(0.38), 0.16, '#ffffff').build(),
};

/** Crane tower segment, 2 wide and 3 high, open lattice. */
const lattice = () => {
  const b = B(), c = '#ffc233', d = '#f09a1f';
  for (const x of [-0.8, 0.8]) for (const z of [-0.8, 0.8]) b.box(0.34, 3, 0.34, c, { x, y: 1.5, z });
  for (const s of [-0.8, 0.8]) {
    b.box(1.6, 0.22, 0.22, d, { y: 0.1, z: s }).box(0.22, 0.22, 1.6, d, { y: 0.1, x: s });
    b.box(0.16, 3.2, 0.16, d, { y: 1.5, z: s, rz: 0.52 }).box(0.16, 3.2, 0.16, d, { y: 1.5, x: s, rx: 0.52 });
  }
  return b.build();
};

export const PROPS = {
  cube: () => B().box(1, 1, 1, '#ffffff').build(),
  ball: () => B().ball(1, '#ffffff', {}, 16).build(),
  rod: () => B().cyl(1, 1, 1, '#ffffff', { y: 0.5 }, 10).build(),       // from the origin up, 1 high
  /** Ribbon and bow around a unit cube standing on the origin. Tinted. */
  ribbon: () => B().box(0.26, 1.04, 1.06, '#ffffff', { y: 0.5 }).box(1.06, 1.04, 0.26, '#ffffff', { y: 0.5 })
    .torus(0.2, 0.08, '#ffffff', { x: -0.19, y: 1.15, rz: 0.5 }, 10).torus(0.2, 0.08, '#ffffff', { x: 0.19, y: 1.15, rz: -0.5 }, 10).build(),
  frame: () => { // cursor: a thick square frame on a face, looking along +z
    const b = B();
    for (const s of [-1, 1]) b.box(1.7, 0.24, 0.24, '#ffffff', { y: s * 0.73 }).box(0.24, 1.7, 0.24, '#ffffff', { x: s * 0.73 });
    return b.build();
  },
  lattice,
  boom: () => { // along +x, 1 segment = 3
    const b = B();
    for (const y of [0, 1.1]) for (const z of [-0.5, 0.5]) b.box(3, 0.24, 0.24, '#ffc233', { x: 1.5, y, z });
    return b.box(0.18, 1.4, 0.18, '#f09a1f', { x: 0.75, y: 0.55, z: 0.5, rz: 0.8 }).box(0.18, 1.4, 0.18, '#f09a1f', { x: 2.2, y: 0.55, z: 0.5, rz: -0.8 }).box(0.2, 1.1, 0.2, '#f09a1f', { y: 0.55, z: 0.5 }).build();
  },
  trolley: () => B().box(1.7, 0.55, 1.6, '#e8505b').cyl(0.3, 0.3, 1.9, '#3b3d49', { x: -0.5, y: 0.35, rx: Math.PI / 2 }, 10).cyl(0.3, 0.3, 1.9, '#3b3d49', { x: 0.5, y: 0.35, rx: Math.PI / 2 }, 10).build(),
  hook: () => B().box(0.8, 0.6, 0.6, '#e8505b', { y: 0.9 }).cyl(0.12, 0.12, 0.5, '#5a6072', { y: 0.45 }, 8)
    .add(new THREE.TorusGeometry(0.34, 0.12, 8, 14, Math.PI * 1.45), '#5a6072', { y: -0.05, rz: Math.PI * 0.8 }).build(),
  cabin: () => { // balcony of the crane driver: floor at y = 0, rail in front (+z), roof over it
    const b = B().box(4.2, 0.4, 3.4, '#e8505b', { y: -0.2 }).box(4.2, 0.24, 0.24, '#ffffff', { y: 1.05, z: 1.55 }).box(0.24, 0.24, 3.2, '#ffffff', { x: -1.98, y: 1.05 }).box(0.24, 0.24, 3.2, '#ffffff', { x: 1.98, y: 1.05 })
      .box(4.7, 0.36, 3.9, '#3f7fe8', { y: 4.6 }).box(4.7, 0.2, 0.2, '#ffffff', { y: 4.42, z: 1.95 });
    for (const x of [-1.98, 1.98]) for (const z of [-1.55, 1.55]) b.box(0.24, 4.5, 0.24, '#ffffff', { x, y: 2.2, z });
    for (const x of [-1, 0, 1]) b.box(0.16, 1, 0.16, '#ffffff', { x, y: 0.5, z: 1.55 });
    return b.box(1.5, 0.75, 0.5, '#3b3d49', { x: 0.1, y: 0.4, z: 1.15 }).ball(0.16, '#5cff8a', { x: -0.35, y: 0.85, z: 1.1 }, 8).ball(0.16, '#ff5a5a', { x: 0.5, y: 0.85, z: 1.1 }, 8).build();
  },
  table: () => { // turntable, radius 1, 1 high
    const b = B().add(new THREE.CylinderGeometry(1, 1, 0.5, 40), '#f6f1e4', { y: 0.75 }).add(new THREE.CylinderGeometry(0.93, 0.98, 0.5, 40), '#5a6072', { y: 0.25 });
    for (let i = 0; i < 16; i++) {
      const a = (i / 16) * Math.PI * 2;
      b.box(0.2, 0.42, 0.05, i % 2 ? '#ff6b5e' : '#ffd84a', { x: Math.sin(a) * 0.985, y: 0.76, z: Math.cos(a) * 0.985, ry: a });
      if (i % 2) b.box(0.1, 0.02, 0.34, '#ffd9a0', { x: Math.sin(a) * 0.76, y: 1.004, z: Math.cos(a) * 0.76, ry: a });
    }
    return b.build();
  },
  bigStar: () => B().shape(starPoints(1), 0.36, '#ffd02e').shape(starPoints(0.55), 0.5, '#fff0a0').build(),
  puddle: () => {
    const b = B();
    for (const [x, z, r] of [[0, 0, 0.8], [0.45, 0.2, 0.5], [-0.45, -0.15, 0.52], [0.1, -0.4, 0.5]]) b.cyl(r, r, 0.1, '#ffffff', { x, z }, 18);
    return b.build();
  },
  arch: () => { // 22 wide, colours by block
    const b = B(), rainbow = ['#ff5a5f', '#ff9a3c', '#ffd84a', '#5cc94a', '#3fa7ff', '#9a5fe0'];
    for (const x of [-11, 11]) for (let y = 0; y < 8; y++) b.box(1.5, 1, 1.5, rainbow[y % 6], { x, y: y + 0.5 });
    for (let i = 0; i <= 16; i++) { const a = (i / 16) * Math.PI; b.box(1.5, 2.2, i % 2 ? 1.5 : 1.4, rainbow[(i + 2) % 6], { x: -Math.cos(a) * 11, y: 8 + Math.sin(a) * 5, rz: Math.PI / 2 - a }); }
    return b.build();
  },
  flag: () => B().shape([[-0.6, 0], [0.6, 0], [0, -1.25]], 0.06, '#ffffff').build(),
  ring: () => B().torus(1, 0.1, '#ffffff', { rx: Math.PI / 2 }, 36).build(),
  disc: () => B().cyl(1, 1, 0.02, '#ffffff', {}, 32).build(),
  arrow: () => B().add(new THREE.ConeGeometry(0.55, 0.8, 4), '#ffffff', { rx: Math.PI }).build(),
  ...trickBits,
} as const;
