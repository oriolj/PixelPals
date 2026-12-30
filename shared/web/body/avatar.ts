/**
 * A toy person drawn from a Look and moved by a Pose: everybody who stands in front of the camera gets their own.
 * A soft vinyl doll in cloth: limbs that bend (limb.ts), a face painted on the head (painted.ts). Units: torsos (see puppet.ts), facing +z.
 * What never moves apart is one mesh (head, trunk, all four limbs): about 13 draw calls per person.
 * While the camera is still finding out what somebody looks like they are a mystery: a pearly body with clothes in orbit.
 */
import * as THREE from 'three';
import { badgeTexture } from './badges.ts';
import { bake } from './bake.ts';
import type { JointName } from './contract.ts';
import type { Face } from './face.ts';
import { Spring, type Head } from './head.ts';
import { Limbs, type Sleeve } from './limb.ts';
import type { Age, Look } from './look.ts';
import { JAW, paintFace, type PaintedFace } from './painted.ts';
import { LANE_COLORS } from './picture.ts';
import type { Point } from './puppet.ts';

type Joints = Record<JointName, Point>;
export interface Avatar {
  object: THREE.Group;
  setLook(look: Look): void;
  /** Nobody knows yet what they look like: a pearly body, being dressed. Off: the last look given, also one given meanwhile. */
  setMystery(on: boolean): void;
  /** The head as a balloon: 1 as always, more is bigger, 0 is none. Until it is said again. */ setHead(size: number): void;
  /** Still being dressed, perhaps in its first clothes already: shirts and buttons fly round it. */
  setBusy(on: boolean): void;
  /** `joy` 0..1 opens the smile when the player's own face is not known. `x`: where the lane's middle is. */
  update(joints: Joints, x: number, joy: number, dt: number, head?: Head | null, face?: Face | null, fists?: { left: number | null; right: number | null }): void;
  /** Where the hand is in space, for things to hold. */
  hand(side: 'left' | 'right'): THREE.Object3D;
}

const Y = new THREE.Vector3(0, 1, 0), Z = new THREE.Vector3(0, 0, 1), dummy = new THREE.Object3D(), dummyColor = new THREE.Color(), along = new THREE.Vector3(), a = new THREE.Vector3(), b = new THREE.Vector3();
const { smoothstep, lerp } = THREE.MathUtils;
const NECK = 11; // how quick a head follows, per second (see Spring): calm, and still clearly the player's own

/**
 * Soft toy: the colour itself shines through a little at the edge that faces the sky (never grey, also not on black or dark skin),
 * and a warm light comes back from below. Baked meshes say for each part how matt it is. `jaw`: the chin follows the mouth.
 */
function soft(color: THREE.ColorRepresentation, more: THREE.MeshStandardMaterialParameters = {}, jaw?: { value: number }): THREE.MeshStandardMaterial {
  const m = new THREE.MeshStandardMaterial({ color, roughness: 0.75, shadowSide: THREE.FrontSide, ...more }), own = !!more.vertexColors;
  m.customProgramCacheKey = () => `soft ${own} ${!!jaw}`;
  m.onBeforeCompile = (s) => {
    if (own) {
      s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute float rough; varying float vRough;').replace('#include <begin_vertex>', '#include <begin_vertex>\n  vRough = rough;');
      s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying float vRough;').replace('#include <roughnessmap_fragment>', 'float roughnessFactor = vRough;');
    }
    if (jaw) {
      s.uniforms.jaw = jaw;
      s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nuniform float jaw;').replace('#include <begin_vertex>', JAW);
    }
    s.fragmentShader = s.fragmentShader.replace('#include <emissivemap_fragment>',
      `#include <emissivemap_fragment>
      float edge = pow(1. - max(dot(normal, normalize(vViewPosition)), 0.), 3.);
      totalEmissiveRadiance += diffuseColor.rgb * (edge * (.2 + .55 * smoothstep(-.4, .9, normal.y)) + vec3(.16, .1, .06) * max(-normal.y, 0.));`);
  };
  return m;
}
/** Mother-of-pearl, the lane's colour towards the edges, with a band of light that keeps running up the body. */
function pearl(color: THREE.ColorRepresentation, edge: THREE.Color, glow: { value: number }, more: THREE.MeshStandardMaterialParameters = {}): THREE.MeshStandardMaterial {
  const m = new THREE.MeshStandardMaterial({ color, roughness: 0.32, ...more });
  m.onBeforeCompile = (s) => {
    s.uniforms.glow = glow;
    s.uniforms.edge = { value: edge };
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nuniform float glow;\nuniform vec3 edge;').replace('#include <emissivemap_fragment>',
      `#include <emissivemap_fragment>
      float rim = 1. - max(dot(normal, normalize(vViewPosition)), 0.);
      vec3 sheen = .5 + .5 * cos(6.283 * (rim * .9 + normal.y * .25 + vec3(0., .33, .67)));
      float band = pow(.5 + .5 * sin(-vViewPosition.y * 2.4 - glow * 3.6), 12.);
      diffuseColor.rgb = mix(diffuseColor.rgb, edge, smoothstep(.25, .95, rim) * .8);
      totalEmissiveRadiance += sheen * (.06 + .2 * rim * rim) + edge * rim * rim * .25 + band * .28;`);
  };
  return m;
}
/** How matt things are. */
const SKIN = 0.55, HAIR = 0.62, WOOL = 0.95, SHOE = 0.5, SHINY = 0.28;
/** Only its colour and `rough` are used: baked. */
const paint = (color: THREE.ColorRepresentation, rough = 0.88) => { const m = new THREE.MeshBasicMaterial({ color }); m.userData.rough = rough; return m; };
const mix = (from: THREE.ColorRepresentation, to: THREE.ColorRepresentation, by: number) => new THREE.Color(from).lerp(new THREE.Color(to), by);
/** How light a colour looks, 0..1. */
const lightness = (color: THREE.ColorRepresentation) => { const c = new THREE.Color(color).convertLinearToSRGB(); return c.r * 0.3 + c.g * 0.59 + c.b * 0.11; };
/** The colour of a seam or a fold: darker than the cloth, but lighter on dark cloth, where darker is invisible. */
const seam = (color: string, by = 0.2) => (lightness(color) < 0.4 ? mix(color, '#ffffff', by * 0.45) : mix(color, '#000000', by));
/** Flecks and stripes: lighter, unless that is white already. */
const lighter = (color: string, by: number) => (lightness(color) > 0.8 ? mix(color, '#000000', by) : mix(color, '#ffffff', by));
const ball = (detail = 14) => new THREE.SphereGeometry(1, detail + 6, detail);
const spline = (points: [number, number][]) => new THREE.SplineCurve(points.map(([r, y]) => new THREE.Vector2(r, y))).getPoints(points.length * 4);
const lathe = (points: [number, number][], segments = 30) => new THREE.LatheGeometry(spline(points), segments);

type Tint = (u: number, v: number) => THREE.Color;
/** A bent sheet: `spot` says where each point of the unit square goes (u to the right and v up, seen from outside: shadows need it). `tint` colours it, `crisp` in little squares (a pattern) instead of flowing. */
function sheet(nu: number, nv: number, spot: (u: number, v: number) => [number, number, number], tint?: Tint, crisp = false): THREE.BufferGeometry {
  const spots: number[] = [], index: number[] = [], colors: number[] = [];
  for (let i = 0; i <= nv; i++) for (let j = 0; j <= nu; j++) {
    spots.push(...spot(j / nu, i / nv));
    if (tint && !crisp) colors.push(...tint(j / nu, i / nv).toArray());
    if (i < nv && j < nu) { const n = i * (nu + 1) + j; index.push(n, n + 1, n + nu + 1, n + 1, n + nu + 2, n + nu + 1); }
  }
  let g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(spots, 3));
  g.setIndex(index);
  g.computeVertexNormals();
  const { position: p, normal: n } = g.attributes;
  for (let i = 0; i <= nv; i++) { // a ring that closes: no seam in the light
    const j = i * (nu + 1), k = j + nu;
    if (Math.hypot(p.getX(j) - p.getX(k), p.getY(j) - p.getY(k), p.getZ(j) - p.getZ(k)) > 1e-4) continue;
    a.fromBufferAttribute(n, j).add(b.fromBufferAttribute(n, k)).normalize();
    n.setXYZ(j, a.x, a.y, a.z);
    n.setXYZ(k, a.x, a.y, a.z);
  }
  if (tint && crisp) {
    g = g.toNonIndexed();
    for (let i = 0; i < nv; i++) for (let j = 0; j < nu; j++) { const c = tint((j + 0.5) / nu, (i + 0.5) / nv).toArray(); for (let k = 0; k < 6; k++) colors.push(...c); }
  }
  if (tint) g.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  return g;
}
/** From 0 at an edge up to 1, round like a pillow's. */
const round = (t: number) => { const e = Math.min(1, Math.max(0, t)); return Math.sqrt(e * (2 - e)); };

/** Outlines: the shoulders' slope up to the neck (radius, height), and how thick limbs are along the way (see limb.ts). */
const SHOULDERS: [number, number][] = [[0.392, 0.82], [0.372, 0.95], [0.285, 1.05], [0.19, 1.1], [0.11, 1.14]];
const ARM: [number, number][] = [[0, 0.07], [0.5, 0.125], [1, 0.15], [1.3, 0.146], [2, 0.126], [2.5, 0.114], [3, 0.1]];
const LEG: [number, number][] = [[0, 0.1], [0.6, 0.165], [1.1, 0.184], [1.5, 0.172], [2, 0.158], [2.5, 0.148], [3, 0.14]];

/** The head: a ball with full cheeks and a small chin, one surface, so that no seam shows on the face. */
function skull(x: number, y: number, z: number): [number, number, number] {
  const jaw = 0.12 * Math.exp(-(((y + 0.62) / 0.3) ** 2));
  return [x * (0.98 + jaw), y * (y < 0 ? 0.93 : 1), z * (0.95 + jaw * 0.5)];
}
/** A grown-up's head is a child's that got longer: narrower, with more chin. Bends a finished mesh, or one point. */
const grownX = (y: number) => 0.875 - 0.075 * smoothstep(-y, 0.1, 0.9), grownY = (y: number) => (y < 0 ? y - 0.2 * Math.min(1.1, -y) ** 1.5 : y * 1.03);
/** How far a head is on its way from a small child's (0) to a grown-up's (1), and its size. */
const GROWN: Record<Age, number> = { little: 0, kid: 0.35, teen: 0.75, adult: 1 }, HEAD_SIZE: Record<Age, number> = { little: 0.64, kid: 0.61, teen: 0.57, adult: 0.55 };
function grow(g: THREE.BufferGeometry, by: number) {
  const { position: p, normal: n } = g.attributes;
  for (let i = 0; i < p.count; i++) {
    const y = p.getY(i), wide = lerp(1, grownX(y), by), tall = lerp(1, y < 0 ? 1 + 0.3 * Math.sqrt(Math.min(1.1, -y)) : 1.03, by);
    p.setXYZ(i, p.getX(i) * wide, lerp(y, grownY(y), by), p.getZ(i));
    a.set(n.getX(i) / wide, n.getY(i) / tall, n.getZ(i)).normalize();
    n.setXYZ(i, a.x, a.y, a.z);
  }
}
/** The head's surface at x, y as seen from the front. */
const faceSpot = (by: number) => (x: number, y: number) => {
  let h = y; // before it was made a grown-up's
  if (by) for (let i = 0; i < 8; i++) h -= (lerp(h, grownY(h), by) - y) / 1.15;
  const sy = Math.max(-0.99, h < 0 ? h / 0.93 : h), jaw = 0.12 * Math.exp(-(((sy + 0.62) / 0.3) ** 2)), sx = x / lerp(1, grownX(h), by) / (0.98 + jaw);
  return new THREE.Vector3(x, y, Math.sqrt(Math.max(0.01, 1 - sx * sx - sy * sy)) * (0.95 + jaw * 0.5));
};
/**
 * A skin over the head, for hair and beards. It covers what lies between two heights that depend on the direction:
 * `u` is 0 at the face, 1 at the back of the head. Its edge is thick and round, never a cut.
 * `half` is the same with a sign: which side. `from`, `to`: the part of the way round, in half turns from the face.
 */
type Edge = (u: number, half: number) => number;
function shell(thick: number, top: Edge, low: Edge, more: { puff?: (u: number, v: number, half: number) => number; from?: number; to?: number; hang?: boolean; tint?: Tint; fine?: number } = {}): THREE.BufferGeometry {
  const { puff = () => 0, from = -1, to = 1, hang = false, tint, fine = 64 } = more, whole = to - from >= 2;
  return sheet(fine, 22, (s, up) => {
    const v = 1 - up, half = lerp(from, to, s), turn = half * Math.PI, u = half > 1 ? 2 - half : Math.abs(half), above = top(u, half);
    const y = lerp(above, low(u, half), v), flat = Math.sqrt(Math.max(0, 1 - Math.min(1, Math.abs(y)) ** 2));
    // Under the ears hair hangs straight down instead of following the chin.
    const r = hang && y < -0.1 ? Math.max(flat, 0.94) : flat;
    const [x, h, z] = skull(Math.sin(turn) * r, Math.max(-1, y), Math.cos(turn) * r);
    const edge = round(Math.min(v * (above > 0.99 ? 99 : 1), 1 - v) * 7) * (whole ? 1 : round(Math.min(s, 1 - s) * 14));
    const out = 1 - 0.03 + (thick + 0.03) * edge + puff(u, v, half) * (whole ? 1 : edge);
    return [x * out, (y < -1 ? y : h) * (y > 0 ? out : 1), z * out];
  }, tint && ((s, up) => tint(s, 1 - up)));
}
/** Something round a neck: `edge` is its cut (radius, height), `near` 1 at the front ends, `gap` how far it is open there, in radians. */
function collar(cut: (near: number, turn: number) => [number, number][], gap = 0, tint?: Tint, crisp = false, around = 56): THREE.BufferGeometry {
  const steps = cut(0, 0).length * 3;
  return sheet(around, steps, (s, v) => {
    const turn = gap ? lerp(gap, 2 * Math.PI - gap, s) : (s + 0.5) * 2 * Math.PI, ahead = Math.min(turn % (2 * Math.PI), 2 * Math.PI - (turn % (2 * Math.PI)));
    const points = cut(Math.exp(-(((ahead - gap) / 0.45) ** 2)), turn), at = v * (points.length - 1), i = Math.min(points.length - 2, Math.floor(at)), t = at - i;
    // Catmull-Rom through the cut's points
    const [p0, p1, p2, p3] = [points[Math.max(0, i - 1)], points[i], points[i + 1], points[Math.min(points.length - 1, i + 2)]];
    const bend = (k: 0 | 1) => 0.5 * (2 * p1[k] + (p2[k] - p0[k]) * t + (2 * p0[k] - 5 * p1[k] + 4 * p2[k] - p3[k]) * t * t + (3 * p1[k] - p0[k] - 3 * p2[k] + p3[k]) * t * t * t);
    const r = bend(0);
    return [Math.sin(turn) * r, bend(1), Math.cos(turn) * r];
  }, tint, crisp);
}

/** What flies round somebody who is being dressed: little shirts, buttons and sparkles. */
const SWARM = [
  { count: 5, size: 0.22, colors: ['#ef6a5a', '#3f8fe0', '#f4c542', '#5bb97c', '#a06cd5'] },
  { count: 6, size: 0.12, colors: ['#ffffff', '#f08fb4', '#4fc3c9', '#ff9a3c', '#ffffff', '#8fd06a'] },
  { count: 12, size: 0.2, colors: ['#fff3b0', '#ffffff'] },
];
function shirtShape(): THREE.BufferGeometry {
  const s = new THREE.Shape(), half: [number, number][] = [[0.28, 0.85], [0.55, 0.75], [1, 0.3], [0.72, 0], [0.5, 0.18], [0.52, -0.85]];
  s.moveTo(-0.28, 0.85);
  s.quadraticCurveTo(0, 0.5, 0.28, 0.85);
  for (const [x, y] of half) s.lineTo(x, y);
  for (const [x, y] of half.reverse()) s.lineTo(-x, y);
  return new THREE.ExtrudeGeometry(s, { depth: 0.16, bevelSize: 0.08, bevelThickness: 0.08, bevelSegments: 2, curveSegments: 6 }).center();
}
function buttonShape(): THREE.BufferGeometry {
  const s = new THREE.Shape().absarc(0, 0, 1, 0, 2 * Math.PI, false);
  for (const [x, y] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) s.holes.push(new THREE.Path().absarc(x * 0.3, y * 0.3, 0.17, 0, 2 * Math.PI, true));
  return new THREE.ExtrudeGeometry(s, { depth: 0.2, bevelSize: 0.1, bevelThickness: 0.1, bevelSegments: 2, curveSegments: 10 }).center();
}
function sparkleShape(): THREE.BufferGeometry {
  const s = new THREE.Shape().moveTo(0, 1);
  for (const [x, y] of [[1, 0], [0, -1], [-1, 0], [0, 1]]) s.quadraticCurveTo(0, 0, x, y);
  return new THREE.ExtrudeGeometry(s, { depth: 0.1, bevelEnabled: false, curveSegments: 5 }).center();
}

export function createAvatar(look: Look, seat: string): Avatar {
  const object = new THREE.Group();
  let limbs: Limbs | null = null;
  /** An arm starts inside the chest and a leg inside the hips, so they grow out of the clothes in every pose. */
  const bones = (['Arm', 'Leg'] as const).flatMap((kind) => (['left', 'right'] as const).map((s) => ({ kind, s, points: Array.from({ length: 4 }, () => new THREE.Vector3()) })));
  const hands = { left: new THREE.Group(), right: new THREE.Group() };
  let feet: { mesh: THREE.Object3D; at: JointName }[] = [];
  let torso = new THREE.Group(), head = new THREE.Group(), neck = new THREE.Mesh(), wrap: THREE.Group | null = null, skirt: THREE.Mesh | null = null;
  let face: PaintedFace | null = null;
  const swarm = new THREE.Group();
  let R = 0.5, lift = 0, blinkIn = 2, looked = 0, worn = look, mystery = false, busy = false, crowd = 0, balloon = 1;
  const grip = { left: new Spring(), right: new Spring() };
  const mood = { left: new Spring(), right: new Spring(), mouth: new Spring(), smile: new Spring(), brows: new Spring() };
  const sway: Record<keyof Head, Spring> = { turn: new Spring(), nod: new Spring(), tilt: new Spring(), x: new Spring(), y: new Spring() };
  const at = {} as Record<JointName, THREE.Vector3>, glow = { value: 0 };

  function mesh(g: THREE.BufferGeometry, m: THREE.Material, parent: THREE.Object3D, x = 0, y = 0, z = 0, sx = 1, sy = sx, sz = sx): THREE.Mesh {
    const o = new THREE.Mesh(g, m);
    o.position.set(x, y, z);
    o.scale.set(sx, sy, sz);
    o.castShadow = o.receiveShadow = true;
    parent.add(o);
    return o;
  }

  function clear() {
    object.remove(swarm);
    object.traverse((o) => {
      if (!(o instanceof THREE.Mesh)) return;
      o.geometry.dispose();
      (o.material as THREE.Material).dispose(); // not the badge's picture: that is everybody's
    });
    object.clear();
    for (const h of Object.values(hands)) h.clear();
    limbs = face = null; feet = []; skirt = wrap = null;
    torso = new THREE.Group(); head = new THREE.Group();
  }

  function finish() {
    object.add(torso, head, swarm);
    looked = 1;
  }
  function drawHand(s: 'left' | 'right', color: THREE.ColorRepresentation, m: THREE.Material) {
    const out = s === 'left' ? -1 : 1;
    /** Open: long fingers spread like a fan and a thumb to the side. A fist: a round knot with the fingers rolled up in front and the thumb over them. */
    const shape = (closed: boolean) => {
      const hand = new THREE.Group(), flesh = paint(color, SKIN), at = (o: THREE.Mesh, turn: number) => { o.rotation.z = turn; };
      if (closed) mesh(ball(12), flesh, hand, 0, 0.095, -0.005, 0.15, 0.145, 0.125); else mesh(ball(12), flesh, hand, 0, 0.075, 0, 0.142, 0.15, 0.088);
      for (let f = 0; f < 4; f++) {
        const k = f - 1.5, tall = 1 - Math.abs(f - (s === 'left' ? 1.3 : 1.7)) * 0.1;
        if (closed) mesh(ball(10), flesh, hand, k * 0.068, 0.125 - Math.abs(k) * 0.008, 0.088, 0.043, 0.082, 0.062);
        else at(mesh(ball(10), flesh, hand, k * 0.084, 0.17 + 0.105 * tall, 0.005, 0.044, 0.125 * tall, 0.05), -k * 0.19);
      }
      if (closed) at(mesh(ball(10), flesh, hand, -out * 0.045, 0.04, 0.135, 0.046, 0.105, 0.045), out * 1.25); else at(mesh(ball(10), flesh, hand, -out * 0.165, 0.105, 0.02, 0.047, 0.115, 0.052), out * 0.85);
      return bake(hand, m);
    };
    const open = shape(false), fist = shape(true), { morphAttributes } = open.geometry;
    for (const name of ['position', 'normal'] as const) morphAttributes[name] = [fist.geometry.attributes[name]];
    open.updateMorphTargets();
    fist.geometry.dispose();
    hands[s].add(open);
    object.add(hands[s]);
  }
  function drawFoot(s: 'left' | 'right', foot: THREE.Group, m: THREE.Material) {
    const boot = bake(foot, m);
    object.add(boot);
    feet.push({ mesh: boot, at: `${s}Foot` });
  }

  /** The same body while nobody knows who it is. */
  function drawMystery() {
    clear();
    const lane = new THREE.Color(seat), tint = mix(seat, '#ffffff', 0.78), body = pearl('#ffffff', lane, glow, { vertexColors: true });
    const tube = (cut: [number, number][]): Sleeve[] => [{ cut, color: tint, smooth: 26 }], arm = tube(ARM), leg = tube(LEG);
    limbs = new Limbs(bones.map((b) => ({ points: b.points, sleeves: b.kind === 'Arm' ? arm : leg })), body);
    object.add(limbs.mesh);
    for (const s of ['left', 'right'] as const) {
      drawHand(s, tint, body);
      const foot = new THREE.Group();
      mesh(ball(), paint(tint), foot, 0, -0.03, 0.08, 0.165, 0.12, 0.25);
      drawFoot(s, foot, body);
    }
    const trunk = new THREE.Group(), all = new THREE.Group(), ovum = new THREE.SphereGeometry(1, 48, 36), p = ovum.attributes.position;
    mesh(lathe([[0.01, -0.3], [0.25, -0.29], [0.4, -0.2], [0.405, -0.06], [0.36, 0.25], [0.355, 0.6], ...SHOULDERS]), paint(tint), trunk, 0, 0, 0, 1, 1, 0.74);
    torso.add(bake(trunk, body));
    sew((u, v) => a.set((u - 0.5) * 0.36, 0.42 + v * 0.36, 0.275 - (u - 0.5) ** 2 * 0.09 - Math.max(0, v - 0.6) * 0.03)); // which one am I, all the same
    neck = mesh(new THREE.CylinderGeometry(0.115, 0.13, 1, 18), pearl(tint, lane, glow), object);
    for (let i = 0; i < p.count; i++) p.setXYZ(i, ...skull(p.getX(i), p.getY(i), p.getZ(i)));
    ovum.computeVertexNormals();
    mesh(ovum, paint(tint), all);
    head.add(bake(all, body));
    R = 0.58; lift = 0;
    const dark = mix(seat, '#1a1626', 0.82);
    face = paintFace(faceSpot(0), { eye: dark, lips: dark, brow: dark, cheeks: dark }, { grown: 0, plain: true, mouthY: -0.45, eyeX: 0.35 });
    head.add(face.mesh);
    finish();
  }
  function drawSwarm() {
    for (const [i, kind] of SWARM.entries()) {
      const m = i === 2 ? new THREE.MeshBasicMaterial({ toneMapped: false }) : soft('#ffffff');
      const flock = new THREE.InstancedMesh([shirtShape, buttonShape, sparkleShape][i](), m, kind.count);
      for (let k = 0; k < kind.count; k++) flock.setColorAt(k, dummyColor.set(kind.colors[k % kind.colors.length]));
      flock.frustumCulled = false;
      swarm.add(flock);
    }
  }
  function fly(x: number, low: number, high: number) {
    const time = glow.value;
    swarm.children.forEach((child, i) => {
      const flock = child as THREE.InstancedMesh;
      const { count, size } = SWARM[i], way = i === 1 ? -1 : 1;
      for (let k = 0; k < count; k++) {
        const t = k / count, turn = way * time * (1.5 - i * 0.25) + t * 2 * Math.PI + i, up = (t * (i === 2 ? 3 : 2) + i * 0.31 + time * 0.11) % 1;
        const far = 0.9 + 0.12 * Math.sin(k * 2.4 + i);
        dummy.position.set(x + Math.cos(turn) * far, lerp(low, i === 2 ? high : high - 0.95, up), Math.sin(turn) * far * 0.8);
        // Born at the feet, gone over the head: they come and go as sparks, never with a jump.
        dummy.scale.setScalar(Math.max(0.001, size * crowd * smoothstep(up, 0, 0.12) * (1 - smoothstep(up, 0.88, 1)) * (i === 2 ? 0.55 + 0.45 * Math.sin(time * 7 + k * 1.9) : 1)));
        if (i === 2) dummy.rotation.set(0, 0, time * 1.2 + k);
        else dummy.rotation.set(Math.sin(time * 2 + k) * 0.35, Math.sin(time * 1.7 + k * 2) * 0.7, Math.sin(time * 2.3 + k) * 0.4);
        dummy.updateMatrix();
        flock.setMatrixAt(k, dummy.matrix);
      }
      flock.instanceMatrix.needsUpdate = true;
    });
  }

  function dress(l: Look) {
    clear();
    const matt = soft('#ffffff', { vertexColors: true, side: THREE.DoubleSide, roughness: 0.85 }), white = '#fbfbf7';
    const over = l.over !== 'none', outside = over ? l.overColor : l.top; // the sleeves are the jacket's
    const wide = l.build, long = l.sleeves === 'long', pushed = l.sleeves === 'up' || (over && !long), sweater = !over && l.topStyle === 'sweater', covered = l.trousers === 'long' && !l.skirt;
    const cloth = new THREE.Color(outside), skin = new THREE.Color(l.skin), cuff = new THREE.Color(seam(outside, sweater ? 0.16 : 0.22)), legs = new THREE.Color(l.bottom), sock = new THREE.Color(white), mine = new THREE.Color(seat), wool = sweater ? WOOL : 0.88;
    /** A band that lies on the limb, with a round edge at both ends. */
    const band = (from: number, to: number, r: number, thick: number, color: THREE.Color, rough = 0.6): Sleeve => ({ cut: [[from, r - 0.01], [from, r + thick * 0.7], [lerp(from, to, 0.25), r + thick], [lerp(from, to, 0.75), r + thick], [to, r + thick * 0.7], [to, r - 0.01]], color, rough, smooth: 9 });
    const fat = 0.6 + wide * 0.4, arm = ARM.map(([t, r]) => [t, r * fat] as [number, number]), leg = LEG.map(([t, r]) => [t, r * (0.5 + wide * 0.5)] as [number, number]), thigh = 0.18 * (0.5 + wide * 0.5);
    /** Cloth lies in soft folds where a limb bends, and above the cuff. */
    const folds = (at: number, deep: number) => (t: number, angle: number) => deep * Math.exp(-(((t - at) / 0.2) ** 2)) * Math.sin(t * 46 + Math.sin(angle + at) * 1.4);
    const sleeves: Sleeve[] = long
      ? [{ cut: [...arm.slice(0, -1), [2.86, 0.112 * fat], [2.93, 0.118 * fat], [2.95, 0.1 * fat], [2.9, 0.085 * fat]], color: cloth, rough: wool, smooth: 40, fold: (t, w) => folds(2, 0.0065)(t, w) + folds(2.72, 0.0045)(t, w) }, band(2.86, 2.97, 0.106 * fat, 0.014, cuff, wool)]
      : pushed ? [{ cut: [[1.9, 0.115 * fat], [2.2, 0.118 * fat], [2.5, 0.11 * fat], [3, 0.1 * fat]], color: skin, rough: SKIN }, // pushed up, in thick folds
        { cut: [...arm.slice(0, 5), [2.2, 0.142 * fat], [2.34, 0.15 * fat], [2.4, 0.142 * fat], [2.4, 0.115 * fat], [2.3, 0.1 * fat]], color: cloth, rough: wool, smooth: 44, fold: (t, w) => 0.011 * smoothstep(t, 1.6, 2.1) * (1 - smoothstep(t, 2.3, 2.4)) * Math.sin(t * 40 + Math.sin(w) * 1.2) }, band(2.31, 2.42, 0.142 * fat, 0.014, cuff, wool)]
      : [{ cut: [[1.35, 0.118 * fat], [1.7, 0.118 * fat], ...arm.slice(4)], color: skin, rough: SKIN },
        { cut: [...arm.slice(0, 3), [1.3, 0.162 * fat], [1.6, 0.171 * fat], [1.655, 0.172 * fat], [1.665, 0.16 * fat], [1.6, 0.15 * fat], [1.4, 0.13 * fat]], color: cloth, rough: wool, smooth: 24, fold: folds(1.35, 0.003) }, band(1.585, 1.63, 0.171 * fat, 0.006, cuff, wool)];
    sleeves.push(band(long ? 2.6 : 2.74, long ? 2.73 : 2.87, (long ? 0.11 : 0.1) * fat, 0.022, mine, 0.4)); // whose is it: the lane's colour
    const trousers: Sleeve[] = covered
      ? [{ cut: [...leg.slice(0, -1), [2.8, 0.147 * fat], [2.87, 0.15 * fat], [2.88, 0.13 * fat]], color: legs, smooth: 40, fold: (t, w) => folds(2, 0.006)(t, w) + folds(2.7, 0.005)(t, w) }, band(2.77, 2.9, 0.146 * fat, 0.014, new THREE.Color(mix(l.bottom, '#ffffff', 0.18)))]
      : [{ cut: [...(l.skirt ? leg.slice(0, 4) : [[1.4, 0.15 * fat]] as [number, number][]), [2, 0.142 * fat], [2.35, 0.132 * fat], [3, 0.108 * fat]], color: skin, rough: SKIN }, { cut: [[2.63, 0.122 * fat], [2.64, 0.139 * fat], [2.7, 0.134 * fat], [3, 0.125 * fat]], color: sock, rough: WOOL }];
    if (!covered && !l.skirt) trousers.push({ cut: [...leg.slice(0, 2), [1.25, thigh * 1.08], [1.7, thigh * 1.2], [1.8, thigh * 1.21], [1.815, thigh * 1.12], [1.7, thigh], [1.4, thigh * 0.8]], color: legs, smooth: 26, fold: folds(1.4, 0.004) }, band(1.73, 1.785, thigh * 1.19, 0.007, new THREE.Color(seam(l.bottom))));
    limbs = new Limbs(bones.map((b) => ({ points: b.points, sleeves: b.kind === 'Arm' ? sleeves : trousers })), soft('#ffffff', { vertexColors: true }));
    object.add(limbs.mesh);
    for (const s of ['left', 'right'] as const) {
      drawHand(s, l.skin, matt);
      const foot = new THREE.Group(), shoe = paint(l.shoes, SHOE), rubber = mix(l.shoes, '#ffffff', 0.8), sole = paint(rubber, SHOE), lace = paint(seam(l.shoes, 0.3)), out = s === 'left' ? -1 : 1;
      mesh(ball(16), shoe, foot, 0, -0.015, 0.115, 0.185, 0.13, 0.255);
      mesh(ball(12), shoe, foot, 0, 0.045, -0.02, 0.158, 0.14, 0.15);
      mesh(new THREE.TorusGeometry(0.115, 0.034, 8, 24), paint(seam(l.shoes, 0.14), SHOE), foot, 0, 0.125, -0.02).rotation.x = Math.PI / 2 - 0.1; // where the foot goes in
      // The sole is as wide as the shoe and rolls up into it, broader at the toes.
      mesh(sheet(36, 9, (u, v) => {
        const turn = u * 2 * Math.PI, z = Math.cos(turn), [r, y] = [[0, -0.17], [0.86, -0.17], [0.97, -0.162], [1.02, -0.135], [1.025, -0.105], [1.02, -0.075], [0.98, -0.062], [0.9, -0.06], [0.5, -0.05], [0, -0.05]][Math.round(v * 9)];
        return [Math.sin(turn) * r * (0.178 + z * 0.02) + out * 0.008, y, 0.095 + z * r * 0.275];
      }), sole, foot);
      mesh(sheet(20, 6, (u, v) => { const turn = lerp(-1.15, 1.15, u), h = lerp(-0.07, 0.035, v), r = 1.035 - 0.03 * v; return [Math.sin(turn) * 0.187 * r * Math.sqrt(1 - (h / 0.15) ** 2), h - 0.015, 0.115 + Math.cos(turn) * 0.258 * r * Math.sqrt(1 - (h / 0.15) ** 2)]; }), sole, foot); // the toe cap
      for (const z of [0.14, 0.2]) mesh(new THREE.CapsuleGeometry(0.014, 0.115, 3, 6), lace, foot, 0, 0.114 - (z - 0.14) * 0.4, z).rotation.z = Math.PI / 2;
      drawFoot(s, foot, matt);
    }
    drawTrunk(l, matt, wide, thigh);
    const shade = mix(l.skin, '#5a1a10', 0.3), throat = new THREE.Group(), neckWide = lerp(0.112, 0.135, GROWN[l.age]);
    mesh(sheet(20, 8, (u, v) => { const t = u * 2 * Math.PI, r = neckWide + 0.03 * (1 - v) ** 3; return [Math.sin(t) * r, v - 0.5, Math.cos(t) * r]; }, (_, v) => new THREE.Color().lerpColors(skin, shade, smoothstep(v, 0.35, 0.8))), paint('#ffffff', SKIN), throat);
    neck = bake(throat, soft('#ffffff', { vertexColors: true })); // the chin keeps the sun off it
    object.add(neck);
    if (l.neck !== 'none') drawNeckwear(l, matt);
    R = HEAD_SIZE[l.age];
    lift = lerp(-0.01, 0.055, GROWN[l.age]) + (l.neck !== 'none' ? 0.05 : l.over === 'jacket' || /zip|shirt/.test(l.topStyle) ? 0.03 : 0);
    drawHead(l);
    finish();
  }

  /** The lane's badge, on a small sheet that follows the chest: `where` for each point of it. */
  function sew(where: (u: number, v: number) => THREE.Vector3) {
    const n = 10, spots: number[] = [], uv: number[] = [], index: number[] = [], g = new THREE.BufferGeometry();
    for (let i = 0; i <= n; i++) for (let j = 0; j <= n; j++) {
      spots.push(...where(j / n, i / n).toArray());
      uv.push(j / n, i / n);
      if (i < n && j < n) { const k = i * (n + 1) + j; index.push(k, k + 1, k + n + 1, k + 1, k + n + 2, k + n + 1); }
    }
    g.setAttribute('position', new THREE.Float32BufferAttribute(spots, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    g.setIndex(index);
    g.computeVertexNormals();
    const badge = mesh(g, new THREE.MeshStandardMaterial({ map: badgeTexture(Math.max(0, LANE_COLORS.indexOf(seat))), roughness: 0.4, alphaTest: 0.5, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1 }), torso);
    badge.castShadow = false;
  }

  /** The trunk, from the hips (0) to the shoulders (1). The hem is wider than the hips, so nothing pokes out of it. */
  function drawTrunk(l: Look, matt: THREE.Material, wide: number, leg: number) {
    const trunk = new THREE.Group(), cloth = paint(l.top), line = seam(l.top), trim = paint(line), hips = (0.225 + leg) / Math.min(1, wide);
    const over = l.over !== 'none', style = !over ? l.topStyle : l.topStyle === 'shirt' ? 'shirt' : 'tee'; // under a jacket only a neckline shows
    const cut: [number, number][] = [[0.02, -0.2], [hips * 0.9, -0.2], [hips, -0.17], [hips * 0.99, 0], [0.352, 0.3], [0.365, 0.6], ...SHOULDERS];
    const side = spline(cut).slice(9), deep = 0.74 * wide;
    mesh(lathe(cut), cloth, trunk, 0, 0, 0, wide, 1, deep);
    mesh(ball(), paint(l.bottom), trunk, 0, -0.13, 0, (0.2 + leg * 0.9) * wide, 0.19, 0.25 * wide);

    /** The spot on the chest at x, y, and which way it looks. */
    const spot = new THREE.Vector3(), out = new THREE.Vector3();
    function front(x: number, y: number) {
      let i = 1;
      while (i < side.length - 1 && side[i].y < y) i++;
      const p = side[i - 1], q = side[i], r = lerp(p.x, q.x, Math.min(1, Math.max(0, (y - p.y) / (q.y - p.y)))), t = Math.max(-0.97, Math.min(0.97, x / wide / r));
      spot.set(t * r * wide, y, Math.sqrt(1 - t * t) * r * deep);
      out.set(spot.x / wide ** 2, -(r * (q.x - p.x)) / (q.y - p.y), spot.z / deep ** 2).normalize();
    }
    /** A flat piece sewn on to the front: a pocket, a zip, a strip. */
    const patch = (map: (u: number, v: number) => [number, number], thick: number, nu: number, nv: number, tint?: Tint, crisp?: boolean) => sheet(nu, nv, (u, v) => {
      front(...map(u, v));
      out.multiplyScalar(-0.012 + (thick + 0.012) * round(Math.min(u, 1 - u) * nu) * round(Math.min(v, 1 - v) * nv)).add(spot);
      return [out.x, out.y, out.z];
    }, tint, crisp);
    const strip = (x: number, half: number, low: number, high: number, thick: number) => patch((u, v) => [x + (u - 0.5) * 2 * half, lerp(low, high, v)], thick, 4, 26);
    const on = (g: THREE.BufferGeometry, m: THREE.Material, x: number, y: number, up: number, sx: number, sy = sx, sz = sx) => {
      front(x, y);
      const o = mesh(g, m, trunk, spot.x + out.x * up, spot.y + out.y * up, spot.z + out.z * up, sx, sy, sz);
      o.quaternion.setFromUnitVectors(Z, out);
      return o;
    };
    const ribs = (points: [number, number][], n: number, flat: number, ...at: [number, number, number, number, number, number]) => // knitted, in two tones, so that it shows on black too
      mesh(collar((_, turn) => points.map(([r, y]) => [r * (1 + 0.022 * Math.cos(turn * n)), y] as [number, number]), 0, (u) => mix(l.top, line, 0.5 + 0.5 * -Math.cos(u * 2 * Math.PI * n + Math.PI * n)), false, n * flat), paint('#ffffff'), trunk, ...at);
    const pale = lightness(l.top) > 0.6, metal = paint(pale ? '#7d8592' : '#c3c9d1', SHINY), teeth = paint(pale ? '#a4abb6' : mix(l.top, '#ffffff', 0.3)), low = l.skirt ? 0.03 : -0.17;

    /** A thick roll that grows towards the back, and its bag. */
    const hood = (cloth: THREE.Material, trim: THREE.Material, open = 0) => {
      mesh(sheet(40, 14, (u, v) => {
        const turn = lerp(open, 2 * Math.PI - open, u), back = 0.5 - 0.5 * Math.cos(turn), t = v * 2 * Math.PI, r = 0.165 + back * 0.05 + Math.cos(t) * (0.035 + back * 0.06);
        return [Math.sin(turn) * r * 1.12, 1.08 - back * 0.015 + Math.sin(t) * (0.04 + back * 0.055), Math.cos(turn) * r - back * 0.05];
      }), cloth, trunk);
      mesh(ball(), cloth, trunk, 0, 0.95, -0.27, 0.225, 0.2, 0.1).rotation.x = 0.15;
      mesh(ball(10), trim, trunk, 0, 1.13, -0.17, 0.13, 0.03, 0.09);
    };

    if (style === 'sweater') {
      ribs([[hips * 0.98, -0.21], [hips * 1.035, -0.19], [hips * 1.05, -0.12], [hips * 1.035, -0.05], [hips * 0.97, -0.03]], 34, 4, 0, 0, 0, wide, 1, deep);
      if (l.neck === 'none') ribs([[0.17, 1.02], [0.205, 1.05], [0.2, 1.12], [0.17, 1.15], [0.135, 1.12]], 20, 4, 0, 0, 0.01, 1, 1, 1);
    } else mesh(new THREE.TorusGeometry(hips * 0.985, 0.022, 8, 40), trim, trunk, 0, -0.165, 0, wide, deep, 1).rotation.x = Math.PI / 2;

    if (style === 'tee' || style === 'hoodie') mesh(new THREE.TorusGeometry(0.15, 0.036, 10, 26), trim, trunk, 0, 1.09, 0.01).rotation.x = Math.PI / 2 - 0.12;
    if (style === 'halfzip' || style === 'zip') {
      const end = style === 'zip' ? low : 0.6, buff = l.neck === 'buff', open = buff ? 0.62 : 0.36, high = buff ? -0.01 : l.neck === 'none' ? 0 : -0.1, tight = buff ? -0.05 : l.neck === 'none' ? 0 : 0.03; // round a buff, under a scarf
      const cutAt = (near: number): [number, number][] => [[0.225, 1.01], [0.222 + near * 0.02 - tight, 1.09], [0.215 + near * 0.045 - tight, 1.2 + high], ...(near > 0.9999
        ? [[0.25 - tight, 1.215 + high], [0.245 - tight, 1.2 + high], [0.225, 1.04]] // at the very front its two sides meet
        : [[0.2 + near * 0.045 - tight, 1.225 + high], [0.18 + near * 0.04 - tight, 1.2 + high], [0.17, 1.04]]) as [number, number][]];
      mesh(collar(cutAt, open, (u) => (l.neck !== 'scarf' && (u < 0.02 || u > 0.98) ? line : cloth.color), true), paint('#ffffff'), trunk, 0, 0, 0.005);
      mesh(collar((near) => [[0.2 + near * 0.015, 1.03], [0.214 + near * 0.015, 1.04], [0.2 + near * 0.015, 1.055]], open), trim, trunk, 0, 0, 0.005); // where the collar is sewn on
      mesh(strip(0, 0.028, end - 0.015, 1.03, 0.012), trim, trunk);
      mesh(strip(0, 0.011, end, 1.03, 0.022), teeth, trunk);
      on(ball(8), metal, 0, 0.99, 0.02, 0.026, 0.022, 0.018);
      on(new THREE.CapsuleGeometry(0.5, 1.6, 4, 10), metal, 0, 0.935, 0.032, 0.024, 0.034, 0.016);
      if (style === 'zip') for (const s of [-1, 1]) mesh(patch((u, v) => [s * (0.17 + v * 0.07) + (u - 0.5) * 0.03, 0.08 + v * 0.2], 0.012, 4, 10), trim, trunk);
    } else if (style === 'hoodie') {
      hood(cloth, trim);
      const pocket = (grow: number) => (u: number, v: number): [number, number] => [(u - 0.5) * 2 * (lerp(0.225, 0.135, Math.max(0, v - 0.35) / 0.65) + grow), lerp(0.02 - grow, 0.3 + grow, v)];
      mesh(patch(pocket(0.016), 0.012, 12, 12), trim, trunk);
      mesh(patch(pocket(0), 0.03, 12, 12), cloth, trunk);
      const cord = paint(lightness(l.top) > 0.7 ? '#8f98a6' : '#f4f1ea');
      for (const s of [-1, 1]) {
        mesh(patch((u, v) => [s * (0.1 - v * 0.02) + (u - 0.5) * 0.026, lerp(0.8, 1.05, v)], 0.022, 4, 10), cord, trunk);
        on(ball(8), cord, s * 0.1, 0.79, 0.012, 0.02, 0.035, 0.02);
      }
    } else if (style === 'shirt') {
      mesh(strip(0, 0.042, low, 1, 0.012), trim, trunk);
      mesh(strip(0, 0.036, low, 1, 0.017), cloth, trunk);
      const stud = paint(lightness(l.top) > 0.6 ? seam(l.top, 0.65) : '#f4f1ea');
      for (let i = 0; i < 5; i++) on(ball(8), stud, 0, 0.9 - i * 0.2, 0.018, 0.021, 0.021, 0.012);
      // The collar stands up inside, folds over, and ends in two points.
      mesh(collar((near) => [[0.235 + near * 0.035, 1.05 - near * 0.1], [0.215 + near * 0.015, 1.09 - near * 0.04], [0.187, 1.16], [0.16, 1.178], [0.145, 1.14], [0.14, 1.05]], 0.2, (u, v) => (v < 0.09 || u < 0.03 || u > 0.97 ? line : cloth.color), true), paint('#ffffff'), trunk, 0, 0, 0.01);
    }
    if (over) drawOver();
    if (l.neck === 'scarf') { // the end that hangs down
      const pale = lighter(l.neckColor, 0.4), own = new THREE.Color(l.neckColor);
      mesh(patch((u, v) => [-0.17 + 0.06 * v ** 3 + (u - 0.5) * 0.15, lerp(0.46, 1.06, v)], 0.05, 8, 24, (_, v) => ((v > 0.08 && v < 0.16) || (v > 0.24 && v < 0.32) ? pale : own), true), paint('#ffffff'), trunk);
      for (let i = 0; i < 5; i++) on(new THREE.CapsuleGeometry(0.012, 0.05, 3, 6), paint(pale), -0.17 + (i - 2) * 0.029, 0.445, 0.022, 1);
    }

    /** The open jacket: a second skin round the trunk with thick round edges, further apart towards the hem. */
    function drawOver() {
      const own = paint(l.overColor, WOOL), dark = seam(l.overColor), edge = paint(dark), white = paint('#ffffff', WOOL), hem = l.skirt ? -0.1 : -0.235, top = 1.075, buff = l.neck !== 'none';
      const gap = (y: number) => 0.33 + 0.3 * smoothstep(-y, -0.75, 0.25) + 0.16 * smoothstep(y, 0.86, 1.06);
      const skin = (turn: number, y: number, up: number): [number, number, number] => {
        const flat = Math.max(y, -0.17);
        front(0, flat);
        const r = spot.z / deep + 0.012 + up, slope = Math.max(0, out.y);
        return [Math.sin(turn) * r * wide, y + slope * up, Math.cos(turn) * r * deep];
      };
      const thick = 0.05;
      mesh(sheet(64, 34, (u, v) => {
        const y = lerp(hem, top, v), turn = lerp(gap(y), 2 * Math.PI - gap(y), u), fold = 0.007 * Math.sin(turn * 9 + y * 3) * (1 - smoothstep(y, -0.1, 0.5));
        return skin(turn, y, -0.02 + (thick + 0.02) * round(Math.min(u, 1 - u) * 24) * round(Math.min(v * 1.5, 1 - v) * 16) + fold);
      }, (_, v) => (v < 0.075 ? dark : own.color)), white, trunk);
      const teeth = paint(lightness(l.overColor) > 0.6 ? '#a4abb6' : mix(l.overColor, '#ffffff', 0.42), SHINY);
      for (const s of [-1, 1]) {
        const beside = (more: number, half: number, up: number) => sheet(4, 30, (u, v) => { const y = lerp(hem + 0.03, 1.03, v); return skin(s * (gap(y) + more) + (u - 0.5) * 2 * half, y, up + 0.012 * round(Math.min(u, 1 - u) * 4)); });
        mesh(beside(0.012, 0.024, thick * 0.55), teeth, trunk); // the two halves of the zip
        mesh(beside(0.085, 0.012, thick - 0.004), edge, trunk); // and its seam
        mesh(sheet(4, 10, (u, v) => skin(s * (0.86 + v * 0.16) + (u - 0.5) * 0.07, 0.04 + v * 0.22, thick - 0.004 + 0.012 * round(Math.min(u, 1 - u) * 4) * round(Math.min(v, 1 - v) * 10))), edge, trunk); // a pocket
      }
      if (l.over === 'hoodie') hood(own, edge, 0.5);
      else { // a collar that stands up and falls open, round a buff if there is one
        const open = 0.66, away = buff ? 0.05 : 0.015, high = buff ? 1.215 : 1.225;
        mesh(collar((near) => [[0.235, 1.0], [0.232 + away + near * 0.04, 1.08], [0.222 + away + near * 0.075, high - 0.02 - near * 0.03], [0.205 + away + near * 0.075, high + 0.008 - near * 0.03], [0.186 + away + near * 0.07, high - 0.02 - near * 0.03], [0.19 + away * 0.6, 1.04]], open, (u) => (u < 0.02 || u > 0.98 ? dark : own.color), true), white, trunk, 0, 0, 0.005);
      }
    }

    // The lane's animal on the chest: which one am I? Like a logo on one side when something runs down the middle.
    const logo = over || /zip|shirt/.test(style) || l.neck === 'scarf', size = over ? 0.21 : logo ? 0.27 : style === 'hoodie' ? 0.32 : 0.37, x = over ? 0.262 * wide : logo ? 0.185 * wide : 0, y = logo ? 0.68 : style === 'hoodie' ? 0.53 : 0.6;
    sew((u, v) => { front(x + (u - 0.5) * size, y + (v - 0.5) * size); return a.copy(spot).addScaledVector(out, over ? 0.07 : 0.016); });
    torso.add(bake(trunk, matt));

    if (l.skirt) {
      const g = lathe([[hips * 0.93, 0.02], [hips * 1.04, -0.12], [0.5, -0.42], [0.6, -0.7], [0.585, -0.73]], 72), p = g.attributes.position;
      for (let i = 0; i < p.count; i++) { // pleats, deeper towards the hem
        const fold = 1 + 0.05 * Math.cos(Math.atan2(p.getZ(i), p.getX(i)) * 12) * smoothstep(-p.getY(i), 0.1, 0.7);
        p.setXYZ(i, p.getX(i) * fold, p.getY(i), p.getZ(i) * fold);
      }
      g.computeVertexNormals();
      skirt = mesh(g, soft(l.bottom, { side: THREE.DoubleSide }), object, 0, 0, 0, wide, 1, 0.82 * wide);
    }
  }

  /** Round the neck, from the shoulders' height (0) up. It leans with the neck, so it is its own mesh. */
  function drawNeckwear(l: Look, matt: THREE.Material) {
    const g = new THREE.Group(), own = new THREE.Color(l.neckColor), pale = lighter(l.neckColor, l.neck === 'buff' ? 0.22 : 0.4), white = paint('#ffffff');
    if (l.neck === 'buff') { // soft folds, with lighter flecks
      const fold = (turn: number, k: number) => 0.008 * Math.sin(turn * 2 + k * 2.1) + 0.005 * Math.sin(turn * 5 + k);
      mesh(collar((_, t) => [[0.15, 0.035], [0.212 + fold(t, 0), 0.04], [0.23 + fold(t, 1), 0.085], [0.209 + fold(t, 2), 0.125 + fold(t, 1)], [0.226 + fold(t, 3), 0.17 + fold(t, 2)], [0.208 + fold(t, 4), 0.205 + fold(t, 3)], [0.212 + fold(t, 5), 0.24 + fold(t, 4)], [0.175, 0.268 + fold(t, 5)], [0.13, 0.25]],
        0, (u, v) => { const i = Math.floor(u * 72), j = Math.floor(v * 27); return (i + (j % 6 < 3 ? 0 : 3)) % 6 < 2 && j % 3 === 1 ? pale : own; }, true, 72), white, g);
    } else for (const [r, y, thick, lean] of [[0.185, 0.13, 0.085, 0.28], [0.165, 0.215, 0.07, -0.12]]) // wound round twice
      mesh(sheet(48, 12, (u, v) => {
        const turn = u * 2 * Math.PI, t = v * 2 * Math.PI, far = r + Math.cos(t) * thick * 0.75 + 0.006 * Math.sin(turn * 3);
        return [Math.sin(turn) * far, y - Math.cos(turn) * r * lean + Math.sin(t) * thick, Math.cos(turn) * far];
      }, (u) => (Math.floor(u * 48) % 8 < 2 ? pale : own), true), white, g);
    wrap = new THREE.Group();
    wrap.add(bake(g, matt));
    object.add(wrap);
  }

  /** Everything here is in head radii, then the whole head is scaled. */
  function drawHead(l: Look) {
    const all = new THREE.Group(), skin = paint(l.skin, SKIN), hair = paint(l.hair, HAIR), covered = l.hat !== 'none', bald = l.hairStyle === 'none' || l.hairStyle === 'sides';
    const browColor = mix(bald ? l.beardColor : l.hair, '#1c1210', 0.25), ovum = new THREE.SphereGeometry(1, 56, 42), p = ovum.attributes.position, tint: number[] = [];
    // Nothing on a toy is one flat colour: darker under the hat or the hair and under the chin. The rest of a goatee's jaw is shaved: a shadow without an edge.
    const bare = new THREE.Color(l.skin), shade = mix(l.skin, '#5a1a10', 0.38), shaved = mix(l.skin, l.beardColor, 0.5);
    for (let i = 0; i < p.count; i++) {
      const y = p.getY(i), u = Math.abs(Math.atan2(p.getX(i), p.getZ(i))) / Math.PI, top = lerp(-0.34, 0.06, smoothstep(u, 0.18, 0.42));
      dummyColor.copy(bare);
      if (l.beard === 'goatee') dummyColor.lerp(shaved, smoothstep(top - y, -0.04, 0.2) * (1 - smoothstep(u, 0.4, 0.5)));
      dummyColor.lerp(shade, Math.max(covered ? smoothstep(y, 0.08, 0.4) : bald ? 0 : 0.75 * smoothstep(y, 0.36, 0.66), 0.8 * smoothstep(-y, 0.72, 1)));
      tint.push(...dummyColor.toArray());
      p.setXYZ(i, ...skull(p.getX(i), y, p.getZ(i)));
    }
    ovum.computeVertexNormals();
    ovum.setAttribute('color', new THREE.Float32BufferAttribute(tint, 3));
    mesh(ovum, paint('#ffffff', SKIN), all);
    const dark = lightness(l.skin) < 0.35, blush = paint(mix(l.skin, dark ? '#a02a20' : '#e8413c', 0.2), SKIN), nose = paint(mix(l.skin, dark ? '#8a2a1c' : '#d8452f', 0.13), SKIN);
    mesh(ball(14), nose, all, 0, -0.17, 0.94, 0.11, 0.088, 0.09);
    if (l.hairStyle !== 'long') for (const s of [-1, 1]) {
      mesh(ball(12), skin, all, s * 0.97, -0.1, -0.02, 0.14, 0.2, 0.12);
      mesh(ball(10), blush, all, s * 0.99, -0.1, 0.05, 0.07, 0.11, 0.06);
    }
    const by = GROWN[l.age], mouthY = lerp(-0.45, grownY(-0.45), by);
    face = paintFace(faceSpot(by), {
      eye: new THREE.Color('#231a1f'), lips: mix(l.skin, '#7a1420', dark ? 0.6 : 0.72).lerp(dummyColor.set('#ff8a80'), dark ? 0.32 : 0),
      brow: Math.abs(lightness(browColor) - lightness(l.skin)) < 0.14 ? mix(browColor, '#000000', 0.7) : browColor, cheeks: mix(l.skin, dark ? '#d0402c' : '#ff5a50', dark ? 0.5 : 0.75),
    }, { grown: by, beard: l.beard === 'beard', mouthY, eyeX: 0.35 * lerp(1, grownX(0), by) });
    head.add(face.mesh);

    // Heights of the hair's edge: over the forehead, round the ear, down to the nape.
    const line = (front: number, ear: number, nape: number) => (u: number) => (u < 0.46 ? lerp(front, ear, smoothstep(u, 0.2, 0.46)) : lerp(ear, nape, smoothstep(u, 0.55, 0.8)));
    const crown = () => 1;
    if (l.hairStyle === 'sides') { // cropped close: the skin shines through where it ends
      const thin = mix(l.hair, l.skin, 0.4), full = mix(l.hair, l.skin, 0.06);
      mesh(shell(0.032, (u) => (u < 0.55 ? lerp(0.2, 0.52, smoothstep(u, 0.32, 0.5)) : lerp(0.52, 0.4, smoothstep(u, 0.55, 1))), (u) => (u < 0.42 ? lerp(0, -0.14, smoothstep(u, 0.32, 0.4)) : u < 0.52 ? lerp(-0.14, 0.11, smoothstep(u, 0.42, 0.48)) : lerp(0.11, -0.8, smoothstep(u, 0.53, 0.82))),
        { from: 0.32, to: 1.68, tint: (_, v) => new THREE.Color().lerpColors(thin, full, smoothstep(Math.min(v, (1 - v) * 1.4), 0.02, 0.32)) }), paint('#ffffff'), all);
    } else if (l.hairStyle === 'short') {
      // One cap of hair in broad locks, swept to one side over the forehead.
      const lock = (half: number, v: number) => { const k = half * 8.5 + 0.2 + (1 - v) * 1.3, t = (k - Math.floor(k)) * 2 - 1; return 1 - t * t; }, edge = line(covered ? 0.68 : 0.6, 0.02, -0.6);
      mesh(shell(covered ? 0.08 : 0.1, crown, (u, half) => edge(u) - (covered ? 0 : (0.05 + 0.1 * lock(half, 1)) * (1 - smoothstep(u, 0.2, 0.36)) - 0.12 * Math.exp(-(((half + 0.17) / 0.09) ** 2))),
        { puff: (u, v, half) => (covered ? 0 : 0.055 * lock(half, v) * smoothstep(v, 0.12, 0.6) + 0.07 * (1 - smoothstep(u, 0.1, 0.4)) * smoothstep(v, 0.3, 0.75)), fine: 110 }), hair, all);
    } else if (l.hairStyle === 'long') {
      // Parted on one side, falling past the cheeks in soft strands.
      mesh(shell(0.12, crown, (u, half) => lerp(covered ? 0.68 : lerp(0.84, 0.4, smoothstep(Math.abs(half + 0.09), 0, 0.2)), -1.32 - 0.05 * Math.sin(half * 21), smoothstep(u, 0.19, 0.3)),
        { puff: (u, v, half) => 0.1 * smoothstep(v, 0.45, 0.85) + 0.016 * Math.sin(half * 34 + v * 2.4) * smoothstep(v, 0.15, 0.5) - 0.05 * Math.exp(-(((half + 0.09) / 0.035) ** 2)) * (1 - smoothstep(u, 0.3, 0.6)), hang: true, fine: 100 }), hair, all);
    } else if (l.hairStyle === 'curly') {
      mesh(shell(0.12, crown, line(0.62, -0.05, -0.55)), paint(mix(l.hair, '#000000', 0.3), HAIR), all);
      for (let i = 0; i < 58; i++) {
        const y = 1 - (i / 57) * 1.5, r = Math.sqrt(Math.max(0, 1 - y * y)), turn = i * 2.39996, z = Math.sin(turn) * r, big = 0.28 + ((i * 7) % 5) * 0.024;
        if ((z > 0.1 && y < 0.56) || (covered && y > 0.12)) continue; // leave the face, and room for the hat
        mesh(ball(9), hair, all, Math.cos(turn) * r * 1.02, y * 1.02, z * 1.0 - 0.03, big, big * 0.92, big);
      }
    }
    const cloth = paint(l.hatColor, WOOL), trim = paint(mix(l.hatColor, '#ffffff', 0.25), WOOL);
    if (l.hat === 'cap') {
      const cap = new THREE.Group(), top = new THREE.SphereGeometry(1.12, 48, 18, 0, Math.PI * 2, 0, 1.62), q = top.attributes.position;
      for (let i = 0; i < q.count; i++) { // six panels, a little full, flatter on top
        const full = 1 + 0.012 * Math.abs(Math.sin(Math.atan2(q.getZ(i), q.getX(i)) * 3)) * smoothstep(1.12 - q.getY(i), 0.05, 0.5);
        q.setXYZ(i, q.getX(i) * full, q.getY(i) * (q.getY(i) > 0 ? 0.9 : 1), q.getZ(i) * full);
      }
      top.computeVertexNormals();
      mesh(top, cloth, cap);
      const line = paint(seam(l.hatColor, 0.18), WOOL);
      mesh(ball(8), line, cap, 0, 1.01, 0, 0.085, 0.045, 0.085);
      for (let i = 0; i < 3; i++) mesh(new THREE.TorusGeometry(1.122, 0.009, 5, 40, Math.PI - 0.1).rotateZ(0.05), line, cap, 0, 0, 0, 1, 0.9, 1).rotation.y = (i / 3) * Math.PI;
      // The peak grows out of the front, bent over from side to side, and dips so that it shows from the front.
      mesh(sheet(30, 14, (u, v) => {
        const side = (u - 0.5) * 2, turn = side * 1.12, under = v > 0.5, out = 1 - Math.abs(v - 0.5) * 2, far = 1.07 + 0.62 * out * Math.sqrt(Math.max(0, 1 - Math.abs(side) ** 2.6));
        return [Math.sin(turn) * (1.07 + (far - 1.07) * 0.55), 0.04 - 0.34 * (far - 1.07) - 0.2 * side * side * (0.35 + out) + (under ? -0.026 : 0.026) * (1 - out ** 6), Math.cos(turn) * 1.07 + (far - 1.07)];
      }), paint(mix(l.hatColor, '#000000', 0.08), WOOL), cap);
      cap.rotation.x = -0.12;
      cap.position.y = 0.3;
      all.add(cap);
    } else if (l.hat === 'beanie') {
      const wool = new THREE.SphereGeometry(1.13, 96, 18, 0, Math.PI * 2, 0, 1.5), q = wool.attributes.position;
      for (let i = 0; i < q.count; i++) { // knitted ribs
        const rib = 1 + 0.022 * Math.cos(Math.atan2(q.getZ(i), q.getX(i)) * 24) * smoothstep(1.13 - q.getY(i), 0.02, 0.4);
        q.setXYZ(i, q.getX(i) * rib, q.getY(i) * 1.02, q.getZ(i) * rib);
      }
      wool.computeVertexNormals();
      const beanie = new THREE.Group(), fold = new THREE.TorusGeometry(1.07, 0.12, 12, 96), f = fold.attributes.position;
      for (let i = 0; i < f.count; i++) { const rib = 1 + 0.014 * Math.cos(Math.atan2(f.getY(i), f.getX(i)) * 24); f.setXYZ(i, f.getX(i) * rib, f.getY(i) * rib, f.getZ(i)); }
      fold.computeVertexNormals();
      mesh(wool, cloth, beanie);
      mesh(fold, trim, beanie, 0, 0.14, 0, 1, 1, 1.5).rotation.x = Math.PI / 2;
      for (let i = 0; i < 26; i++) { // a pompom of wool
        const y = 1 - (i / 25) * 2, r = Math.sqrt(1 - y * y), t = i * 2.39996;
        mesh(ball(6), trim, beanie, Math.cos(t) * r * 0.17, 1.27 + y * 0.17, Math.sin(t) * r * 0.17, 0.1);
      }
      beanie.rotation.x = -0.12;
      beanie.position.y = 0.3;
      all.add(beanie);
    }
    if (l.glasses) {
      const frame = paint('#1d1d26', SHINY), square = l.frames === 'square', w = square ? 0.35 : 0.29, h = square ? 0.2 : 0.28, corner = square ? 4.5 : 2, thick = 0.025, far = square ? 0.415 : 0.375;
      const bend = (x: number) => 1.045 - 0.36 * x * x, middle = 0.02; // they follow the face
      const rim = (t: number): [number, number] => { const r = 1 / (Math.abs(Math.cos(t) / w) ** corner + Math.abs(Math.sin(t) / h) ** corner) ** (1 / corner); return [Math.cos(t) * r, Math.sin(t) * r]; };
      for (const s of [-1, 1]) {
        const ring = Array.from({ length: 40 }, (_, i) => { const [x, y] = rim((i / 40) * 2 * Math.PI); return new THREE.Vector3(s * far + x, middle + y, bend(s * far + x)); });
        mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(ring, true), 64, thick, 8, true), frame, all);
        const out = far + w, arm = [[out, 0.09, bend(out)], [0.93, 0.07, 0.5], [1.01, 0.04, 0.06]].map(([x, y, z]) => new THREE.Vector3(s * x, y, z));
        mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(arm), 14, 0.025, 6), frame, all);
      }
      mesh(new THREE.CapsuleGeometry(0.026, 2 * (far - w), 3, 8), frame, all, 0, 0.08, 1.045).rotation.z = Math.PI / 2;
    }
    if (l.beard !== 'none') {
      const beard = paint(l.beardColor, HAIR), full = l.beard === 'beard';
      // The mouth lies in a bay between the moustache and the chin. A full beard climbs on along the jaw to the ears, the cheeks stay free.
      const bay = (u: number) => -0.38 - 0.31 * Math.sqrt(Math.max(0, 1 - (u / 0.112) ** 2)), hairs = (u: number, v: number) => 0.012 * Math.sin(u * 52 + v * 2);
      if (full) mesh(shell(0.075, (u) => (u < 0.2 ? bay(u) : lerp(-0.37, 0.09, smoothstep(u, 0.23, 0.44))), (u) => (u < 0.4 ? lerp(-0.985, -0.66, smoothstep(u, 0.24, 0.4)) : lerp(-0.66, 0.02, smoothstep(u, 0.4, 0.47))),
        { puff: (u, v) => 0.06 * Math.sin(v * Math.PI) * (1 - smoothstep(u, 0, 0.3)) + hairs(u, v), from: -0.47, to: 0.47 }), beard, all);
      else if (l.beard === 'goatee') {
        mesh(shell(0.075, (u) => bay(u) - 0.5 * smoothstep(u, 0.15, 0.25), () => -0.98,
          { puff: (u, v) => 0.06 * Math.sin(v * Math.PI) * (1 - smoothstep(u, 0, 0.25)) + hairs(u, v), from: -0.25, to: 0.25 }), beard, all);
      }
      // The moustache: one piece, fullest beside the nose, thin at its ends.
      const joined = l.beard !== 'moustache', long = joined ? 0.4 : 0.36, on = faceSpot(0);
      mesh(sheet(40, 10, (u, v) => {
        const t = u * 2 - 1, turn = v * 2 * Math.PI, thick = 0.004 + 0.085 * Math.sqrt(Math.max(0, 1 - Math.abs(t) ** 2.6)) * (1 - 0.3 * Math.exp(-((t / 0.13) ** 2))), at = on(t * long, -0.31 - 0.13 * Math.abs(t) ** 1.7);
        return [at.x + t * Math.cos(turn) * -0.02, at.y - Math.sin(turn) * thick * 0.9, at.z + Math.cos(turn) * thick * 0.8 + 0.02];
      }), beard, all);
    }

    const whole = bake(all, soft('#ffffff', { vertexColors: true, side: THREE.DoubleSide }, face.jaw));
    if (l.age !== 'little') grow(whole.geometry, GROWN[l.age]);
    whole.receiveShadow = false; // a hat's shadow over the eyes, or the nose's over the mouth, only looks like dirt
    head.add(whole);
  }

  function stretch(o: THREE.Object3D, from: THREE.Vector3, to: THREE.Vector3) {
    along.subVectors(to, from);
    const long = Math.max(0.01, along.length());
    o.position.addVectors(from, to).multiplyScalar(0.5);
    o.quaternion.setFromUnitVectors(Y, along.divideScalar(long));
    o.scale.y = long;
  }

  dress(look);
  return {
    object, hand: (side) => hands[side],
    setLook(l) { worn = l; if (!mystery) dress(l); },
    setHead(size) { balloon = size; },
    setMystery(on) {
      if (on === mystery) return;
      mystery = on;
      if (on) drawMystery();
      else dress(worn);
    },
    setBusy(on) { busy = on; },
    update(joints, x, joy, dt, looks = null, seen = null, fists = { left: null, right: null }) {
      const mid = (p: Point, q: Point) => ({ x: (p.x + q.x) / 2, y: (p.y + q.y) / 2 });
      const chest = mid(joints.leftShoulder, joints.rightShoulder), hips = mid(joints.leftHip, joints.rightHip);
      for (const n of Object.keys(joints) as JointName[]) {
        const p = joints[n];
        // The picture is flat: an arm in front of the body has to go round it.
        const inFront = /Hand|Elbow/.test(n) && p.y < chest.y + 0.9 && p.y > hips.y - 0.3 ? Math.exp(-(((p.x - chest.x) / 0.45) ** 2)) * (n.endsWith('Hand') ? (p.y > chest.y + 0.1 ? 0.8 : 0.52) : 0.3) : 0;
        (at[n] ??= new THREE.Vector3()).set(x + p.x, n.endsWith('Foot') ? Math.max(0.15, p.y) : p.y, n.endsWith('Hand') ? 0.08 + inFront : inFront);
      }
      for (const { kind, s, points } of bones) {
        const out = s === 'left' ? -1 : 1;
        if (kind === 'Arm') {
          points[0].set(x + chest.x + out * 0.08, chest.y - 0.13, 0);
          points[1].copy(at[`${s}Shoulder`]).x -= out * 0.025;
          points[1].y -= 0.035;
          points[2].copy(at[`${s}Elbow`]);
          points[3].copy(at[`${s}Hand`]);
        } else {
          points[0].set(x + hips.x + out * 0.05, hips.y + 0.04, 0);
          points[1].copy(at[`${s}Hip`]).y -= 0.03;
          points[2].copy(at[`${s}Knee`]);
          points[3].copy(at[`${s}Foot`]).y += 0.05;
        }
      }
      limbs?.update();
      for (const f of feet) { f.mesh.position.copy(at[f.at]); f.mesh.rotation.set(Math.min(0.5, Math.max(0, at[f.at].y - 0.15) * 1.5), f.at === 'leftFoot' ? -0.3 : 0.3, 0); }
      for (const s of ['left', 'right'] as const) {
        const palm = hands[s].children[0] as THREE.Mesh | undefined; // nobody knows: half closed, as hands are at rest
        if (palm?.morphTargetInfluences) palm.morphTargetInfluences[0] = Math.max(0, Math.min(1, grip[s].follow(fists[s] ?? 0.35, dt, 24)));
        hands[s].position.copy(at[`${s}Hand`]);
        along.subVectors(at[`${s}Hand`], at[`${s}Elbow`]).normalize();
        hands[s].quaternion.setFromUnitVectors(Y, along);
      }
      a.set(x + hips.x, hips.y, 0);
      b.set(x + chest.x, chest.y, 0);
      stretch(torso, a, b);
      torso.position.copy(a);
      if (skirt) { skirt.position.set(x + hips.x, hips.y - 0.02, 0); skirt.rotation.z = -(chest.x - hips.x) * 0.3; }

      // Without a face to go by the nose says where the head is, and a little where it looks.
      const nose = Math.max(-0.5, Math.min(0.5, joints.nose.x - chest.x)), go = (k: keyof Head, want: number) => sway[k].follow(want, dt, NECK);
      const side = go('x', looks ? looks.x : nose), up = go('y', looks ? looks.y : joints.nose.y - chest.y);
      head.position.set(x + chest.x + side * 0.9, chest.y + Math.max(up - 0.3, 0.17) + R * 0.98 * Math.max(0.3, balloon) + lift, 0.04 - R * 0.8 * Math.max(0, balloon - 1)); // a balloon grows up and back: the hand stays in front
      head.visible = neck.visible = balloon > 0.01;
      head.rotation.set(0.04 + go('nod', looks ? looks.nod : 0), go('turn', looks ? looks.turn : nose * 1.1), go('tilt', looks ? looks.tilt : -nose * 0.55 - (chest.x - hips.x) * 0.2), 'ZYX');
      a.set(x + chest.x, chest.y - 0.02, 0);
      b.copy(head.position).y -= R * 0.7 * Math.max(0.3, balloon);
      b.z *= 0.3;
      stretch(neck, a, b);
      if (wrap) { wrap.position.set(x + chest.x, chest.y, 0.01); wrap.quaternion.setFromUnitVectors(Y, along.subVectors(b, a).normalize()); }

      glow.value += dt;
      if ((blinkIn -= dt) < 0) blinkIn = 1.5 + Math.random() * 3.5;
      // The player's own face, or without one a face that blinks and is glad by itself.
      const blink = blinkIn < 0.12 ? 1 : 0, m = seen ?? { left: blink, right: blink, mouth: joy * 0.85, smile: joy, brows: joy * 0.4 }, blown = Math.min(1, Math.max(0, balloon - 1) * 0.8), wander = mystery ? 0.07 : 0.008;
      face?.goCrazy(Math.max(0, (Math.max(0, balloon - 1) / 2) ** 0.7 - 0.12) / 0.88, glow.value);
      face?.set(
        mood.left.follow(m.left * (1 - blown), dt, 45), mood.right.follow(m.right * (1 - blown), dt, 45), Math.max(0, mood.mouth.follow(Math.max(m.mouth, blown * 0.7), dt, 26)),
        mood.smile.follow(m.smile > 0 ? 0.3 + 0.7 * m.smile : 0.3 + 1.2 * m.smile, dt, 14), mood.brows.follow(Math.max(m.brows, blown), dt, 14), // at rest a friendly face
        Math.sin(glow.value * 1.3) * wander + head.rotation.y * 0.045, -head.rotation.x * 0.04);
      crowd += ((busy || mystery ? 1 : 0) - crowd) * Math.min(1, dt * 4);
      if (crowd > 0.01) { if (!swarm.children.length) drawSwarm(); fly(x + hips.x, 0.1, head.position.y + R * 0.9); }
      swarm.visible = crowd > 0.01;
      looked = Math.max(0, looked - dt * 2.5); // a new look arrives with a little bounce
      const shiver = Math.sin(glow.value * (14 + 26 * blown)) * 0.045 * blown;
      head.scale.setScalar(R * Math.max(0.01, balloon) * (1 + Math.sin(looked * Math.PI) * 0.18)).multiply(a.set(1 + shiver, 1 - shiver, 1));
    },
  };
}
