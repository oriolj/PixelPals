/** The nine minerals: every kind has its own silhouette, so nobody needs the colour to tell them apart. */
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { MINERALS, type GemKind } from '../contract.ts';

/** What glows, bursts and rings around a mineral are painted with. */
export const GEM_COLOR: Record<GemKind, string> = {
  gold: '#ffcf33', ruby: '#ff4d6a', emerald: '#19c455', amber: '#ff9a2e', diamond: '#7df6ff', moonstone: '#c9dcff', geode: '#a566ff', crystal: '#ff6fd8', rainbow: '#ffb3f0',
};
const GLOW: Record<GemKind, number> = { gold: 0.25, ruby: 0.45, emerald: 0.4, amber: 0.5, diamond: 0.5, moonstone: 0.3, geode: 0.4, crystal: 0.4, rainbow: 0.3 };

type Paint = string | ((x: number, y: number, z: number) => THREE.Color);
/** A painted part. `flat` = cut facets instead of a polished curve. */
function part(g: THREE.BufferGeometry, paint: Paint, flat = true): THREE.BufferGeometry {
  let out = g.index ? g.toNonIndexed() : g;
  if (flat) out.computeVertexNormals();
  const p = out.attributes.position, c = new Float32Array(p.count * 3), fixed = typeof paint === 'string' ? new THREE.Color(paint) : null;
  for (let i = 0; i < p.count; i++) (fixed ?? (paint as (x: number, y: number, z: number) => THREE.Color)(p.getX(i), p.getY(i), p.getZ(i))).toArray(c, i * 3);
  out.setAttribute('color', new THREE.BufferAttribute(c, 3));
  out = out.clone();
  for (const name of Object.keys(out.attributes)) if (!['position', 'normal', 'color'].includes(name)) out.deleteAttribute(name);
  return out;
}
const join = (...parts: THREE.BufferGeometry[]): THREE.BufferGeometry => mergeGeometries(parts);

/** A cut stone: flat table, wide girdle, pointed foot. */
function brilliant(): THREE.BufferGeometry {
  const pos: number[] = [], n = 8, ring = (r: number, y: number, i: number): number[] => { const a = ((i + 0.5) / n) * Math.PI * 2; return [Math.cos(a) * r, y, Math.sin(a) * r]; };
  for (let i = 0; i < n; i++) {
    const t0 = ring(0.32, 0.36, i), t1 = ring(0.32, 0.36, i + 1), g0 = ring(0.54, 0.12, i), g1 = ring(0.54, 0.12, i + 1);
    pos.push(0, 0.36, 0, ...t1, ...t0, ...t0, ...t1, ...g1, ...t0, ...g1, ...g0, ...g0, ...g1, 0, -0.52, 0);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  return part(g, GEM_COLOR.diamond);
}
const outline = (points: readonly (readonly [number, number])[]): THREE.Shape => new THREE.Shape(points.map(([x, y]) => new THREE.Vector2(x, y)));
const slab = (shape: THREE.Shape, depth: number, bevel: number, segments: number, curve = 10): THREE.BufferGeometry =>
  new THREE.ExtrudeGeometry(shape, { depth, bevelEnabled: true, bevelThickness: bevel, bevelSize: bevel, bevelOffset: -bevel, bevelSegments: segments, curveSegments: curve }).translate(0, 0, -depth / 2);

const MAKE: Record<GemKind, () => THREE.BufferGeometry> = {
  /** A lumpy nugget. */
  gold: () => join(...([[0, 0, 0, 0.36, '#ffc21a'], [0.27, 0.12, 0.05, 0.24, '#ffd75a'], [-0.27, -0.08, 0.08, 0.27, '#ffb300'], [-0.08, 0.24, -0.03, 0.23, '#ffe27a'], [0.14, -0.2, 0.1, 0.22, '#ffcb30']] as const)
    .map(([x, y, z, r, c], i) => part(new THREE.IcosahedronGeometry(r, 1).scale(1.12, 0.92, 0.95).rotateZ(i).translate(x, y, z), c))),
  /** A round ball of big facets. */
  ruby: () => part(new THREE.DodecahedronGeometry(0.5), (_, y) => new THREE.Color(y > 0.25 ? '#ff7a8c' : y > -0.2 ? '#ff3557' : '#d8184a')),
  /** A tall stepped tablet. */
  emerald: () => {
    const cut = (w: number, h: number, k: number) => outline([[-w + k, -h], [w - k, -h], [w, -h + k], [w, h - k], [w - k, h], [-w + k, h], [-w, h - k], [-w, -h + k]]);
    return join(part(slab(cut(0.36, 0.54, 0.15), 0.1, 0.13, 1), '#10a848'), part(slab(cut(0.19, 0.34, 0.08), 0.4, 0.02, 1), '#6af09a'));
  },
  /** A drop of honey with a leaf asleep in it. */
  amber: () => {
    const profile = [[0, -0.46], [0.2, -0.42], [0.34, -0.28], [0.39, -0.1], [0.33, 0.1], [0.2, 0.28], [0.08, 0.45], [0, 0.56]].map(([x, y]) => new THREE.Vector2(x, y));
    const leaf = [-1, 1].flatMap((s) => [
      part(new THREE.BoxGeometry(0.2, 0.2, 0.05).rotateZ(Math.PI / 4).scale(0.75, 1.15, 1).translate(0, -0.08, s * 0.36), '#5c7a1e'),
      part(new THREE.BoxGeometry(0.035, 0.34, 0.06).translate(0, -0.12, s * 0.365), '#38510f'),
    ]);
    return join(part(new THREE.LatheGeometry(profile, 14), (_, y) => new THREE.Color(y > 0.2 ? '#ffc04a' : '#ff9326'), false), ...leaf);
  },
  diamond: brilliant,
  /** A little sleeping moon. */
  moonstone: () => {
    const s = new THREE.Shape();
    s.absarc(0, 0, 0.52, 0.85, Math.PI * 2 - 0.85, false);
    s.quadraticCurveTo(-0.24, 0, 0.343, 0.39);
    return part(slab(s, 0.14, 0.09, 2, 14), (_, y) => new THREE.Color(y > 0 ? '#cfe0ff' : '#8fb2ff'), false).translate(0.08, 0, 0);
  },
  /** Half of a plain grey ball, full of violet needles. Its hollow side looks at +z. */
  geode: () => {
    const needles = [[0, 0, 0.42], [0.2, 0.08, 0.32], [-0.17, 0.13, 0.34], [0.03, -0.21, 0.32], [-0.19, -0.13, 0.26], [0.19, -0.16, 0.24], [0.06, 0.23, 0.26]] as const;
    return join(
      part(new THREE.SphereGeometry(0.52, 9, 4, 0, Math.PI * 2, 0, Math.PI / 2).rotateX(-Math.PI / 2), '#8d8899'),
      part(new THREE.RingGeometry(0.36, 0.52, 14), '#efe6ff'),
      part(new THREE.CircleGeometry(0.38, 12).translate(0, 0, -0.03), '#4c1f96'),
      ...needles.map(([x, y, h], i) => part(new THREE.ConeGeometry(0.1, h, 5).rotateX(Math.PI / 2 - y * 0.8).rotateY(x * 0.8).translate(x, y, h / 2 - 0.05), i % 2 ? '#a24dff' : '#d59bff')),
    );
  },
  /** A bunch of pink towers growing out of one stone. */
  crystal: () => join(...([[0, 0, 0.95, 0.15], [0.23, -0.45, 0.68, 0.12], [-0.23, 0.42, 0.74, 0.12], [0.1, -0.85, 0.42, 0.09], [-0.12, 0.85, 0.44, 0.09]] as const).flatMap(([x, lean, h, r], i) => {
    const place = (g: THREE.BufferGeometry): THREE.BufferGeometry => g.rotateZ(lean).translate(x * 0.55, -0.5, i ? 0.07 : 0);
    return [part(place(new THREE.CylinderGeometry(r, r * 0.8, h * 0.78, 6).translate(0, h * 0.39, 0)), i % 2 ? '#ff4fc8' : '#ff7be0'), part(place(new THREE.ConeGeometry(r, h * 0.26, 6).translate(0, h * 0.91, 0)), '#ffd0f4')];
  })),
  /** A heart with every colour in it. */
  rainbow: () => {
    const s = new THREE.Shape();
    s.moveTo(0, -0.5);
    s.bezierCurveTo(-0.2, -0.28, -0.56, -0.08, -0.56, 0.2);
    s.bezierCurveTo(-0.56, 0.52, -0.16, 0.6, 0, 0.3);
    s.bezierCurveTo(0.16, 0.6, 0.56, 0.52, 0.56, 0.2);
    s.bezierCurveTo(0.56, -0.08, 0.2, -0.28, 0, -0.5);
    return part(slab(s, 0.14, 0.12, 3, 9), (x, y) => new THREE.Color().setHSL((((0.5 - y) * 0.85 + x * 0.12) % 1 + 1) % 1, 1, 0.5), false);
  },
};

const one = new THREE.Matrix4(), at = new THREE.Vector3(), turn = new THREE.Quaternion(), angles = new THREE.Euler(0, 0, 0, 'YXZ'), size = new THREE.Vector3();

/** One draw call per kind in view. */
export class Minerals {
  readonly object = new THREE.Group();
  private pens = {} as Record<GemKind, { mesh: THREE.InstancedMesh; n: number }>;
  constructor(private max: number) {
    for (const kind of MINERALS) {
      const mat = new THREE.MeshPhongMaterial({ vertexColors: true, shininess: 60, specular: kind === 'gold' ? '#8a6a20' : '#8a8a8a' });
      mat.onBeforeCompile = (sh) => { sh.fragmentShader = sh.fragmentShader.replace('#include <opaque_fragment>', `outgoingLight += diffuseColor.rgb * ${GLOW[kind].toFixed(2)};\n#include <opaque_fragment>`); };
      mat.customProgramCacheKey = () => `mineral-${GLOW[kind]}`;
      const mesh = new THREE.InstancedMesh(MAKE[kind](), mat, max);
      mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      mesh.castShadow = mesh.receiveShadow = true;
      mesh.frustumCulled = false;
      mesh.renderOrder = 3;
      this.object.add(mesh);
      this.pens[kind] = { mesh, n: 0 };
    }
  }
  begin(): void { for (const kind of MINERALS) this.pens[kind].n = 0; }
  /** About `s` wide; ry turns it round its own height. */
  add(kind: GemKind, x: number, y: number, z: number, s = 1, rx = 0, ry = 0, rz = 0): void {
    const p = this.pens[kind];
    if (!p || p.n >= this.max || !Number.isFinite(x + y + z + s + rx + ry + rz)) return;
    one.compose(at.set(x, y, z), turn.setFromEuler(angles.set(rx, ry, rz)), size.setScalar(s)).toArray(p.mesh.instanceMatrix.array, p.n++ * 16);
  }
  end(): void {
    for (const kind of MINERALS) {
      const { mesh, n } = this.pens[kind];
      mesh.count = n;
      mesh.visible = n > 0;
      if (n) mesh.instanceMatrix.needsUpdate = true;
    }
  }
}
