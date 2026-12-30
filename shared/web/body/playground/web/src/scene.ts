/**
 * The lagoon, a seaside toy set: soft round shapes, calm and hazy behind, the bright colours kept for the players and
 * the bubbles. Only to look at; nothing here is a rule. Whatever stands far away is placed on the SCREEN, per number of
 * players, in the gaps between their heads (`STAGE`).
 */
import * as THREE from 'three';
import { badgeTexture } from '../../../badges.ts';
import { bake } from '../../../bake.ts';
import { LANE_COLORS } from '../../../picture.ts';
import { createRng } from '../../../../rng.ts';
import { laneX } from './sim.ts';

export const CAMERA = { fov: 30, y: 2.75, look: 2.5 };
const SEA = -0.62, HAZE = '#d3edf5', BEACH = 1.86, SKY = -119;
const { smoothstep, lerp } = THREE.MathUtils;
type Rng = () => number;
type Colour = THREE.ColorRepresentation;
const NOISE = `float hash(vec2 p) { return fract(sin(dot(p, vec2(41.3, 289.1))) * 43758.5); }
  float noise(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3. - 2. * f);
    return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y); }`;

/** three turns the shadow's five samples by another angle in every pixel: on big flat colours that is a stipple. One angle for all. */
const chunk = THREE.ShaderChunk as Record<string, string>;
chunk.shadowmap_pars_fragment = chunk.shadowmap_pars_fragment.replaceAll('interleavedGradientNoise( gl_FragCoord.xy ) * PI2', '0.7');

/** One material for the whole set: painted per corner, matt, with a soft light edge like the avatars have. */
function toy(): THREE.MeshLambertMaterial {
  const m = new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide });
  m.onBeforeCompile = (s) => {
    s.fragmentShader = s.fragmentShader.replace('#include <emissivemap_fragment>',
      '#include <emissivemap_fragment>\ntotalEmissiveRadiance += (diffuseColor.rgb * .7 + .08) * pow(1. - max(dot(normal, normalize(vViewPosition)), 0.), 3.) * .35;');
  };
  return m;
}
const TOY = toy();

const one = new THREE.Color(), two = new THREE.Color(), spot = new THREE.Vector3();
type Shade = (p: THREE.Vector3, c: THREE.Color) => void;
/** A painted shape, not yet part of anything. */
function shape(g: THREE.BufferGeometry, shade: Colour | Shade, x = 0, y = 0, z = 0, sx = 1, sy = sx, sz = sx): THREE.Mesh {
  const p = g.attributes.position, paint = new Float32Array(p.count * 3);
  for (let i = 0; i < p.count; i++) {
    if (typeof shade === 'function') shade(spot.fromBufferAttribute(p, i), one); else one.set(shade);
    paint.set([one.r, one.g, one.b], i * 3);
  }
  g.setAttribute('color', new THREE.BufferAttribute(paint, 3));
  const m = new THREE.Mesh(g, new THREE.MeshBasicMaterial());
  m.position.set(x, y, z);
  m.scale.set(sx, sy, sz);
  return m;
}
/** Dark below, light above: `from`..`to` is the height of the shape itself. */
const upwards = (low: Colour, high: Colour, from = -1, to = 1): Shade => (p, c) => { c.set(low).lerp(two.set(high), smoothstep(p.y, from, to)); };
const ball = (w = 16, h = 12) => new THREE.SphereGeometry(1, w, h);

/** Rings of points round the middle: `at(i, turn)` gives radius, height and colour. */
function turned(rings: number, around: number, at: (i: number, turn: number, c: THREE.Color) => [number, number]): THREE.Mesh {
  const spots: number[] = [], paint: number[] = [], index: number[] = [];
  for (let i = 0; i <= rings; i++) for (let j = 0; j <= around; j++) {
    const turn = (j / around) * Math.PI * 2, [r, y] = at(i, turn, one);
    spots.push(Math.cos(turn) * r, y, Math.sin(turn) * r);
    paint.push(one.r, one.g, one.b);
    if (i < rings && j < around) { const n = i * (around + 1) + j; index.push(n, n + 1, n + around + 1, n + 1, n + around + 2, n + around + 1); }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(spots, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(paint, 3));
  g.setIndex(index);
  g.computeVertexNormals();
  return new THREE.Mesh(g, new THREE.MeshBasicMaterial());
}

/** A rounded leaf that starts at 0 and bends over towards +z. */
function leaf(long: number, wide: number, bend: number, low: Colour, high: Colour): THREE.Mesh {
  const g = ball(8, 8), p = g.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const u = (p.getY(i) + 1) / 2, w = wide * (1.15 - 0.45 * u);
    p.setXYZ(i, p.getX(i) * w, u * long * (1 - 0.25 * bend * u), p.getZ(i) * w * 0.4 + bend * long * u * u);
  }
  g.computeVertexNormals();
  return shape(g, upwards(low, high, 0, long));
}

function tuft(rng: Rng, size: number): THREE.Group {
  const out = new THREE.Group(), many = 4 + Math.floor(rng() * 2);
  for (let i = 0; i < many; i++) {
    const l = leaf(size * lerp(0.7, 1.1, rng()), size * 0.15, lerp(0.25, 0.6, rng()), '#3f9447', '#9ade62');
    l.rotation.y = (i / many) * Math.PI * 2 + rng() * 0.8;
    out.add(l);
  }
  return out;
}

function bush(rng: Rng, size: number): THREE.Group {
  const out = new THREE.Group();
  for (const [x, y, z, r] of [[0, 0.62, 0, 1], [-0.85, 0.36, 0.2, 0.68], [0.8, 0.42, 0.12, 0.74], [0.15, 0.3, 0.7, 0.55]]) {
    const k = r * lerp(0.9, 1.1, rng());
    out.add(shape(ball(18, 14), upwards('#2f8a4e', '#7fd06b', -0.8, 0.9), x * size, y * size, z * size, k * size, k * size * 0.9, k * size));
  }
  return out;
}

function flower(petals: Colour, size: number): THREE.Group {
  const out = new THREE.Group(), head = new THREE.Group();
  for (let k = 0; k < 6; k++) {
    const turn = (k / 6) * Math.PI * 2, p = shape(ball(10, 8), (at, c) => { c.set(petals); if (at.y < -0.2) c.offsetHSL(0, 0.03, -0.07); }, Math.cos(turn) * 0.1, Math.sin(turn) * 0.1, 0, 0.055, 0.085, 0.035);
    p.rotation.z = turn - Math.PI / 2;
    head.add(p);
  }
  head.add(shape(ball(12, 8), upwards('#f59f1e', '#ffd34a'), 0, 0, 0.02, 0.062, 0.062, 0.045));
  head.position.y = 0.34;
  head.rotation.x = -0.35;
  const blade = leaf(0.2, 0.035, 0.7, '#3f9447', '#7fcf58');
  blade.rotation.y = 1.2;
  out.add(head, shape(new THREE.CylinderGeometry(0.016, 0.02, 0.34, 6), '#4a9d45', 0, 0.17, -0.02), blade);
  out.scale.setScalar(size);
  return out;
}

const stone = (rng: Rng, size: number, color: Colour): THREE.Mesh => {
  const m = shape(ball(14, 10), (p, c) => { c.set(color); c.offsetHSL(0, 0, 0.06 * p.y - (p.y < -0.3 ? 0.06 : 0)); }, 0, size * 0.3, 0, size * lerp(1, 1.25, rng()), size * lerp(0.6, 0.75, rng()), size * lerp(0.85, 1, rng()));
  m.rotation.y = rng() * 6;
  return m;
};

/** A cushion star for the beach. */
function starfish(color: Colour): THREE.Mesh {
  const g = new THREE.SphereGeometry(1, 40, 8, 0, Math.PI * 2, 0, Math.PI / 2), p = g.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const turn = Math.atan2(p.getZ(i), p.getX(i)), r = Math.hypot(p.getX(i), p.getZ(i)), arm = 0.6 + 0.4 * Math.cos(turn * 5);
    p.setXYZ(i, Math.cos(turn) * r * arm, p.getY(i) * 0.3 * (0.6 + 0.4 * (1 - r)), Math.sin(turn) * r * arm);
  }
  g.computeVertexNormals();
  return shape(g, (at, c) => { c.set(color); c.offsetHSL(0, 0, at.y * 0.35); });
}

/** Where a player's animal hangs: in front, on the edge of the lawn, below every foot and hand. */
const SIGN = { at: new THREE.Vector3(0, -0.15, 1.71), back: 0.22, size: 0.64 };

/** A player's island: sand, a thick lawn that hangs over it like icing, and the painted hoop to stand in. */
function island(rng: Rng, color: string): THREE.Mesh {
  const all = new THREE.Group(), wave = [rng() * 7, rng() * 7, rng() * 7];
  const wobble = (turn: number) => 1 + 0.022 * Math.sin(turn * 3 + wave[0]) + 0.014 * Math.sin(turn * 5 + wave[1]);
  all.add(turned(16, 72, (i, turn, c) => {
    const u = i / 16, r = (1.45 + 0.95 * u) * (1 + (wobble(turn) - 1) * (1 + u)), y = -0.17 - 0.98 * smoothstep(u, -0.12, 1);
    // wet where the waves reach, with an edge
    c.set('#f3d59a').lerp(two.set('#ffedc4'), smoothstep(y, -0.42, -0.2)).lerp(two.set('#d8b27a'), smoothstep(-y + 0.025 * Math.sin(turn * 9 + wave[2]), 0.485, 0.52));
    return [r, y];
  }));
  const drip = (turn: number) => 0.05 + 0.075 * (0.5 + 0.5 * Math.sin(turn * 9 + wave[1])) + 0.05 * Math.sin(turn * 5 + wave[2]);
  const edge: [number, number, number][] = [[0, 0, 0], [0.07, -0.012, 0], [0.125, -0.045, 0], [0.16, -0.1, 0.05], [0.172, -0.16, 0.5], [0.15, -0.2, 1], [0.02, -0.23, 1]];
  all.add(turned(6 + edge.length, 90, (i, turn, c) => {
    const k = i - 7, out = 1.5 * wobble(turn);
    const [r, y] = k < 0 ? [(out * i) / 7, 0] : [out + edge[k][0], edge[k][1] - edge[k][2] * drip(turn)];
    c.set('#8fd463').lerp(two.set('#74c353'), smoothstep(r, 0.7, 1.5)).lerp(two.set('#a4e272'), k >= 1 && k <= 3 ? 0.55 : 0).lerp(two.set('#4f9f45'), k >= 5 ? 0.8 : 0);
    return [r, y];
  }));
  const hoop = shape(new THREE.TorusGeometry(0.98, 0.055, 10, 64), color, 0, 0.004, 0, 1, 1, 0.45);
  hoop.rotation.x = Math.PI / 2;
  all.add(hoop);

  const plate = shape(new THREE.CylinderGeometry(0.365, 0.39, 0.11, 36), (p, c) => { c.set(p.y > 0 ? '#fff6e4' : '#d9c3a0'); }); // its sign hangs on it, see SIGN
  plate.position.copy(SIGN.at);
  plate.rotation.x = Math.PI / 2 - SIGN.back;
  all.add(plate);

  /** `turn`: 0 is right, a quarter is towards us. The front stays free: that is where the feet are. */
  const put = (o: THREE.Object3D, turn: number, r: number, y = 0) => { o.position.x += Math.cos(turn) * r; o.position.z += Math.sin(turn) * r; o.position.y += y; all.add(o); return o; };
  const flip = rng() < 0.5 ? 1 : -1, mirror = (turn: number) => (flip > 0 ? turn : Math.PI - turn), jog = () => (rng() - 0.5) * 0.12;
  put(bush(rng, 0.31), mirror(3.72) + jog(), 1.47);
  put(tuft(rng, 0.34), mirror(3.2) + jog(), 1.33);
  put(flower(color, 1.15), mirror(3.02) + jog(), 1.2).rotation.y = 0.3 * flip;
  put(flower('#fffaf0', 0.9), mirror(2.78) + jog(), 1.36).rotation.y = 0.2 * flip;
  put(stone(rng, 0.2, '#efe6d8'), mirror(5.55) + jog(), 1.3);
  put(stone(rng, 0.13, '#dfd3c4'), mirror(5.85) + jog(), 1.4);
  put(tuft(rng, 0.42), mirror(5.3) + jog(), 1.38);
  put(flower('#fffaf0', 1.05), mirror(6.12) + jog(), 1.24).rotation.y = -0.3 * flip;
  put(tuft(rng, 0.26), mirror(0.18) + jog(), 1.4);
  put(tuft(rng, 0.24), mirror(2.3) + jog(), 1.46);
  put(stone(rng, 0.11, color), mirror(0.62) + jog(), 1.42);
  const star = put(starfish('#ff9d7a'), mirror(1.95), 1.8, -0.36);
  star.scale.setScalar(0.17);
  star.rotation.set(0.62, 0.4, -0.12 * flip);
  const pebble = put(stone(rng, 0.09, '#fff6e6'), mirror(1.1), 1.86, -0.45);
  pebble.rotation.x = 0.4;
  return bake(all, TOY);
}

/** An island far away: a soft hill over a strip of sand. */
function hill(radius: number, tall: number, rng: Rng, low: Colour, high: Colour): THREE.Mesh {
  const wave = [rng() * 7, rng() * 7];
  return turned(20, 56, (i, turn, c) => {
    const u = i / 20, wobble = 1 + (0.07 * Math.sin(turn * 3 + wave[0]) + 0.04 * Math.sin(turn * 5 + wave[1])) * u, edge = u * 1.25;
    const y = tall * Math.cos(Math.min(1, edge) * Math.PI / 2) ** 1.4 - 0.75 * smoothstep(edge, 0.98, 1.25) + 0.12 * smoothstep(1 - edge, 0.02, 0.08);
    c.set(low).lerp(two.set(high), smoothstep(y, 0, tall)).lerp(two.set('#f8e6ba'), smoothstep(edge, 0.985, 1.0));
    return [u * radius * 1.25 * wobble, y];
  });
}

/** A trunk of stacked rings, a head of broad hanging leaves, and nuts. */
function palm(rng: Rng, lean: number): THREE.Group {
  const tree = new THREE.Group(), high = 2.7 + rng() * 0.8, sway = lean * lerp(0.7, 1.2, rng());
  const bend = new THREE.QuadraticBezierCurve3(new THREE.Vector3(), new THREE.Vector3(0, high * 0.6, 0), new THREE.Vector3(sway, high, 0)), up = new THREE.Vector3(0, 1, 0);
  for (let i = 0; i < 8; i++) {
    const u = (i + 0.5) / 8, r = lerp(0.2, 0.12, u), ring = shape(new THREE.CylinderGeometry(r * 1.12, r * 0.88, high / 7.2, 12), upwards('#9a6f49', '#c99a68', -0.2, 0.2));
    bend.getPoint(u, ring.position);
    ring.quaternion.setFromUnitVectors(up, bend.getTangent(u));
    tree.add(ring);
  }
  for (let i = 0; i < 9; i++) {
    const g = new THREE.PlaneGeometry(1, 2, 12, 4), p = g.attributes.position, long = lerp(1.6, 2, rng()), top = i % 2 ? 0.3 : 0.55;
    for (let k = 0; k < p.count; k++) {
      const u = p.getX(k) + 0.5, side = p.getY(k), wide = 0.42 * Math.sqrt(Math.sin(Math.PI * Math.min(1, 0.06 + u * 0.9))) * (0.9 + 0.1 * Math.cos(u * 34));
      p.setXYZ(k, u * long * (1 - 0.16 * u), top * Math.sin(u * 2.5) - u * u * 1.15 - Math.abs(side) * wide * 0.55, side * wide);
    }
    g.computeVertexNormals();
    const l = shape(g, (at, c) => { c.set('#7ed067').lerp(two.set('#2f9150'), smoothstep(Math.abs(at.z), 0.02, 0.3)); }, sway, high, 0);
    l.rotation.y = (i / 9) * Math.PI * 2 + rng() * 0.3;
    tree.add(l);
  }
  for (const [x, z] of [[0.14, 0.14], [-0.15, 0.1], [0, -0.16]]) tree.add(shape(ball(10, 8), '#8a5a3c', sway + x, high - 0.12, z, 0.13));
  return tree;
}

function lighthouse(): THREE.Group {
  const out = new THREE.Group(), cream = '#fff4e2', red = '#ee7467', wall = (y: number) => lerp(0.78, 0.46, y / 4.6);
  for (let i = 0; i < 5; i++) out.add(shape(new THREE.CylinderGeometry(wall((i + 1) * 0.92), wall(i * 0.92), 0.92, 28), i % 2 ? red : cream, 0, 0.46 + i * 0.92));
  out.add(shape(new THREE.CylinderGeometry(0.72, 0.6, 0.16, 28), cream, 0, 4.66), shape(new THREE.TorusGeometry(0.7, 0.045, 8, 28).rotateX(Math.PI / 2), red, 0, 5),
    shape(new THREE.CylinderGeometry(0.34, 0.34, 0.62, 18), '#ffe07a', 0, 5.02), shape(new THREE.SphereGeometry(0.52, 24, 10, 0, Math.PI * 2, 0, Math.PI / 2), red, 0, 5.32, 0, 1, 1.05, 1), shape(ball(10, 8), red, 0, 5.94, 0, 0.1));
  for (const [y, s] of [[1.45, 0.17], [3.3, 0.14]]) out.add(shape(ball(12, 8), '#6b8ea3', -0.12, y, wall(y) - 0.02, s, s * 1.5, 0.08));
  out.add(shape(ball(14, 10), '#6b8ea3', -0.12, 0.3, 0.72, 0.26, 0.55, 0.1));
  return out;
}

function boat(cloth: Colour): THREE.Mesh {
  const out = new THREE.Group();
  const hull = new THREE.SphereGeometry(1, 28, 10, 0, Math.PI * 2, Math.PI / 2, Math.PI / 2), h = hull.attributes.position;
  for (let i = 0; i < h.count; i++) { const x = h.getX(i); h.setY(i, h.getY(i) + 0.45 * x * x * (1 + h.getY(i))); } // the ends rise
  hull.computeVertexNormals();
  out.add(shape(hull, (p, c) => { c.set(p.y - 0.45 * p.x * p.x > -0.3 ? '#fff4e2' : '#b9744c'); }, 0, 0.1, 0, 1.3, 0.55, 0.5));
  out.add(shape(new THREE.CylinderGeometry(0.035, 0.045, 2.7, 8), '#8a5f43', 0, 1.35));
  /** Full of wind: a triangle whose middle comes towards us. */
  const sail = (wide: number, foot: number, top: number, color: Colour) => {
    const g = new THREE.PlaneGeometry(1, 1, 10, 12), p = g.attributes.position;
    for (let i = 0; i < p.count; i++) {
      const u = p.getX(i) + 0.5, v = p.getY(i) + 0.5, span = (1 - v) ** 0.8;
      p.setXYZ(i, u * wide * span + Math.sign(wide) * 0.05, foot + v * (top - foot) + 0.12 * u * (1 - v), 0.32 * Math.sin(Math.PI * Math.min(1, u * 0.85 + 0.1)) * span);
    }
    g.computeVertexNormals();
    return shape(g, (at, c) => { c.set('#fff8ea').lerp(two.set(color), smoothstep(at.y, foot - 0.4, foot + 0.9)); });
  };
  out.add(sail(1.15, 0.42, 2.6, cloth), sail(-0.8, 0.5, 2.15, '#fffaf0'));
  for (const [x, long, wide] of [[0.1, 1.75, 0.62], [-1.9, 0.6, 0.09], [-1.5, 0.45, 0.07]]) out.add(shape(new THREE.CircleGeometry(1, 28).rotateX(-Math.PI / 2), '#e6faf8', x, -0.27, x < -1 ? (x + 1.7) * 1.4 : 0.05, long, 1, wide)); // foam
  return bake(out, TOY);
}

function balloon(color: Colour): THREE.Mesh {
  const out = new THREE.Group(), g = new THREE.SphereGeometry(2, 48, 22).toNonIndexed(), p = g.attributes.position, paint: number[] = [];
  for (let i = 0; i < p.count; i += 3) { // whole triangles, so that the stripes have an edge
    const x = p.getX(i) + p.getX(i + 1) + p.getX(i + 2), z = p.getZ(i) + p.getZ(i + 1) + p.getZ(i + 2), y = p.getY(i) + p.getY(i + 1) + p.getY(i + 2);
    one.set(Math.floor((Math.atan2(z, x) / Math.PI + 1) * 6 + 0.001) % 2 && y > -4.4 ? color : '#fff6e6');
    for (let k = 0; k < 3; k++) paint.push(one.r, one.g, one.b);
  }
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), y = p.getY(i), z = p.getZ(i), r = y < 0 ? 1 - 0.24 * (y / 2) ** 2 : 1, gore = Math.atan2(z, x), lean = 0.2 * Math.cos(gore * 6) * Math.sign(Math.sin(gore * 6)); // each stripe is a cushion
    p.setXYZ(i, x * r, y < 0 ? y * 1.25 : y, z * r);
    spot.set(x + z * lean, y * 0.85, z - x * lean).normalize();
    g.attributes.normal.setXYZ(i, spot.x, spot.y, spot.z);
  }
  g.setAttribute('color', new THREE.Float32BufferAttribute(paint, 3));
  out.add(new THREE.Mesh(g, new THREE.MeshBasicMaterial()));
  out.add(shape(new THREE.CylinderGeometry(0.44, 0.34, 0.55, 14), upwards('#a56f3e', '#d29a5c', -0.3, 0.3), 0, -3.45), shape(new THREE.TorusGeometry(0.43, 0.06, 8, 18).rotateX(Math.PI / 2), '#8a5a35', 0, -3.18));
  for (const s of [-1, 1]) { const rope = shape(new THREE.CylinderGeometry(0.025, 0.025, 0.95, 6), '#8a6a48', s * 0.45, -2.75); rope.rotation.z = -s * 0.12; out.add(rope); }
  return bake(out, TOY);
}

/** Sky, clouds like cotton and pale hills on the horizon, painted once into a picture: they cost nothing afterwards. */
function paintSky(renderer: THREE.WebGLRenderer): THREE.Mesh {
  const wide = 190, high = 42, target = new THREE.WebGLRenderTarget(3040, 672, { depthBuffer: false });
  const canvas = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), new THREE.ShaderMaterial({
    depthTest: false, depthWrite: false,
    vertexShader: 'varying vec2 p; void main() { p = vec2(position.x * 95., (position.y + 1.) * 21.); gl_Position = vec4(position.xy, 0., 1.); }',
    fragmentShader: `varying vec2 p; ${NOISE}
      vec3 sky; vec3 col;
      /** Puffs on a flat foot. at: middle of the foot; s: size; haze: how much it goes into the sky. */
      void cloud(vec2 at, float s, float seed, float haze) {
        vec2 q = (p - at) / s;
        if (abs(q.x) > 3.4 || q.y < -.8 || q.y > 2.6) return;
        float cover = 0.; vec3 sum = vec3(0.); float weight = 0.;
        for (int i = 0; i < 9; i++) {
          float k = float(i), u = k / 8. * 2. - 1., r = mix(.95, .42, abs(u)) * (.8 + .45 * hash(vec2(k, seed)));
          vec2 m = vec2(u * 2.1 + .25 * (hash(vec2(seed, k)) - .5), r * .55 + .28 * hash(vec2(k * 3., seed + 2.)) * (1. - abs(u))), d = q - m;
          float z2 = r * r - dot(d, d);
          cover = max(cover, smoothstep(-.02, .05, z2));
          if (z2 > 0.) { float z = sqrt(z2), w = exp(z * 7.); vec3 n = vec3(d, z) / r; sum += n * w; weight += w; }
        }
        cover *= smoothstep(-.06, .1, q.y + .05 * sin(q.x * 5. + seed));
        vec3 n = weight > 0. ? normalize(sum / weight) : vec3(0., 0., 1.);
        float light = clamp(dot(n, normalize(vec3(-.45, .75, .45))) * .6 + .5, 0., 1.) * mix(.72, 1., smoothstep(0., .9, q.y));
        vec3 c = mix(vec3(.74, .85, .95), vec3(1., .995, .97), smoothstep(.25, .8, light));
        col = mix(col, mix(c, sky, haze), cover);
      }
      void hills(float seed, float size, float tall, vec3 c, float misty) {
        float a = noise(vec2(p.x / size + seed, seed)), b = noise(vec2(p.x / size * 2.3 + seed * 2., 9.)), h = tall * 1.5 * (a * a + .35 * b * a);
        vec3 k = mix(vec3(.85, .94, .95), c, smoothstep(0., 2.6, p.y) * misty + (1. - misty) * .5);
        col = mix(col, k, smoothstep(.06, -.06, p.y - h));
      }
      void main() {
        float h = p.y / 34.;
        sky = mix(vec3(.88, .955, .955), vec3(.70, .89, .97), smoothstep(0., .34, h));
        sky = mix(sky, vec3(.42, .74, .945), smoothstep(.22, 1.05, h));
        col = sky + vec3(.10, .06, -.02) * exp(-length((p - vec2(-52., 20.)) / vec2(34., 22.)) * 1.6);
        cloud(vec2(-64., 7.), 5.6, 3., .35); cloud(vec2(-33., 5.2), 3.4, 8., .5); cloud(vec2(70., 6.2), 5.8, 5., .35);
        cloud(vec2(38., 4.8), 3.8, 1., .5); cloud(vec2(3., 4.2), 3.2, 12., .62);
        cloud(vec2(-45., 22.), 3.3, 6., .1); cloud(vec2(47., 24.), 4.2, 9., .05); cloud(vec2(17., 28.), 2.2, 4., .25); cloud(vec2(-16., 25.5), 2.0, 15., .3);
        hills(3.1, 21., 5.4, vec3(.70, .86, .90), .75);
        hills(7.7, 15., 3.2, vec3(.62, .83, .80), .8);
        gl_FragColor = vec4(col + (hash(p * 31.) - .5) / 255., 1.);
      }`,
  }));
  const before = renderer.getRenderTarget();
  renderer.setRenderTarget(target);
  renderer.render(new THREE.Scene().add(canvas) as THREE.Scene, new THREE.Camera());
  renderer.setRenderTarget(before);
  canvas.geometry.dispose();
  canvas.material.dispose();
  const sky = new THREE.Mesh(new THREE.PlaneGeometry(wide, high), new THREE.ShaderMaterial({
    depthWrite: false, uniforms: { picture: { value: target.texture } },
    vertexShader: 'varying vec2 at; void main() { at = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }',
    fragmentShader: 'varying vec2 at; uniform sampler2D picture; void main() { gl_FragColor = vec4(texture2D(picture, at).rgb, 1.); }',
  }));
  sky.position.set(0, SEA + high / 2, SKY);
  return sky;
}

/** Where things stand, by the number of players: across the screen (-1 left .. 1 right) and, for balloons, up it. Never behind a resting head. */
const STAGE = [
  { left: -0.84, right: 0.8, boats: [0.44, -0.42], balloons: [[-0.5, 0.62], [0.5, 0.74]] },
  { left: -0.93, right: 0.88, boats: [0.02, 0.63], balloons: [[0, 0.7], [-0.7, 0.76]] },
  { left: -0.97, right: 0.92, boats: [0.3, -0.31], balloons: [[-0.3, 0.7], [0.3, 0.78]] },
  { left: -0.97, right: 0.93, boats: [0, 0.46], balloons: [[0, 0.72], [-0.46, 0.8]] },
] as const;

/**
 * Everything that lights the players: a warm sun low enough for faces and shirts, not only the tops of heads; cool light from
 * the sky; and a soft picture of sky, sun window and sea for the shine on skin, hair and glasses, made once at the start.
 */
export function light(scene: THREE.Scene, renderer: THREE.WebGLRenderer): THREE.DirectionalLight {
  const sun = new THREE.DirectionalLight('#fff0d6', 2.65);
  sun.position.set(-5.5, 9, 10.5);
  sun.castShadow = true;
  sun.shadow.mapSize.set(1024, 1024);
  sun.shadow.bias = -0.0008;
  sun.shadow.normalBias = 0.03;
  sun.shadow.radius = 1.7;
  const back = new THREE.DirectionalLight('#ffd1e8', 0.9);
  back.position.set(6, 5, -8);
  scene.add(sun, back, new THREE.HemisphereLight('#d6ecff', '#e0c9b0', 1.05));
  const room = new THREE.Mesh(new THREE.SphereGeometry(10, 32, 24), new THREE.ShaderMaterial({
    side: THREE.BackSide,
    vertexShader: 'varying vec3 d; void main() { d = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }',
    fragmentShader: `varying vec3 d; void main() { vec3 n = normalize(d);
      vec3 c = mix(vec3(.80, .92, 1.), vec3(.38, .66, 1.), smoothstep(0., .8, n.y)); c = mix(c, vec3(.35, .52, .46), smoothstep(.05, -.25, n.y));
      c += vec3(9., 8., 6.6) * smoothstep(.90, .955, dot(n, normalize(vec3(-.55, .62, .60)))) + vec3(1.6, 1.3, 1.5) * smoothstep(.75, .95, dot(n, normalize(vec3(.9, .35, .1))));
      gl_FragColor = vec4(c, 1.); }`,
  }));
  const maker = new THREE.PMREMGenerator(renderer);
  scene.environment = maker.fromScene(new THREE.Scene().add(room) as THREE.Scene, 0.03).texture;
  scene.environmentIntensity = 0.22;
  maker.dispose();
  room.geometry.dispose();
  room.material.dispose();
  return sun;
}

export function createScene(scene: THREE.Scene, renderer: THREE.WebGLRenderer) {
  const rng = createRng(11), time = { value: 0 };
  scene.fog = new THREE.Fog(HAZE, 24, 92);
  scene.background = new THREE.Color('#8ccdf0');

  const sun = light(scene, renderer);
  scene.add(paintSky(renderer));

  // Sea: turquoise by the islands, blue further out and into the haze. Its few lights are long and faint: the white rings belong to the bubbles.
  const beaches = { value: Array.from({ length: 4 }, () => new THREE.Vector3(0, 0, 0)) };
  const sea = new THREE.Mesh(new THREE.PlaneGeometry(280, 160), new THREE.ShaderMaterial({
    uniforms: { time, beaches },
    vertexShader: 'varying vec3 w; void main() { vec4 p = modelMatrix * vec4(position, 1.); w = p.xyz; gl_Position = projectionMatrix * viewMatrix * p; }',
    fragmentShader: `varying vec3 w; uniform float time; uniform vec3 beaches[4]; ${NOISE}
      void main() { vec2 p = w.xz; float near = 99., shade = 99.;
        for (int i = 0; i < 4; i++) if (beaches[i].z > 0.) { vec2 d = p - beaches[i].xy; near = min(near, length(d) - beaches[i].z); shade = min(shade, length(d - vec2(.45, -.5)) - beaches[i].z); }
        near += .07 * sin(p.x * 2.1 + time * .5) * sin(p.y * 2.7 - time * .4);
        float far = 14. - p.y, slow = noise(p * vec2(.16, .5) + vec2(time * .05, 0.));
        vec3 c = mix(vec3(.60, .92, .87), vec3(.36, .80, .88), smoothstep(0., 3., near)); c = mix(c, vec3(.27, .69, .86), smoothstep(3., 17., near));
        c += (slow - .5) * .055;
        float glint = noise(p * vec2(.8, 4.2) + vec2(time * .22, time * .12));
        c += vec3(.5, .42, .36) * smoothstep(.86, .95, glint) * .3 * (1. - smoothstep(18., 48., far));
        c *= mix(.86, 1., smoothstep(-.1, .75, shade));
        float wave = .13 + .07 * sin(time * 1.1);
        c = mix(c, vec3(.96, 1., .985), max((1. - smoothstep(wave, wave + .05, near)) * .92, (1. - smoothstep(.03, .07, abs(near - wave - .24 - .05 * sin(time * .8)))) * .4));
        c = mix(c, vec3(.60, .86, .93), smoothstep(26., 70., far)); c = mix(c, vec3(.87, .95, .955), smoothstep(62., 128., far));
        gl_FragColor = vec4(c, 1.);
      }`,
  }));
  sea.rotation.x = -Math.PI / 2;
  sea.position.set(0, SEA, -40);
  scene.add(sea);

  /** A hill with whatever grows on it, as one mesh. `plants`: across, towards us, size; the lean of a palm, or 0 for a round tree. */
  function headland(radius: number, tall: number, plants: readonly (readonly [number, number, number, number])[], tower?: readonly [number, number]): THREE.Mesh {
    const all = new THREE.Group(), ground = (x: number, z: number) => tall * Math.cos(Math.min(1, Math.hypot(x, z) / radius) * Math.PI / 2) ** 1.4;
    all.add(hill(radius, tall, rng, '#6fc06c', '#93d47c'));
    for (const [x, z, s, lean] of plants) { const t = lean ? palm(rng, lean) : bush(rng, 1); t.position.set(x, ground(x, z) - 0.08, z); t.scale.multiplyScalar(s); all.add(t); }
    if (tower) { const t = lighthouse(); t.position.set(tower[0], ground(...tower) - 0.15, tower[1]); all.add(t); for (const [x, s] of [[-1, 0.4], [0.95, 0.5], [0.3, 0.3]]) { const r = stone(rng, s, '#e3d8c8'); r.position.add(spot.set(tower[0] + x, ground(tower[0] + x, tower[1] + 0.6), tower[1] + 0.6)); all.add(r); } }
    const out = bake(all, TOY);
    out.castShadow = out.receiveShadow = false;
    scene.add(out);
    return out;
  }
  const left = headland(5.6, 2.6, [[-0.9, 1.4, 1.2, -0.7], [0.4, 2.4, 0.95, 0.8], [1.0, 0.3, 0.75, 0], [2.2, 0.6, 0.6, 0], [3.5, 1.6, 0.42, 0]]);
  const right = headland(4.6, 1.5, [[-2.6, 1.6, 0.5, 0], [-1.9, 0.2, 0.75, 0], [2.4, 1.6, 1.05, 0.7]], [0, 0.6]);
  const boats = ['#ffa489', '#ffd977'].map((c) => boat(c)), balloons = [LANE_COLORS[0], '#ff9f8e'].map((c) => balloon(c));
  for (const m of [...boats, ...balloons]) { m.castShadow = m.receiveShadow = false; scene.add(m); }
  const homes = new Map<THREE.Object3D, THREE.Vector3>();

  /** One island per player, one mesh each. */
  const home = new THREE.Group();
  scene.add(home);
  let lanes = 1;
  function setLanes(n: number) {
    lanes = n;
    home.traverse((o) => { if (o instanceof THREE.Mesh) { o.geometry.dispose(); if (o.material !== TOY) o.material.dispose(); } });
    home.clear();
    // No wider than needed: the fewer players, the finer their shadows.
    const wide = laneX(n - 1, n) + 4.2;
    Object.assign(sun.shadow.camera, { left: -wide, right: wide, top: 6.5, bottom: -3.5, near: 4, far: 27 }).updateProjectionMatrix();
    const rng = createRng(5);
    beaches.value.forEach((b, i) => (i < n ? b.set(laneX(i, n), 0, BEACH) : b.set(0, 0, 0)));
    for (let lane = 0; lane < n; lane++) { const i = island(rng, LANE_COLORS[lane]); i.position.x = laneX(lane, n); home.add(i);
      const sign = new THREE.Mesh(new THREE.PlaneGeometry(SIGN.size, SIGN.size), new THREE.MeshLambertMaterial({ map: badgeTexture(lane), transparent: true, depthWrite: false }));
      sign.position.copy(SIGN.at).add(spot.set(0, Math.sin(SIGN.back), Math.cos(SIGN.back)).multiplyScalar(0.061));
      sign.rotation.x = -SIGN.back;
      i.add(sign);
    }
  }

  /** The camera stands `away`: put the far things where they belong on the screen. */
  function stage(away: number, aspect: number) {
    const { left: l, right: r, boats: b, balloons: a } = STAGE[lanes - 1], half = Math.tan((CAMERA.fov * Math.PI) / 360), down = Math.atan((CAMERA.y - CAMERA.look) / away);
    const put = (o: THREE.Object3D, across: number, z: number, y: number) => { o.position.set(across * half * Math.max(1.3, aspect) * (away - z), y, z); homes.set(o, o.position.clone()); };
    const sky = (up: number, z: number) => CAMERA.y + (away - z) * Math.tan(Math.atan(up * half) - down);
    put(left, l, -23, SEA + 0.3);
    put(right, r, -20, SEA + 0.3);
    put(boats[0], b[0], -13, SEA + 0.3);
    put(boats[1], b[1], -33, SEA + 0.3);
    put(balloons[0], a[0][0], -34, sky(a[0][1], -34));
    put(balloons[1], a[1][0], -52, sky(a[1][1], -52));
  }

  return {
    setLanes, stage, sun,
    update(dt: number) {
      const t = (time.value += dt);
      boats.forEach((b, i) => { const at = homes.get(b); if (!at) return; b.rotation.z = Math.sin(t * 0.9 + i * 2) * 0.035; b.position.x = at.x + Math.sin(t * 0.07 + i * 2) * 0.7; b.position.y = at.y + Math.sin(t * 1.1 + i) * 0.03; });
      balloons.forEach((b, i) => { const at = homes.get(b); if (!at) return; b.position.y = at.y + Math.sin(t * 0.35 + i * 2) * 0.35; b.rotation.y = t * 0.07 + i; });
    },
  };
}
