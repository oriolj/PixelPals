/**
 * The cast, all our own designs, built from toy blocks with moulded (bevelled) edges.
 * One geometry per actor: every vertex belongs to one bone, so an actor is one draw call.
 * Feet at y = 0, facing +z; the actor's left hand is at +x.
 */
import * as THREE from 'three';
import type { ActorId } from './contract.ts';

/** Everybody we can draw: the roles of the contract and the rest of the roster. */
export type CharacterId = ActorId | 'cat' | 'dog' | 'rabbit' | 'panda' | 'fox' | 'frog' | 'robot' | 'dragon' | 'penguin' | 'miner' | 'gardener' | 'golem' | 'cheetah' | 'kangaroo' | 'owl';
/** Who a player can be, in the order of the join screen. The first three are the defaults of seats 0, 1, 2. */
export const ROSTER: readonly CharacterId[] = ['grownup', 'heroA', 'heroB', 'cat', 'dog', 'rabbit', 'panda', 'fox', 'frog', 'robot', 'dragon', 'penguin', 'miner', 'gardener', 'golem', 'cheetah', 'kangaroo', 'owl'];

export const BONES = [
  'root', 'torso', 'head', 'armL', 'armR', 'legL', 'legR', 'tail', 'earL', 'earR',
  'eyes', 'happy', 'closed', 'smile', 'open', 'oh', 'pick', 'hammer', 'lamp', 'ring', 'jet',
] as const;
export type Bone = (typeof BONES)[number];
export type Vec = [number, number, number];
export type Kind = 'person' | 'beast' | 'bird';
export interface Model {
  kind: Kind; height: number; geometry: THREE.BufferGeometry;
  pivot: Record<Bone, Vec>; parent: Record<Bone, Bone | null>;
  leg: number; depth: number;
}

interface Look { bevel?: number; seat?: 0 | 1 | 2; glow?: number; turn?: Vec; under?: string }
const euler = new THREE.Euler(), quat = new THREE.Quaternion(), v = new THREE.Vector3(), col = new THREE.Color(), col2 = new THREE.Color();

class Clay {
  private position: number[] = []; private normal: number[] = []; private color: number[] = []; private fx: number[] = []; private bone: number[] = []; private out: number[] = []; private index: number[] = [];
  readonly pivot = Object.fromEntries(BONES.map((b) => [b, [0, 0, 0]])) as unknown as Record<Bone, Vec>;

  /** A bevelled box, centred. `under` shades it towards another colour at the bottom. */
  box(bone: Bone, w: number, h: number, d: number, x: number, y: number, z: number, color: string, look: Look = {}): this {
    const half = [w / 2, h / 2, d / 2], b = Math.min(look.bevel ?? 0.035, half[0] * 0.8, half[1] * 0.8, half[2] * 0.8);
    quat.setFromEuler(euler.set(...(look.turn ?? [0, 0, 0])));
    const face = (points: Vec[], n: Vec) => {
      const base = this.position.length / 3;
      const c = new THREE.Vector3().fromArray(points[1]).sub(v.fromArray(points[0])).cross(new THREE.Vector3().fromArray(points[2]).sub(v.fromArray(points[0])));
      const order = c.dot(v.fromArray(n)) > 0 ? points : [...points].reverse();
      for (const q of order) {
        v.fromArray(q).applyQuaternion(quat);
        this.position.push(v.x + x, v.y + y, v.z + z);
        col.set(color);
        if (look.under) col.lerp(col2.set(look.under), 0.5 - q[1] / h);
        this.color.push(col.r, col.g, col.b);
        v.fromArray(n).normalize().applyQuaternion(quat);
        this.normal.push(v.x, v.y, v.z);
        // which corner of the box this is: the outline grows the whole box, without gaps at its edges
        v.set(Math.sign(q[0]), Math.sign(q[1]), Math.sign(q[2])).applyQuaternion(quat);
        this.out.push(v.x, v.y, v.z);
        this.fx.push(look.seat ?? 0, look.glow ?? 0);
        this.bone.push(BONES.indexOf(bone));
      }
      this.index.push(base, base + 1, base + 2);
      if (points.length === 4) this.index.push(base, base + 2, base + 3);
    };
    const S = [-1, 1];
    // corner (sx, sy, sz) as it lies on the face of one axis
    const on = (axis: number, s: number[]): Vec => [0, 1, 2].map((i) => s[i] * (half[i] - (i === axis ? 0 : b))) as Vec;
    for (let a = 0; a < 3; a++) {
      const p = (a + 1) % 3, q = (a + 2) % 3;
      const s = (sa: number, sp: number, sq: number) => { const o = [0, 0, 0]; o[a] = sa; o[p] = sp; o[q] = sq; return o; };
      for (const sa of S) face([s(sa, -1, -1), s(sa, 1, -1), s(sa, 1, 1), s(sa, -1, 1)].map((c) => on(a, c)), s(sa, 0, 0) as Vec);
      for (const sp of S) for (const sq of S) face([on(p, s(-1, sp, sq)), on(p, s(1, sp, sq)), on(q, s(1, sp, sq)), on(q, s(-1, sp, sq))], s(0, sp, sq) as Vec);
    }
    for (const sx of S) for (const sy of S) for (const sz of S) face([on(0, [sx, sy, sz]), on(1, [sx, sy, sz]), on(2, [sx, sy, sz])], [sx, sy, sz]);
    return this;
  }
  /** Both sides at once. */
  pair(bones: [Bone, Bone] | Bone, w: number, h: number, d: number, x: number, y: number, z: number, color: string, look: Look = {}): this {
    const [l, r] = Array.isArray(bones) ? bones : [bones, bones], t = look.turn;
    return this.box(l, w, h, d, x, y, z, color, look).box(r, w, h, d, -x, y, z, color, { ...look, turn: t && [t[0], -t[1], -t[2]] });
  }
  build(): THREE.BufferGeometry {
    const g = new THREE.BufferGeometry(), n = this.bone.length;
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.position, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(this.normal, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(this.color, 3));
    g.setAttribute('aFx', new THREE.Float32BufferAttribute(this.fx, 2));
    g.setAttribute('aOut', new THREE.Float32BufferAttribute(this.out, 3));
    const skin = new Uint16Array(n * 4), weight = new Float32Array(n * 4);
    this.bone.forEach((b, i) => { skin[i * 4] = b; weight[i * 4] = 1; });
    g.setAttribute('skinIndex', new THREE.BufferAttribute(skin, 4));
    g.setAttribute('skinWeight', new THREE.BufferAttribute(weight, 4));
    g.setIndex(this.index);
    return g;
  }
}

const EYE = '#2b2140';
interface FaceSpec { y: number; z: number; gap: number; size: number; mouthY: number; cheeks?: string; mouthZ?: number; white?: boolean; mouth?: number; ink?: string }
/** Eyes and mouths. The poses choose which of them show. */
function face(c: Clay, f: FaceSpec): void {
  const { y, z, gap, size: s, mouthY } = f, mz = f.mouthZ ?? z, k = f.mouth ?? 1, ink = f.ink ?? EYE, lit = f.ink ? 0.7 : 0, lip = f.ink ?? '#8c3350';
  c.pivot.eyes = [0, y, z]; c.pivot.happy = [0, y, z]; c.pivot.closed = [0, y, z];
  c.pivot.smile = c.pivot.open = c.pivot.oh = [0, mouthY, mz];
  const fine: Look = { bevel: 0.008 }, line: Look = { bevel: 0.008, glow: lit };
  if (f.white) c.pair('eyes', s * 1.5, s * 1.65, 0.03, gap, y, z, '#ffffff', { bevel: 0.012 });
  c.pair('eyes', s, s * 1.35, 0.035, gap, y, z + (f.white ? 0.016 : 0), ink, { bevel: 0.012, glow: lit });
  c.pair('eyes', s * 0.42, s * 0.42, 0.03, gap, y, z + 0.036, '#ffffff', fine);
  // the glints sit on the same side of both eyes
  c.box('happy', s * 0.5, s * 0.36, 0.03, gap, y + s * 0.35, z, ink, line).box('happy', s * 0.5, s * 0.36, 0.03, -gap, y + s * 0.35, z, ink, line);
  for (const side of [-1, 1]) for (const e of [-1, 1]) {
    c.box('happy', s * 0.62, s * 0.34, 0.03, side * gap + e * s * 0.42, y + s * 0.08, z, ink, { ...line, turn: [0, 0, -e * 0.7] });
    c.box('closed', s * 0.55, s * 0.28, 0.03, side * gap + e * s * 0.42, y - s * 0.22, z, ink, { ...line, turn: [0, 0, e * 0.35] });
  }
  if (f.cheeks) c.pair('head', s * 1.15, s * 0.72, 0.02, gap + s * 1.05, y - s * 1.35, z - 0.002, f.cheeks, fine);
  c.box('smile', 0.1 * k, 0.034 * k, 0.03, 0, mouthY - 0.016 * k, mz, lip, line).pair('smile', 0.05 * k, 0.034 * k, 0.03, 0.066 * k, mouthY + 0.008 * k, mz, lip, { ...line, turn: [0, 0, 0.6] });
  c.box('open', 0.19 * k, 0.12 * k, 0.03, 0, mouthY - 0.02 * k, mz, '#7a2746', { bevel: 0.012 }).box('open', 0.15 * k, 0.034 * k, 0.03, 0, mouthY + 0.02 * k, mz + 0.008, '#ffffff', fine).box('open', 0.11 * k, 0.04 * k, 0.03, 0, mouthY - 0.055 * k, mz + 0.008, '#ff7b93', fine);
  c.box('oh', 0.09 * k, 0.1 * k, 0.03, 0, mouthY - 0.01 * k, mz, '#7a2746', { bevel: 0.02 });
}

/** The seat's ring on the ground: a square one, of course. */
function ring(c: Clay, r: number, long = r): void {
  for (const s of [-1, 1]) {
    c.box('ring', r * 2 + 0.09, 0.03, 0.09, 0, 0.03, s * long, '#ffffff', { seat: 2, glow: 0.45, bevel: 0.01 });
    c.box('ring', 0.09, 0.03, long * 2 - 0.09, s * r, 0.03, 0, '#ffffff', { seat: 2, glow: 0.45, bevel: 0.01 });
  }
}

/** Toys for the right hand (the wolf holds them in its mouth). They point forward when the arm hangs. */
function tools(c: Clay, [x, y, z]: Vec, k = 1): void {
  for (const t of ['pick', 'hammer', 'lamp'] as const) c.pivot[t] = [x, y, z];
  const b = (bone: Bone, w: number, h: number, d: number, dx: number, dy: number, dz: number, color: string, look: Look = {}) => c.box(bone, w * k, h * k, d * k, x + dx * k, y + dy * k, z + dz * k, color, look);
  b('pick', 0.075, 0.075, 0.72, 0, 0, 0.24, '#b9783f').box('pick', 0.12 * k, 0.17 * k, 0.15 * k, x, y, z + 0.6 * k, '#ff6f61');
  for (const s of [-1, 1]) b('pick', 0.1, 0.27, 0.11, 0, s * 0.18, 0.565, '#ffe08a', { turn: [s * 0.35, 0, 0] }), b('pick', 0.08, 0.13, 0.08, 0, s * 0.34, 0.49, '#fff6d8', { turn: [s * 0.6, 0, 0] });
  b('hammer', 0.075, 0.075, 0.6, 0, 0, 0.2, '#b9783f').box('hammer', 0.24 * k, 0.34 * k, 0.24 * k, x, y, z + 0.52 * k, '#8f6bea', { bevel: 0.04 });
  for (const s of [-1, 1]) b('hammer', 0.28, 0.08, 0.28, 0, s * 0.19, 0.52, '#ffd84a');
  b('lamp', 0.035, 0.12, 0.035, 0, -0.05, 0.03, '#7b5b45', { bevel: 0.01 }).box('lamp', 0.24 * k, 0.06 * k, 0.24 * k, x, y - 0.13 * k, z + 0.03 * k, '#e07b39');
  b('lamp', 0.17, 0.2, 0.17, 0, -0.25, 0.03, '#ffe9a0', { glow: 1.1 }).box('lamp', 0.24 * k, 0.06 * k, 0.24 * k, x, y - 0.37 * k, z + 0.03 * k, '#e07b39');
}

interface Person {
  leg: number; torso: Vec; head: Vec; arm: [number, number]; stance: number; shoulder: number;
  skin: string; top: string; topUnder?: string; sleeve: string; glove: string; trousers: string; shoe: string; sole: string; eye: number; cheeks: string;
  /** Animals: a muzzle that carries the mouth. */
  muzzle?: { size: Vec; color: string; nose?: string };
  /** What differs from a human face. */
  face?: Partial<FaceSpec>;
}
function person(p: Person): { c: Clay; headY: number; top: number; front: number; torsoY: number } {
  const c = new Clay();
  const [tw, th, td] = p.torso, [hw, hh, hd] = p.head, torsoY = p.leg + th / 2, headY = p.leg + th + hh / 2 - 0.02, front = hd / 2;
  c.pivot.torso = [0, p.leg, 0]; c.pivot.head = [0, p.leg + th - 0.02, 0];
  c.pivot.legL = [p.stance, p.leg + 0.02, 0]; c.pivot.legR = [-p.stance, p.leg + 0.02, 0];
  c.pivot.armL = [p.shoulder, p.leg + th - 0.09, 0]; c.pivot.armR = [-p.shoulder, p.leg + th - 0.09, 0];
  c.box('torso', tw, th, td, 0, torsoY, 0, p.top, { bevel: 0.05, under: p.topUnder });
  c.box('head', hw, hh, hd, 0, headY, 0, p.skin, { bevel: 0.075 });
  c.pair(['legL', 'legR'], tw * 0.42, p.leg - 0.08, td * 0.68, p.stance, p.leg / 2 + 0.06, 0, p.trousers);
  c.pair(['legL', 'legR'], tw * 0.47, 0.15, td * 0.98, p.stance, 0.085, 0.045, p.shoe, { bevel: 0.045 });
  c.pair(['legL', 'legR'], tw * 0.49, 0.045, td * 1.02, p.stance, 0.024, 0.045, p.sole, { bevel: 0.015 });
  const [aw, al] = p.arm, ay = p.leg + th - 0.09;
  c.pair(['armL', 'armR'], aw, al, aw, p.shoulder, ay - al / 2 + 0.05, 0, p.sleeve);
  c.pair(['armL', 'armR'], aw * 1.18, aw * 1.05, aw * 1.18, p.shoulder, ay - al - 0.01, 0, p.glove, { bevel: 0.045 });
  tools(c, [-p.shoulder, ay - al - 0.02, 0.03]);
  const s = p.muzzle, low = headY - hh * 0.31;
  if (s) {
    c.box('head', ...s.size, 0, low + 0.045, front + s.size[2] / 2 - 0.02, s.color, { bevel: 0.05 });
    if (s.nose) c.box('head', 0.12, 0.08, 0.06, 0, low + 0.045 + s.size[1] / 2 - 0.02, front + s.size[2] - 0.015, s.nose, { bevel: 0.025 });
  }
  face(c, { y: headY - hh * 0.06 + (s ? 0.03 : 0), z: front, gap: hw * 0.21, size: p.eye, mouthY: s ? low + 0.01 : low, mouthZ: s ? front + s.size[2] - 0.02 : front, mouth: s ? 0.85 : 1, cheeks: p.cheeks, ...p.face });
  return { c, headY, top: headY + hh / 2, front, torsoY };
}
const finish = (c: Clay, kind: Kind, height: number, leg: number, depth: number): Model => {
  const quad = kind === 'beast', face: Bone[] = ['earL', 'earR', 'eyes', 'happy', 'closed', 'smile', 'open', 'oh'];
  const parent = Object.fromEntries(BONES.map((b): [Bone, Bone | null] => [b,
    b === 'root' ? null : face.includes(b) ? 'head' : b === 'head' || b === 'tail' || b === 'jet' ? 'torso' : b === 'armL' || b === 'armR' ? (quad ? 'root' : 'torso')
      : b === 'pick' || b === 'hammer' || b === 'lamp' ? (quad || kind === 'bird' ? 'head' : 'armR') : 'root'])) as Record<Bone, Bone | null>;
  return { kind, height, geometry: c.build(), pivot: c.pivot, parent, leg, depth };
};

/** Tilda, explorer: an enormous hat with a feather, a rolled blanket on her backpack. */
function heroA(): Model {
  const { c, headY, top, front, torsoY } = person({
    leg: 0.33, torso: [0.46, 0.42, 0.34], head: [0.74, 0.6, 0.62], arm: [0.16, 0.3], stance: 0.12, shoulder: 0.31,
    skin: '#b9774e', top: '#e4476b', topUnder: '#c4325c', sleeve: '#e4476b', glove: '#fff0d6', trousers: '#5b3a63', shoe: '#8a4b2f', sole: '#fff0d6', eye: 0.1, cheeks: '#e8705f',
  });
  // two big round hair puffs and a fringe
  c.box('head', 0.78, 0.16, 0.66, 0, top - 0.1, -0.01, '#33204a', { bevel: 0.06 }).box('head', 0.77, 0.42, 0.3, 0, headY + 0.03, -0.2, '#33204a', { bevel: 0.08 });
  c.pair(['earL', 'earR'], 0.27, 0.27, 0.27, 0.47, headY - 0.16, -0.12, '#3d2757', { bevel: 0.1 }).pair(['earL', 'earR'], 0.1, 0.1, 0.13, 0.38, headY - 0.08, -0.1, '#ffd84a');
  c.pivot.earL = [0.38, headY - 0.08, -0.1]; c.pivot.earR = [-0.38, headY - 0.08, -0.1];
  // the hat: brim turned up at the sides, band and star in the seat's colour
  const h = top - 0.01;
  c.box('head', 1.0, 0.07, 1.16, 0, h, 0, '#f4c56a', { bevel: 0.03 }).pair('head', 0.26, 0.07, 1.0, 0.59, h + 0.06, 0, '#f4c56a', { bevel: 0.03, turn: [0, 0, 0.5] });
  c.box('head', 0.62, 0.15, 0.6, 0, h + 0.1, 0, '#3fa7ff', { seat: 1, bevel: 0.03 }).box('head', 0.58, 0.22, 0.56, 0, h + 0.27, 0, '#f9d584', { bevel: 0.045 }).box('head', 0.4, 0.1, 0.38, 0, h + 0.42, 0, '#f9d584', { bevel: 0.04 });
  c.box('head', 0.15, 0.15, 0.05, 0, h + 0.12, 0.31, '#fff6d8', { bevel: 0.02, turn: [0, 0, Math.PI / 4] }).box('head', 0.07, 0.34, 0.05, 0.3, h + 0.3, -0.05, '#ff7b93', { turn: [0.15, 0, -0.45] });
  // scarf, buttons, backpack with blanket and flag
  c.box('torso', 0.5, 0.12, 0.4, 0, torsoY + 0.18, 0.01, '#3fa7ff', { seat: 1, bevel: 0.04 }).box('torso', 0.13, 0.24, 0.05, 0.12, torsoY + 0.03, 0.19, '#3fa7ff', { seat: 1, bevel: 0.02, turn: [0, 0, 0.12] });
  c.box('torso', 0.05, 0.05, 0.03, -0.06, torsoY - 0.02, 0.18, '#ffd84a', { bevel: 0.01 }).box('torso', 0.05, 0.05, 0.03, -0.06, torsoY - 0.13, 0.18, '#ffd84a', { bevel: 0.01 });
  c.box('torso', 0.46, 0.44, 0.24, 0, torsoY + 0.01, -0.29, '#3f9c8a', { bevel: 0.06 }).box('torso', 0.32, 0.17, 0.08, 0, torsoY - 0.07, -0.43, '#57b8a4').box('torso', 0.62, 0.17, 0.18, 0, torsoY - 0.27, -0.27, '#ffb454', { bevel: 0.06 });
  c.pair('torso', 0.06, 0.18, 0.19, 0.2, torsoY - 0.27, -0.27, '#8a4b2f', { bevel: 0.02 });
  ring(c, 0.52); void front;
  return finish(c, 'person', 1.65, 0.33, 0.36);
}

/** Bolt, inventor: goggles like headlights, hair like a flame, and a rocket pack with fins. */
function heroB(): Model {
  const { c, headY, top, front, torsoY } = person({
    leg: 0.33, torso: [0.48, 0.42, 0.36], head: [0.74, 0.6, 0.62], arm: [0.17, 0.3], stance: 0.125, shoulder: 0.325,
    skin: '#f6cfae', top: '#7a55d8', topUnder: '#6443bd', sleeve: '#f4f1ff', glove: '#3a3560', trousers: '#7a55d8', shoe: '#ffd84a', sole: '#3a3560', eye: 0.1, cheeks: '#ff9f97',
  });
  // hair: a tall swoosh
  const hair = '#2fc7a4', tip = '#8ff0cb';
  c.box('head', 0.78, 0.42, 0.34, 0, headY + 0.07, -0.18, hair, { bevel: 0.08 }).box('head', 0.76, 0.14, 0.64, 0, top - 0.02, -0.01, hair, { bevel: 0.05 });
  c.box('head', 0.36, 0.42, 0.34, 0.02, top + 0.17, 0.02, tip, { under: hair, bevel: 0.08, turn: [-0.25, 0, -0.15] }).box('head', 0.26, 0.3, 0.28, -0.25, top + 0.1, -0.04, tip, { under: hair, bevel: 0.07, turn: [-0.2, 0, 0.45] });
  c.box('head', 0.26, 0.28, 0.28, 0.27, top + 0.09, -0.06, tip, { under: hair, bevel: 0.07, turn: [-0.2, 0, -0.5] }).box('head', 0.3, 0.3, 0.26, 0, top + 0.08, -0.25, tip, { under: hair, bevel: 0.07, turn: [-0.7, 0, 0] });
  // goggles pushed up on the forehead, strap in the seat's colour
  const g = headY + 0.2;
  c.box('head', 0.82, 0.12, 0.7, 0, g, 0, '#ff9a3c', { seat: 1, bevel: 0.03 });
  c.pair('head', 0.33, 0.3, 0.13, 0.185, g, front + 0.05, '#ff9a3c', { seat: 1, bevel: 0.07 }).pair('head', 0.24, 0.21, 0.06, 0.185, g, front + 0.115, '#59d8ff', { glow: 0.35, bevel: 0.04 }).box('head', 0.08, 0.08, 0.1, 0, g, front + 0.06, '#3a3560');
  for (const s of [-1, 1]) c.box('head', 0.05, 0.1, 0.02, s * 0.185 - 0.05, g + 0.03, front + 0.15, '#ffffff', { bevel: 0.008, glow: 0.4, turn: [0, 0, -0.5] });
  c.pair('head', 0.03, 0.03, 0.02, 0.27, headY - 0.18, front, '#d9946f', { bevel: 0.005 });
  // dungarees: straps, bib pocket with a cog
  c.box('torso', 0.5, 0.14, 0.38, 0, torsoY + 0.15, 0, '#f4f1ff', { bevel: 0.05 }).pair('torso', 0.08, 0.17, 0.4, 0.14, torsoY + 0.14, 0, '#7a55d8', { bevel: 0.02 }).pair('torso', 0.06, 0.06, 0.03, 0.14, torsoY + 0.07, 0.195, '#ffd84a', { bevel: 0.01 });
  for (const a of [0, Math.PI / 4]) c.box('torso', 0.14, 0.14, 0.04, 0, torsoY - 0.05, 0.19, '#ffd84a', { bevel: 0.01, turn: [0, 0, a] });
  c.box('torso', 0.06, 0.06, 0.05, 0, torsoY - 0.05, 0.195, '#7a55d8', { bevel: 0.01 });
  // rocket pack
  c.box('torso', 0.2, 0.34, 0.16, 0, torsoY + 0.02, -0.25, '#3a3560');
  c.pair('torso', 0.23, 0.42, 0.23, 0.17, torsoY + 0.04, -0.33, '#ff9a3c', { seat: 1, bevel: 0.05 }).pair('torso', 0.16, 0.13, 0.16, 0.17, torsoY + 0.3, -0.33, '#ffffff', { bevel: 0.05 }).pair('torso', 0.18, 0.09, 0.18, 0.17, torsoY - 0.2, -0.33, '#3a3560');
  c.pair('torso', 0.14, 0.2, 0.05, 0.33, torsoY - 0.1, -0.34, '#ffd84a', { bevel: 0.015, turn: [0, 0, -0.35] });
  c.pivot.jet = [0, torsoY - 0.25, -0.33];
  c.pair('jet', 0.13, 0.16, 0.13, 0.17, torsoY - 0.32, -0.33, '#ffb02e', { glow: 0.9, bevel: 0.04 }).pair('jet', 0.07, 0.2, 0.07, 0.17, torsoY - 0.38, -0.33, '#fff3b0', { glow: 1, bevel: 0.02 });
  ring(c, 0.52);
  return finish(c, 'person', 1.65, 0.33, 0.38);
}

/** Animals and other friends share the heroes' build, so every pose and tool fits them. */
const friend = (p: Partial<Person> & Pick<Person, 'skin' | 'top' | 'trousers' | 'shoe'>) => person({
  leg: 0.33, torso: [0.47, 0.42, 0.35], head: [0.74, 0.58, 0.6], arm: [0.165, 0.3], stance: 0.122, shoulder: 0.318,
  sleeve: p.top, glove: p.skin, sole: '#fff3dc', eye: 0.1, cheeks: '#ff9aa8', ...p,
});
/** The seat's colour round the neck. */
const scarf = (c: Clay, torsoY: number) => c.box('torso', 0.52, 0.12, 0.41, 0, torsoY + 0.18, 0.01, '#ff7b93', { seat: 1, bevel: 0.04 }).box('torso', 0.13, 0.23, 0.05, 0.12, torsoY + 0.04, 0.195, '#ff7b93', { seat: 1, bevel: 0.02, turn: [0, 0, 0.12] });
/** A pointed ear is a square block standing on its corner, half inside the head; so are its lining and its tip. */
function pointedEars(c: Clay, x: number, y: number, z: number, fur: string, tip: string, lining: string): void {
  const e: [Bone, Bone] = ['earL', 'earR'], turn: Vec = [0, 0, Math.PI / 4 - 0.16];
  c.pair(e, 0.31, 0.31, 0.13, x, y + 0.05, z, fur, { bevel: 0.03, turn }).pair(e, 0.18, 0.18, 0.03, x, y + 0.075, z + 0.066, lining, { bevel: 0.01, turn }).pair(e, 0.115, 0.115, 0.145, x + 0.025, y + 0.19, z, tip, { bevel: 0.025, turn });
  c.pivot.earL = [x, y, z]; c.pivot.earR = [-x, y, z];
}
const done = (c: Clay, height = 1.65) => { ring(c, 0.52); return finish(c, 'person', height, 0.33, 0.38); };

/** Miso, a cream cat with caramel stripes, a knitted jumper and a bell. */
function cat(): Model {
  const fur = '#ffe2b0', stripe = '#d98f52', { c, headY, top, front, torsoY } = friend({ skin: fur, top: '#2fa79b', trousers: fur, shoe: fur, glove: '#fff8ea', sole: '#ffb7b7', muzzle: { size: [0.32, 0.17, 0.08], color: '#fffaf0', nose: '#f0708a' } });
  pointedEars(c, 0.24, top - 0.02, 0, fur, stripe, '#ffb7c0');
  for (const x of [-0.13, 0, 0.13]) c.box('head', 0.07, 0.05, 0.36, x, top + 0.005, 0.08, stripe, { bevel: 0.015 }).box('head', 0.07, x ? 0.09 : 0.15, 0.03, x, top - (x ? 0.06 : 0.09), front, stripe, { bevel: 0.01 });
  for (const y of [-0.04, 0.05]) c.pair('head', 0.16, 0.022, 0.02, 0.29, headY - 0.13 + y, front + 0.02, '#a8794f', { bevel: 0.005, turn: [0, 0, y * 3] }).pair('head', 0.03, 0.05, 0.24, 0.372, headY + y * 1.6, -0.05, stripe, { bevel: 0.01 });
  for (const y of [-0.15, -0.03]) c.box('torso', 0.485, 0.05, 0.365, 0, torsoY + y, 0, '#e9fff6', { bevel: 0.015 });
  c.pivot.tail = [0, torsoY - 0.14, -0.16];
  c.box('tail', 0.12, 0.12, 0.3, 0, torsoY - 0.12, -0.3, fur).box('tail', 0.12, 0.34, 0.12, 0, torsoY + 0.02, -0.45, fur).box('tail', 0.125, 0.1, 0.125, 0, torsoY + 0.06, -0.45, stripe).box('tail', 0.12, 0.12, 0.2, 0, torsoY + 0.21, -0.4, stripe);
  scarf(c, torsoY); c.box('torso', 0.11, 0.11, 0.09, -0.06, torsoY + 0.1, 0.21, '#ffd84a', { bevel: 0.035 });
  c.pair('head', 0.13, 0.12, 0.08, 0.075, top + 0.07, 0.24, '#ff7b93', { seat: 1, bevel: 0.03, turn: [0, 0, 0.4] }).box('head', 0.07, 0.08, 0.1, 0, top + 0.06, 0.24, '#ffffff', { bevel: 0.02 });
  return done(c);
}
/** Biscuit, a dog with one brown eye patch, ears that flap and a baseball cap worn backwards. */
function dog(): Model {
  const fur = '#d79a62', dark = '#7d4a35', { c, headY, top, front, torsoY } = friend({ skin: fur, top: '#e4564f', trousers: '#4c5a8c', shoe: '#fff3dc', glove: '#fff3dc', sole: '#4c5a8c', muzzle: { size: [0.38, 0.22, 0.14], color: '#fff3dc', nose: '#3a2838' } });
  c.box('head', 0.25, 0.28, 0.02, 0.17, headY + 0.03, front, dark, { bevel: 0.008 });
  c.pair(['earL', 'earR'], 0.13, 0.42, 0.26, 0.42, headY + 0.03, -0.02, dark, { bevel: 0.05, turn: [0, 0, 0.16] }); c.pivot.earL = [0.36, headY + 0.22, 0]; c.pivot.earR = [-0.36, headY + 0.22, 0];
  c.box('head', 0.7, 0.2, 0.58, 0, top + 0.06, -0.01, '#ff7b93', { seat: 1, bevel: 0.06 }).box('head', 0.52, 0.06, 0.3, 0, top, -0.38, '#ff7b93', { seat: 1, bevel: 0.025 }).box('head', 0.1, 0.06, 0.1, 0, top + 0.18, -0.01, '#fff3dc', { bevel: 0.02 });
  c.box('torso', 0.3, 0.26, 0.03, 0, torsoY - 0.05, 0.175, '#fff3dc', { bevel: 0.01 });
  // a bone on the jumper
  c.box('torso', 0.16, 0.05, 0.03, 0, torsoY - 0.06, 0.19, '#e4564f', { bevel: 0.01 }).pair('torso', 0.06, 0.1, 0.03, 0.08, torsoY - 0.06, 0.19, '#e4564f', { bevel: 0.015 });
  c.pivot.tail = [0, torsoY - 0.1, -0.16];
  c.box('tail', 0.13, 0.13, 0.24, 0, torsoY - 0.04, -0.27, fur, { turn: [0.6, 0, 0] }).box('tail', 0.12, 0.2, 0.12, 0, torsoY + 0.1, -0.38, '#fff3dc', { bevel: 0.04, turn: [0.2, 0, 0] });
  scarf(c, torsoY);
  return done(c);
}
/** Clover, a rabbit with one ear that never stands up, in dungarees with a carrot in the pocket. */
function rabbit(): Model {
  const fur = '#fff6f0', { c, headY, top, front, torsoY } = friend({ skin: fur, top: '#5fb36a', sleeve: '#fff0b8', trousers: '#5fb36a', shoe: '#ffc2cf', muzzle: { size: [0.3, 0.16, 0.08], color: '#ffffff', nose: '#ff8fa8' } });
  c.pair('head', 0.045, 0.07, 0.03, 0.024, headY - 0.245, front + 0.05, '#ffffff', { bevel: 0.008 });
  const ear = (b: Bone, x: number, y: number, tilt: number) => { const dx = -Math.sin(tilt) * 0.24, dy = Math.cos(tilt) * 0.24; c.box(b, 0.19, 0.5, 0.12, x + dx, y + dy, -0.03, fur, { bevel: 0.05, turn: [0, 0, tilt] }).box(b, 0.1, 0.36, 0.03, x + dx, y + dy, 0.03, '#ffb7c8', { bevel: 0.012, turn: [0, 0, tilt] }); };
  ear('earL', 0.18, top - 0.04, -0.1); ear('earR', -0.17, top - 0.04, 0.12);
  // the tip of the right ear has folded over
  c.box('earR', 0.2, 0.26, 0.11, -0.33, top + 0.3, 0.02, fur, { bevel: 0.05, turn: [0.2, 0, -0.35] });
  c.pivot.earL = [0.18, top - 0.04, 0]; c.pivot.earR = [-0.17, top - 0.04, 0];
  c.box('head', 0.76, 0.09, 0.62, 0, top - 0.1, 0, '#ff7b93', { seat: 1, bevel: 0.03 }).pair('head', 0.13, 0.13, 0.07, 0.075, top - 0.08, front + 0.03, '#ff7b93', { seat: 1, bevel: 0.03, turn: [0, 0, 0.5] });
  c.box('torso', 0.49, 0.14, 0.37, 0, torsoY + 0.15, 0, '#fff0b8', { bevel: 0.05 }).pair('torso', 0.08, 0.17, 0.39, 0.14, torsoY + 0.14, 0, '#5fb36a', { bevel: 0.02 });
  c.box('torso', 0.24, 0.16, 0.04, 0, torsoY - 0.08, 0.185, '#4a9656', { bevel: 0.015 }).box('torso', 0.08, 0.14, 0.05, 0.03, torsoY + 0.02, 0.18, '#ff9440', { bevel: 0.02, turn: [0, 0, -0.2] }).box('torso', 0.09, 0.07, 0.03, 0.05, torsoY + 0.11, 0.18, '#3f8f4b', { bevel: 0.01 });
  c.pivot.tail = [0, torsoY - 0.12, -0.18]; c.box('tail', 0.22, 0.22, 0.18, 0, torsoY - 0.11, -0.25, '#ffffff', { bevel: 0.08 });
  scarf(c, torsoY);
  return done(c, 1.72);
}
/** Bao, a panda in a pink waistcoat, with a leaf behind the ear. */
function panda(): Model {
  const ink = '#3b3350', { c, headY, top, front, torsoY } = friend({ skin: '#fffaf2', top: '#fffaf2', sleeve: ink, glove: ink, trousers: ink, shoe: ink, sole: '#ffb7c8', eye: 0.085, face: { white: true, gap: 0.17 }, muzzle: { size: [0.3, 0.16, 0.07], color: '#ffffff', nose: ink } });
  c.pair('head', 0.23, 0.25, 0.02, 0.185, headY - 0.02, front - 0.002, ink, { bevel: 0.008, turn: [0, 0, 0.35] });
  c.pair(['earL', 'earR'], 0.25, 0.23, 0.16, 0.31, top + 0.03, -0.03, ink, { bevel: 0.075 }); c.pivot.earL = [0.28, top - 0.05, 0]; c.pivot.earR = [-0.28, top - 0.05, 0];
  c.pair('torso', 0.17, 0.4, 0.38, 0.165, torsoY - 0.005, 0, '#ff8fb5', { bevel: 0.03 }).pair('torso', 0.05, 0.05, 0.03, 0.12, torsoY - 0.08, 0.195, '#fff0b8', { bevel: 0.015 });
  c.box('head', 0.09, 0.26, 0.05, 0.2, top + 0.1, 0.12, '#58c46a', { bevel: 0.03, turn: [0, 0, -0.7] }).box('head', 0.08, 0.2, 0.05, 0.12, top + 0.1, 0.13, '#7fdc84', { bevel: 0.03, turn: [0, 0, 0.3] });
  c.box('head', 0.76, 0.08, 0.62, 0, top - 0.04, 0, '#ff7b93', { seat: 1, bevel: 0.03 });
  c.pivot.tail = [0, torsoY - 0.14, -0.18]; c.box('tail', 0.15, 0.15, 0.1, 0, torsoY - 0.13, -0.21, ink, { bevel: 0.05 });
  scarf(c, torsoY);
  return done(c);
}
/** Maple, a fox in a pine-green duffel coat, with a tail as big as itself. */
function fox(): Model {
  const fur = '#f47f45', cream = '#fff0d8', dark = '#5b3145', { c, headY, top, front, torsoY } = friend({ skin: fur, top: '#2d6b66', trousers: dark, shoe: dark, glove: dark, sole: cream, muzzle: { size: [0.26, 0.16, 0.16], color: cream, nose: '#3a2838' } });
  pointedEars(c, 0.25, top - 0.02, 0, fur, dark, cream);
  c.pair('head', 0.2, 0.2, 0.03, 0.235, headY - 0.18, front - 0.008, cream, { bevel: 0.012 }).pair('head', 0.05, 0.2, 0.34, 0.365, headY - 0.17, 0.1, cream, { bevel: 0.02 }).pair('head', 0.05, 0.1, 0.18, 0.37, headY - 0.05, 0.17, cream, { bevel: 0.02 });
  for (const y of [0.03, -0.1]) c.box('torso', 0.17, 0.045, 0.04, 0, torsoY + y, 0.185, cream, { bevel: 0.015 }).pair('torso', 0.05, 0.075, 0.05, 0.09, torsoY + y, 0.195, '#c98a52', { bevel: 0.02 });
  c.pivot.tail = [0, torsoY - 0.12, -0.17];
  c.box('tail', 0.17, 0.17, 0.24, 0, torsoY - 0.1, -0.28, fur, { bevel: 0.05 }).box('tail', 0.34, 0.42, 0.32, 0, torsoY + 0.07, -0.48, fur, { bevel: 0.1, turn: [-0.25, 0, 0] }).box('tail', 0.24, 0.22, 0.23, 0, torsoY + 0.34, -0.55, cream, { bevel: 0.08, turn: [-0.25, 0, 0] });
  // a beret on one side
  c.box('head', 0.4, 0.1, 0.4, 0.02, top + 0.03, 0.04, '#ff7b93', { seat: 1, bevel: 0.045, turn: [0, 0, -0.1] }).box('head', 0.05, 0.08, 0.05, 0.02, top + 0.11, 0.04, '#ff7b93', { seat: 1, bevel: 0.015 });
  scarf(c, torsoY);
  return done(c);
}
/** Pip, a frog with eyes on top of its head, in a raincoat and wellingtons, ready for any puddle. */
function frog(): Model {
  const skin = '#74d26a', pale = '#d8f7a8', { c, headY, top, front, torsoY } = friend({ head: [0.82, 0.46, 0.62], skin, top: '#ff86a4', trousers: '#ff86a4', shoe: '#8a62d8', sole: '#6c49b8', cheeks: '', eye: 0.095, face: { y: 1.27, z: 0.275, gap: 0.23, mouthY: 0.985, mouth: 1.25, white: true } });
  c.pair('head', 0.29, 0.29, 0.28, 0.23, top + 0.05, 0.12, skin, { bevel: 0.08 }).box('head', 0.72, 0.15, 0.04, 0, headY - 0.16, front - 0.005, pale, { bevel: 0.015 });
  c.pair('head', 0.13, 0.08, 0.02, 0.31, headY - 0.03, front, '#ff9aa8', { bevel: 0.008 }).pair('head', 0.035, 0.03, 0.02, 0.05, headY + 0.05, front, '#4da850', { bevel: 0.008 });
  for (const [x, y, z] of [[0.05, 0.005, -0.16], [-0.2, 0.005, -0.1], [0.24, 0.005, -0.2]]) c.box('head', 0.13, 0.03, 0.12, x, top + y, z, '#55b957', { bevel: 0.014 });
  c.box('torso', 0.54, 0.16, 0.42, 0, torsoY - 0.19, 0, '#ff86a4', { bevel: 0.04 }).box('torso', 0.04, 0.38, 0.03, 0, torsoY - 0.03, 0.18, '#e0628a', { bevel: 0.01 });
  for (const y of [0.05, -0.08]) c.box('torso', 0.07, 0.07, 0.04, -0.07, torsoY + y, 0.19, '#fff0b8', { bevel: 0.02 });
  c.pair('torso', 0.13, 0.05, 0.03, 0.15, torsoY - 0.15, 0.215, '#e0628a', { bevel: 0.01 });
  scarf(c, torsoY);
  // a paper boat for a hat
  c.box('head', 0.3, 0.1, 0.18, 0, top + 0.05, -0.13, '#ff7b93', { seat: 1, bevel: 0.03 }).box('head', 0.15, 0.14, 0.1, 0, top + 0.15, -0.13, '#ff7b93', { seat: 1, bevel: 0.03 });
  return done(c, 1.55);
}
/** Cog, a robot somebody built out of a biscuit tin: a lamp on its head and a wind-up key in its back. */
function robot(): Model {
  const tin = '#d5deee', dark = '#5a678f', { c, headY, top, front, torsoY } = friend({ skin: tin, top: '#8fd3c8', sleeve: dark, glove: '#ff9f7a', trousers: dark, shoe: '#ff9f7a', sole: dark, cheeks: '#ff8fa8', eye: 0.095, face: { ink: '#7ff5e4', z: 0.325, gap: 0.14 } });
  c.box('head', 0.6, 0.42, 0.04, 0, headY - 0.03, front, '#2d3354', { bevel: 0.015 });
  c.pair(['earL', 'earR'], 0.09, 0.26, 0.26, 0.41, headY, 0, '#ff9f7a', { bevel: 0.03 }).pair(['earL', 'earR'], 0.06, 0.13, 0.13, 0.47, headY, 0, '#fff0b8', { bevel: 0.02 }); c.pivot.earL = [0.37, headY, 0]; c.pivot.earR = [-0.37, headY, 0];
  c.pair('head', 0.05, 0.05, 0.03, 0.32, headY + 0.23, front - 0.01, dark, { bevel: 0.015 });
  c.box('head', 0.76, 0.07, 0.62, 0, top - 0.02, 0, '#ff7b93', { seat: 1, bevel: 0.025 }).box('head', 0.05, 0.16, 0.05, 0, top + 0.08, 0, dark, { bevel: 0.01 }).box('head', 0.17, 0.17, 0.17, 0, top + 0.22, 0, '#ff7b93', { seat: 1, glow: 0.5, bevel: 0.05 });
  c.box('torso', 0.33, 0.24, 0.03, 0, torsoY - 0.05, 0.175, '#eefaf5', { bevel: 0.01 });
  for (const [x, color] of [[-0.09, '#ff6f7d'], [0, '#ffd84a'], [0.09, '#6fd06a']] as const) c.box('torso', 0.06, 0.06, 0.03, x, torsoY - 0.02, 0.19, color, { bevel: 0.015, glow: 0.3 });
  c.box('torso', 0.2, 0.03, 0.02, 0, torsoY - 0.1, 0.19, dark, { bevel: 0.006 });
  c.pivot.tail = [0, torsoY, -0.2];
  c.box('tail', 0.06, 0.06, 0.16, 0, torsoY, -0.24, dark, { bevel: 0.015 }).pair('tail', 0.15, 0.2, 0.05, 0.1, torsoY, -0.33, '#ffd84a', { bevel: 0.02 });
  scarf(c, torsoY);
  return done(c);
}
/** Ember, a small raspberry dragon whose wings are still too short to be of any use. */
function dragon(): Model {
  const skin = '#d95f92', belly = '#ffe6bd', wing = '#ffac8a', { c, headY, top, front, torsoY } = friend({ skin, top: skin, trousers: skin, shoe: skin, sole: belly, cheeks: '#ffb0b8', muzzle: { size: [0.42, 0.2, 0.13], color: '#ec85ad' } });
  c.pair('head', 0.045, 0.04, 0.03, 0.09, headY - 0.07, front + 0.11, '#a63c6d', { bevel: 0.015 });
  c.pair(['earL', 'earR'], 0.13, 0.16, 0.13, 0.25, top + 0.05, -0.05, belly, { bevel: 0.04, turn: [-0.2, 0, -0.25] }).pair(['earL', 'earR'], 0.09, 0.12, 0.09, 0.29, top + 0.17, -0.09, '#ffd08a', { bevel: 0.03, turn: [-0.4, 0, -0.25] }); c.pivot.earL = [0.24, top, 0]; c.pivot.earR = [-0.24, top, 0];
  for (const [y, z, s] of [[top + 0.05, 0.14, 0.15], [top + 0.06, -0.06, 0.18], [top - 0.03, -0.27, 0.16]]) c.box('head', 0.08, s, s, 0, y, z, wing, { bevel: 0.025, turn: [Math.PI / 4, 0, 0] });
  c.box('torso', 0.3, 0.36, 0.03, 0, torsoY - 0.03, 0.175, belly, { bevel: 0.012 });
  for (const y of [-0.12, -0.02]) c.box('torso', 0.28, 0.02, 0.03, 0, torsoY + y, 0.182, '#f3c58f', { bevel: 0.006 });
  c.pair('torso', 0.32, 0.09, 0.05, 0.27, torsoY + 0.17, -0.23, skin, { bevel: 0.02, turn: [0, 0.4, 0.45] }).pair('torso', 0.26, 0.22, 0.03, 0.28, torsoY + 0.05, -0.23, wing, { bevel: 0.012, turn: [0, 0.4, 0.3] });
  c.pivot.tail = [0, torsoY - 0.14, -0.16];
  c.box('tail', 0.24, 0.2, 0.28, 0, torsoY - 0.14, -0.27, skin, { bevel: 0.05 }).box('tail', 0.16, 0.15, 0.26, 0, torsoY - 0.16, -0.48, skin, { bevel: 0.04 }).box('tail', 0.2, 0.2, 0.08, 0, torsoY - 0.1, -0.64, wing, { bevel: 0.025, turn: [0, 0, Math.PI / 4] });
  scarf(c, torsoY);
  c.box('head', 0.77, 0.07, 0.12, 0, headY + 0.2, 0.25, '#ff7b93', { seat: 1, bevel: 0.025 }).box('head', 0.14, 0.14, 0.04, 0, headY + 0.2, 0.32, '#fff6d8', { seat: 1, bevel: 0.02, turn: [0, 0, Math.PI / 4] });
  return done(c);
}
/** Pebble, a penguin in ear muffs and a bow tie, dressed up for every occasion. */
function penguin(): Model {
  const coat = '#43508c', snow = '#fffdf6', orange = '#ffa63d', { c, headY, top, front, torsoY } = friend({ skin: coat, top: coat, glove: coat, trousers: coat, shoe: orange, sole: '#e58528', cheeks: '#ffb0bf', arm: [0.15, 0.32], face: { mouthZ: 0.34, mouth: 0.01, z: 0.315 } });
  c.box('head', 0.6, 0.38, 0.03, 0, headY - 0.07, front - 0.005, snow, { bevel: 0.012 }).pair('head', 0.24, 0.13, 0.03, 0.15, headY + 0.13, front - 0.005, snow, { bevel: 0.012 });
  c.box('torso', 0.36, 0.38, 0.04, 0, torsoY - 0.03, 0.17, snow, { bevel: 0.015 });
  // the beak is its mouth
  c.pivot.smile = c.pivot.open = c.pivot.oh = [0, headY - 0.13, front];
  c.box('head', 0.2, 0.08, 0.15, 0, headY - 0.1, front + 0.06, orange, { bevel: 0.03 }).box('open', 0.17, 0.05, 0.12, 0, headY - 0.2, front + 0.05, '#e58528', { bevel: 0.02, turn: [0.4, 0, 0] }).box('oh', 0.15, 0.05, 0.12, 0, headY - 0.175, front + 0.05, '#e58528', { bevel: 0.02, turn: [0.25, 0, 0] }).box('smile', 0.16, 0.04, 0.12, 0, headY - 0.15, front + 0.05, '#e58528', { bevel: 0.015 });
  c.pair('head', 0.16, 0.3, 0.3, 0.42, headY, 0, '#ff7b93', { seat: 1, bevel: 0.07 }).box('head', 0.8, 0.07, 0.1, 0, top + 0.03, 0, '#fff6d8', { bevel: 0.025 }).pair('head', 0.07, 0.3, 0.1, 0.395, top - 0.1, 0, '#fff6d8', { bevel: 0.02 });
  c.box('head', 0.09, 0.2, 0.09, 0.03, top + 0.11, -0.04, coat, { bevel: 0.03, turn: [-0.3, 0, -0.3] }).box('head', 0.08, 0.16, 0.08, -0.05, top + 0.09, -0.04, coat, { bevel: 0.03, turn: [-0.3, 0, 0.35] });
  c.pair('torso', 0.16, 0.14, 0.07, 0.1, torsoY + 0.13, 0.21, '#ff7b93', { seat: 1, bevel: 0.03, turn: [0, 0, 0.25] }).box('torso', 0.08, 0.09, 0.09, 0, torsoY + 0.13, 0.21, '#ff7b93', { seat: 1, bevel: 0.025 });
  c.pivot.tail = [0, torsoY - 0.15, -0.17]; c.box('tail', 0.2, 0.08, 0.2, 0, torsoY - 0.16, -0.24, coat, { bevel: 0.03, turn: [0.4, 0, 0] });
  return done(c, 1.55);
}

/** Marlow, the grown-up: long coat, round glasses, a bobble hat somebody knitted. */
function grownup(): Model {
  const { c, headY, top, front, torsoY } = person({
    leg: 0.6, torso: [0.6, 0.62, 0.4], head: [0.68, 0.58, 0.58], arm: [0.19, 0.5], stance: 0.15, shoulder: 0.4,
    skin: '#e9b48c', top: '#2e7f86', topUnder: '#25666f', sleeve: '#2e7f86', glove: '#e9b48c', trousers: '#4a4366', shoe: '#a5573a', sole: '#f3e3c8', eye: 0.085, cheeks: '#f0907c',
  });
  c.box('torso', 0.66, 0.34, 0.45, 0, torsoY - 0.37, 0, '#25666f', { bevel: 0.05 }).box('torso', 0.2, 0.86, 0.02, 0, torsoY - 0.1, 0.22, '#fff0d6', { bevel: 0.008 });
  c.pair('torso', 0.05, 0.05, 0.03, 0.14, torsoY + 0.02, 0.21, '#ffd84a', { bevel: 0.01 }).pair('torso', 0.05, 0.05, 0.03, 0.14, torsoY - 0.16, 0.21, '#ffd84a', { bevel: 0.01 }).pair('torso', 0.17, 0.05, 0.04, 0.21, torsoY - 0.34, 0.225, '#43a0a3', { bevel: 0.015 });
  c.box('torso', 0.56, 0.16, 0.5, 0, torsoY + 0.29, 0.01, '#ffd84a', { seat: 1, bevel: 0.06 }).box('torso', 0.16, 0.36, 0.06, -0.14, torsoY + 0.08, 0.235, '#ffd84a', { seat: 1, bevel: 0.025, turn: [0, 0, -0.08] });
  const hair = '#b8502f';
  c.box('head', 0.75, 0.4, 0.4, 0, headY - 0.01, -0.13, hair, { bevel: 0.1 }).pair('head', 0.14, 0.26, 0.2, 0.34, headY - 0.02, 0.08, hair, { bevel: 0.05 }).pair('head', 0.2, 0.2, 0.2, 0.27, headY - 0.22, -0.2, '#cb6238', { bevel: 0.07 });
  // bobble hat
  c.box('head', 0.78, 0.16, 0.7, 0, top - 0.05, 0, '#fff0d6', { bevel: 0.035 }).box('head', 0.7, 0.28, 0.62, 0, top + 0.13, 0, '#ffd84a', { seat: 1, bevel: 0.06 }).box('head', 0.26, 0.24, 0.26, 0, top + 0.34, 0, '#ffffff', { bevel: 0.09 });
  // glasses
  const y = headY - 0.035, z = front + 0.035;
  for (const s of [-1, 1]) {
    c.box('head', 0.22, 0.025, 0.03, s * 0.143, y + 0.1, z, '#4b2f3f', { bevel: 0.008 }).box('head', 0.22, 0.025, 0.03, s * 0.143, y - 0.1, z, '#4b2f3f', { bevel: 0.008 });
    c.pair('head', 0.025, 0.2, 0.03, 0.143 + s * 0.105, y, z, '#4b2f3f', { bevel: 0.008 });
  }
  c.box('head', 0.08, 0.025, 0.03, 0, y + 0.03, z, '#4b2f3f', { bevel: 0.008 }).box('head', 0.1, 0.07, 0.07, 0, headY - 0.1, front + 0.01, '#dd9c78', { bevel: 0.02 });
  ring(c, 0.55);
  return finish(c, 'person', 2.15, 0.6, 0.42);
}

/** Drowsy, a sleepwalker: lilac, one tooth, striped pyjamas, a nightcap and bunny slippers. */
function zombie(): Model {
  const { c, headY, top, front, torsoY } = person({
    leg: 0.42, torso: [0.52, 0.52, 0.36], head: [0.72, 0.62, 0.6], arm: [0.18, 0.4], stance: 0.135, shoulder: 0.35,
    skin: '#c9b2ea', top: '#fff3dc', sleeve: '#fff3dc', glove: '#c9b2ea', trousers: '#fff3dc', shoe: '#ffb3cf', sole: '#ffffff', eye: 0.11, cheeks: '#ee9bc4',
  });
  const stripe = '#ff8a7a', thin = { bevel: 0.012 };
  for (const y of [-0.18, -0.02, 0.14]) c.box('torso', 0.535, 0.07, 0.375, 0, torsoY + y, 0, stripe, thin);
  for (const y of [0.24, 0.36]) c.pair(['legL', 'legR'], 0.235, 0.055, 0.26, 0.135, y, 0, stripe, thin);
  for (const y of [0.0, 0.14, 0.27]) c.pair(['armL', 'armR'], 0.195, 0.055, 0.195, 0.35, torsoY + 0.16 - y, 0, stripe, thin);
  c.box('torso', 0.07, 0.07, 0.03, 0, torsoY + 0.06, 0.195, '#8f6bea', thin).box('torso', 0.07, 0.07, 0.03, 0, torsoY - 0.1, 0.195, '#8f6bea', thin);
  // bunny slippers: ears and a nose
  c.pair(['legL', 'legR'], 0.05, 0.14, 0.04, 0.18, 0.2, 0.16, '#ffb3cf', { bevel: 0.015, turn: [-0.5, 0, 0] }).pair(['legL', 'legR'], 0.05, 0.14, 0.04, 0.09, 0.2, 0.16, '#ffb3cf', { bevel: 0.015, turn: [-0.5, 0, 0] }).pair(['legL', 'legR'], 0.05, 0.04, 0.03, 0.135, 0.1, 0.225, '#d85c8a', thin);
  // heavy eyelids, tufts, one tooth
  c.pair('head', 0.2, 0.09, 0.05, 0.151, headY + 0.045, front + 0.012, '#a98cd6', { bevel: 0.015, turn: [0, 0, -0.12] }).box('head', 0.05, 0.055, 0.03, 0.05, headY - 0.235, front + 0.02, '#ffffff', thin);
  c.pair(['earL', 'earR'], 0.09, 0.18, 0.14, 0.39, headY - 0.03, 0, '#b89ee0', { bevel: 0.03 }); c.pivot.earL = [0.36, headY, 0]; c.pivot.earR = [-0.36, headY, 0];
  c.box('head', 0.24, 0.1, 0.1, -0.12, top - 0.02, 0.27, '#6b4a9e', { turn: [0.3, 0, 0.3] });
  // nightcap flops to one side
  c.box('head', 0.78, 0.14, 0.66, 0, top - 0.01, -0.02, '#ffffff', { bevel: 0.03 }).box('head', 0.64, 0.24, 0.54, 0.02, top + 0.14, -0.02, '#5b8def', { bevel: 0.05 }).box('head', 0.44, 0.24, 0.4, 0.16, top + 0.29, -0.03, '#6d9cf5', { bevel: 0.045, turn: [0, 0, -0.4] });
  c.box('head', 0.3, 0.16, 0.24, 0.4, top + 0.24, -0.03, '#5b8def', { bevel: 0.05, turn: [0, 0, -1] }).box('head', 0.19, 0.19, 0.19, 0.5, top + 0.08, -0.03, '#ffd84a', { bevel: 0.06 });
  ring(c, 0.52);
  return finish(c, 'person', 1.75, 0.42, 0.38);
}

interface Beast { leg: number; legW: number; body: Vec; bodyColor: string; under: string; legColor: string; foot: string; stance: [number, number]; head: Vec; headAt: Vec; headColor: string; eye: number; cheeks: string; snout?: { size: Vec; color: string; y: number }; mouthDrop?: number }
function beast(p: Beast): { c: Clay; hx: Vec; front: number; bodyY: number } {
  const c = new Clay(), bodyY = p.leg + p.body[1] / 2 - 0.02, [x, z] = p.stance;
  c.pivot.torso = [0, p.leg, -p.body[2] * 0.3]; c.pivot.head = [p.headAt[0], p.headAt[1] - p.head[1] * 0.25, p.headAt[2] - p.head[2] * 0.45];
  c.pivot.armL = [x, p.leg + 0.05, z]; c.pivot.armR = [-x, p.leg + 0.05, z]; c.pivot.legL = [x, p.leg + 0.05, -z]; c.pivot.legR = [-x, p.leg + 0.05, -z];
  c.pivot.tail = [0, bodyY + p.body[1] * 0.2, -p.body[2] / 2];
  c.box('torso', ...p.body, 0, bodyY, 0, p.bodyColor, { bevel: 0.08, under: p.under });
  for (const [b, zz] of [[['armL', 'armR'], z], [['legL', 'legR'], -z]] as [[Bone, Bone], number][]) {
    c.pair(b, p.legW, p.leg + 0.04, p.legW, x, p.leg / 2 + 0.04, zz, p.legColor).pair(b, p.legW * 1.15, 0.1, p.legW * 1.25, x, 0.052, zz + 0.02, p.foot);
  }
  c.box('head', ...p.head, ...p.headAt, p.headColor, { bevel: 0.08 });
  let front = p.headAt[2] + p.head[2] / 2;
  const s = p.snout, eyeY = p.headAt[1] + p.head[1] * 0.1;
  if (s) c.box('head', ...s.size, 0, p.headAt[1] + s.y, front + s.size[2] / 2 - 0.02, s.color, { bevel: 0.05 });
  face(c, { y: eyeY, z: front, gap: p.head[0] * 0.25, size: p.eye, mouthY: p.headAt[1] + (p.mouthDrop ?? -p.head[1] * 0.3), mouthZ: s ? front + s.size[2] - 0.02 : front, cheeks: p.cheeks, mouth: 0.8 });
  if (s) front += s.size[2] - 0.02;
  tools(c, [0, p.headAt[1] - p.head[1] * 0.4, front + 0.04], 0.75);
  ring(c, Math.max(0.42, p.body[0] / 2 + 0.14), p.body[2] / 2 + 0.2);
  return { c, hx: p.headAt, front, bodyY };
}

/** Dusk, a wolf with a neckerchief and a tail like a duster, more puppy than wolf. */
function wolf(): Model {
  const { c, hx, front, bodyY } = beast({
    leg: 0.32, legW: 0.15, body: [0.46, 0.42, 0.78], bodyColor: '#6f78b8', under: '#9aa3d8', legColor: '#6f78b8', foot: '#fff0dc', stance: [0.14, 0.27],
    head: [0.6, 0.5, 0.46], headAt: [0, 0.83, 0.48], headColor: '#7b85c6', eye: 0.095, cheeks: '#c78fc6', snout: { size: [0.32, 0.22, 0.2], color: '#fff0dc', y: -0.11 }, mouthDrop: -0.16,
  });
  c.box('head', 0.13, 0.09, 0.07, 0, hx[1] - 0.02, front + 0.02, EYE, { bevel: 0.025 }).box('torso', 0.52, 0.44, 0.24, 0, bodyY + 0.04, 0.3, '#fff0dc', { bevel: 0.09 });
  c.pair('head', 0.16, 0.22, 0.2, 0.3, hx[1] - 0.12, hx[2] + 0.04, '#fff0dc', { bevel: 0.05, turn: [0, 0, 0.35] });
  c.pair(['earL', 'earR'], 0.28, 0.17, 0.13, 0.21, hx[1] + 0.29, hx[2] - 0.06, '#5d66a6', { bevel: 0.015, turn: [0, 0, -0.2] }).pair(['earL', 'earR'], 0.2, 0.12, 0.125, 0.236, hx[1] + 0.415, hx[2] - 0.06, '#5d66a6', { bevel: 0.012, turn: [0, 0, -0.2] });
  c.pair(['earL', 'earR'], 0.115, 0.1, 0.115, 0.258, hx[1] + 0.515, hx[2] - 0.06, '#4b5390', { bevel: 0.012, turn: [0, 0, -0.2] }).pair(['earL', 'earR'], 0.14, 0.15, 0.03, 0.215, hx[1] + 0.31, hx[2] + 0.01, '#ffb3c6', { bevel: 0.01, turn: [0, 0, -0.2] });
  c.pivot.earL = [0.19, hx[1] + 0.2, hx[2] - 0.06]; c.pivot.earR = [-0.19, hx[1] + 0.2, hx[2] - 0.06];
  c.box('tail', 0.2, 0.2, 0.26, 0, bodyY + 0.14, -0.46, '#6f78b8', { bevel: 0.05, turn: [0.5, 0, 0] }).box('tail', 0.3, 0.3, 0.46, 0, bodyY + 0.27, -0.7, '#5d66a6', { bevel: 0.07, turn: [0.6, 0, 0] }).box('tail', 0.22, 0.22, 0.2, 0, bodyY + 0.42, -0.93, '#fff0dc', { bevel: 0.06, turn: [0.6, 0, 0] });
  c.box('torso', 0.57, 0.13, 0.36, 0, bodyY + 0.12, 0.29, '#ff7b93', { seat: 1, bevel: 0.03 }).box('torso', 0.2, 0.2, 0.05, 0, bodyY - 0.01, 0.46, '#ff7b93', { seat: 1, bevel: 0.02, turn: [0, 0, Math.PI / 4] });
  return finish(c, 'beast', 1.35, 0.32, 0.5);
}
/** Cumulus, a sheep made of cloud. */
function sheep(): Model {
  const wool = '#fffaf2', { c, hx, bodyY } = beast({
    leg: 0.28, legW: 0.14, body: [0.62, 0.52, 0.82], bodyColor: wool, under: '#f0dff0', legColor: '#7a6a9c', foot: '#4f4470', stance: [0.17, 0.25],
    head: [0.46, 0.44, 0.36], headAt: [0, 0.82, 0.52], headColor: '#8d7cb2', eye: 0.09, cheeks: '#e58fb8',
  });
  for (const [x, y, z, s] of [[0.2, 0.24, 0.2, 0.36], [-0.2, 0.26, 0.05, 0.38], [0.18, 0.25, -0.22, 0.36], [-0.16, 0.22, -0.28, 0.34], [0.32, 0, 0.12, 0.3], [-0.32, 0.02, 0.18, 0.3], [0.32, 0.02, -0.2, 0.32], [-0.33, -0.02, -0.16, 0.32], [0, 0.05, -0.42, 0.34]]) c.box('torso', s, s, s, x, bodyY + y, z, wool, { bevel: 0.1, under: '#f3e6f3' });
  c.box('head', 0.5, 0.2, 0.34, 0, hx[1] + 0.23, hx[2] - 0.04, wool, { bevel: 0.08 }).box('head', 0.24, 0.2, 0.24, 0.1, hx[1] + 0.35, hx[2], wool, { bevel: 0.08 }).box('head', 0.22, 0.18, 0.24, -0.12, hx[1] + 0.33, hx[2] - 0.02, wool, { bevel: 0.08 });
  c.pair(['earL', 'earR'], 0.24, 0.12, 0.1, 0.32, hx[1] + 0.08, hx[2] - 0.05, '#7a6a9c', { bevel: 0.04, turn: [0, 0, -0.35] });
  c.pivot.earL = [0.22, hx[1] + 0.1, hx[2] - 0.05]; c.pivot.earR = [-0.22, hx[1] + 0.1, hx[2] - 0.05];
  c.box('tail', 0.2, 0.2, 0.16, 0, bodyY + 0.12, -0.6, wool, { bevel: 0.07 }).box('torso', 0.36, 0.1, 0.12, 0, bodyY + 0.02, 0.44, '#5ad0b8', { seat: 1 }).box('torso', 0.12, 0.13, 0.1, 0, bodyY - 0.07, 0.49, '#ffd84a', { bevel: 0.03 });
  return finish(c, 'beast', 1.3, 0.28, 0.6);
}
/** Truffle, an apricot pig with patches and muddy boots. */
function pig(): Model {
  const { c, hx, front, bodyY } = beast({
    leg: 0.22, legW: 0.17, body: [0.62, 0.52, 0.78], bodyColor: '#ffb08a', under: '#ff9a86', legColor: '#ffb08a', foot: '#7b4f3c', stance: [0.18, 0.24],
    head: [0.6, 0.5, 0.4], headAt: [0, 0.62, 0.5], headColor: '#ffbd99', eye: 0.09, cheeks: '#ff8180', snout: { size: [0.28, 0.19, 0.12], color: '#ff8f86', y: -0.04 }, mouthDrop: -0.19,
  });
  // the mouth is under the snout, on the face itself
  c.pivot.smile = c.pivot.open = c.pivot.oh = [0, hx[1] - 0.19, front];
  c.pair('head', 0.055, 0.08, 0.03, 0.06, hx[1] - 0.04, front + 0.005, '#a8484f', { bevel: 0.015 });
  c.pair(['earL', 'earR'], 0.2, 0.2, 0.07, 0.24, hx[1] + 0.27, hx[2] + 0.06, '#ff9a86', { bevel: 0.03, turn: [0.5, 0, -0.35] }); c.pivot.earL = [0.22, hx[1] + 0.2, hx[2]]; c.pivot.earR = [-0.22, hx[1] + 0.2, hx[2]];
  c.box('torso', 0.27, 0.06, 0.3, 0.14, bodyY + 0.245, -0.12, '#c9694f', { bevel: 0.02 }).box('torso', 0.05, 0.24, 0.24, -0.3, bodyY + 0.02, 0.05, '#c9694f', { bevel: 0.02 }).box('head', 0.24, 0.2, 0.03, 0.15, hx[1] + 0.07, hx[2] + 0.19, '#e98d6c', { bevel: 0.01 });
  c.box('tail', 0.07, 0.07, 0.14, 0, bodyY + 0.12, -0.45, '#ff8f86', { bevel: 0.02 }).box('tail', 0.07, 0.16, 0.07, 0.03, bodyY + 0.19, -0.52, '#ff8f86', { bevel: 0.02 }).box('tail', 0.13, 0.07, 0.07, -0.02, bodyY + 0.26, -0.52, '#ff8f86', { bevel: 0.02 });
  c.box('torso', 0.65, 0.1, 0.16, 0, bodyY + 0.02, 0.32, '#5b8def', { seat: 1, bevel: 0.03 });
  return finish(c, 'beast', 1.05, 0.22, 0.6);
}
/** Pom, a chicken that is nearly a ball, with a tail like a fan. */
function chicken(): Model {
  const c = new Clay();
  c.pivot.torso = [0, 0.2, 0]; c.pivot.head = [0, 0.58, 0.1]; c.pivot.legL = [0.12, 0.24, 0]; c.pivot.legR = [-0.12, 0.24, 0];
  c.pivot.armL = [0.27, 0.5, 0.02]; c.pivot.armR = [-0.27, 0.5, 0.02]; c.pivot.tail = [0, 0.48, -0.24];
  c.box('torso', 0.5, 0.42, 0.5, 0, 0.4, 0, '#fff4dc', { bevel: 0.11, under: '#ffd9a0' });
  c.pair(['armL', 'armR'], 0.09, 0.26, 0.34, 0.285, 0.39, 0, '#ffc77d', { bevel: 0.035 }).pair(['armL', 'armR'], 0.07, 0.1, 0.12, 0.285, 0.3, -0.18, '#ffb057', { bevel: 0.03 });
  c.pair(['legL', 'legR'], 0.06, 0.2, 0.06, 0.12, 0.12, 0, '#ff8a3c', { bevel: 0.015 }).pair(['legL', 'legR'], 0.15, 0.05, 0.2, 0.12, 0.028, 0.05, '#ff8a3c', { bevel: 0.015 });
  c.box('head', 0.42, 0.36, 0.38, 0, 0.73, 0.1, '#fff9ea', { bevel: 0.09 });
  c.box('head', 0.09, 0.15, 0.13, 0, 0.94, 0.17, '#ff5a6e', { bevel: 0.03 }).box('head', 0.09, 0.19, 0.13, 0, 0.95, 0.06, '#ff5a6e', { bevel: 0.03 }).box('head', 0.09, 0.12, 0.12, 0, 0.92, -0.05, '#ff5a6e', { bevel: 0.03 });
  face(c, { y: 0.77, z: 0.29, gap: 0.12, size: 0.07, mouthY: 0.69, mouthZ: 0.27, cheeks: '#ffb0a0', mouth: 0.01 });
  // the beak is its mouth: closed, or open
  c.pivot.smile = c.pivot.open = c.pivot.oh = [0, 0.7, 0.29];
  c.box('head', 0.15, 0.07, 0.15, 0, 0.71, 0.34, '#ffb02e', { bevel: 0.025 }).box('open', 0.13, 0.05, 0.12, 0, 0.62, 0.33, '#f08a1e', { bevel: 0.02, turn: [0.45, 0, 0] }).box('oh', 0.12, 0.05, 0.12, 0, 0.64, 0.33, '#f08a1e', { bevel: 0.02, turn: [0.3, 0, 0] }).box('smile', 0.12, 0.04, 0.12, 0, 0.665, 0.33, '#f08a1e', { bevel: 0.015 });
  c.box('head', 0.08, 0.1, 0.06, 0, 0.6, 0.3, '#ff5a6e', { bevel: 0.025 });
  ['#ff8fa8', '#5ad0b8', '#ffb057', '#5ad0b8', '#ff8fa8'].forEach((color, i) => { const a = (i - 2) * 0.42; c.box('tail', 0.11, 0.36, 0.06, Math.sin(a) * 0.2, 0.5 + Math.cos(a) * 0.2, -0.31, color, { bevel: 0.03, turn: [-0.35, 0, -a] }); });
  c.box('torso', 0.44, 0.08, 0.42, 0, 0.58, 0.05, '#5b8def', { seat: 1, bevel: 0.03 });
  tools(c, [0, 0.66, 0.42], 0.6);
  ring(c, 0.4);
  return finish(c, 'bird', 1, 0.2, 0.5);
}

/** Nugget, a miner with a plaited copper beard and a helmet lamp. */
function miner(): Model {
  const beard = '#c8643a', { c, headY, top, front, torsoY } = friend({ skin: '#e9b08c', top: '#8d5ac2', trousers: '#4b3b63', shoe: '#33283f', glove: '#f2c14e' });
  c.box('head', 0.62, 0.17, 0.1, 0, headY - 0.27, front, beard, { bevel: 0.04 }).pair('head', 0.1, 0.32, 0.12, 0.33, headY - 0.14, front - 0.04, beard, { bevel: 0.03 }).pair('head', 0.13, 0.2, 0.1, 0.13, headY - 0.41, front + 0.01, beard, { bevel: 0.04 });
  c.box('head', 0.84, 0.08, 0.72, 0, top - 0.05, 0.02, '#ff7b93', { seat: 1, bevel: 0.03 }).box('head', 0.66, 0.2, 0.56, 0, top + 0.06, 0, '#ff7b93', { seat: 1, bevel: 0.07 });
  c.box('head', 0.2, 0.2, 0.1, 0, top + 0.06, 0.31, '#5a5470', { bevel: 0.04 }).box('head', 0.13, 0.13, 0.05, 0, top + 0.06, 0.37, '#fff3b0', { glow: 0.9, bevel: 0.03 });
  c.box('torso', 0.49, 0.08, 0.37, 0, torsoY - 0.13, 0, '#33283f', { bevel: 0.02 }).box('torso', 0.12, 0.1, 0.05, 0, torsoY - 0.13, 0.19, '#f2c14e', { bevel: 0.02 });
  scarf(c, torsoY);
  return done(c);
}
/** Sprig, a gardener with lilac bunches and a flowerpot for a hat. */
function gardener(): Model {
  const hair = '#b79af0', { c, headY, top, front, torsoY } = friend({ skin: '#8f5a3c', top: '#ffd35c', trousers: '#3d7fb8', shoe: '#e8604c', cheeks: '#d9705a' });
  c.box('head', 0.78, 0.15, 0.64, 0, top - 0.05, 0, hair, { bevel: 0.05 }).box('head', 0.77, 0.4, 0.2, 0, headY + 0.06, -0.23, hair, { bevel: 0.06 }).box('head', 0.3, 0.1, 0.04, -0.16, top - 0.13, front, hair, { bevel: 0.015 });
  c.pair(['earL', 'earR'], 0.2, 0.34, 0.2, 0.46, headY - 0.12, -0.08, hair, { bevel: 0.07 }); c.pivot.earL = [0.38, headY, -0.08]; c.pivot.earR = [-0.38, headY, -0.08];
  c.box('head', 0.36, 0.2, 0.36, 0, top + 0.1, -0.02, '#ff7b93', { seat: 1, bevel: 0.04 }).box('head', 0.44, 0.08, 0.44, 0, top + 0.21, -0.02, '#ff7b93', { seat: 1, bevel: 0.025 });
  c.box('head', 0.05, 0.2, 0.05, 0, top + 0.34, -0.02, '#4fa85a', { bevel: 0.015 }).pair('head', 0.14, 0.05, 0.08, 0.09, top + 0.32, -0.02, '#6fd06a', { bevel: 0.02, turn: [0, 0, 0.5] }).box('head', 0.17, 0.17, 0.1, 0, top + 0.48, -0.02, '#ffffff', { bevel: 0.05 }).box('head', 0.08, 0.08, 0.12, 0, top + 0.48, -0.02, '#ffb02e', { bevel: 0.03 });
  c.box('torso', 0.32, 0.26, 0.03, 0, torsoY - 0.06, 0.18, '#3d7fb8', { bevel: 0.015 });
  scarf(c, torsoY);
  return done(c);
}
/** Boulder, a little stone golem with crystals on its head and moss on its shoulders. */
function golem(): Model {
  const stone = '#9aa3b8', dark = '#737c94', gem = '#7ff0ff', { c, headY, top, front, torsoY } = friend({ skin: stone, top: dark, trousers: dark, shoe: stone, glove: stone, sole: '#59617a', cheeks: '#c9a5e8' });
  c.box('head', 0.62, 0.09, 0.07, 0, headY + 0.13, front, dark, { bevel: 0.025 }).box('head', 0.76, 0.08, 0.62, 0, top - 0.04, 0, '#ff7b93', { seat: 1, bevel: 0.03 });
  for (const [x, h, tilt] of [[0, 0.4, 0], [-0.17, 0.27, 0.35], [0.17, 0.3, -0.35]] as const) c.box('head', 0.14, h, 0.14, x, top + h / 2 - 0.02, -0.02, gem, { glow: 0.5, bevel: 0.045, turn: [0, 0.6, tilt] });
  c.pair('torso', 0.2, 0.08, 0.36, 0.2, torsoY + 0.24, -0.03, '#6cc46a', { bevel: 0.03 }).box('torso', 0.15, 0.15, 0.05, 0, torsoY - 0.05, 0.18, gem, { glow: 0.6, bevel: 0.03, turn: [0, 0, Math.PI / 4] });
  scarf(c, torsoY);
  return done(c);
}

/** Zippy, a cheetah on roller skates with a racing helmet and a lightning bolt on the vest. */
function cheetah(): Model {
  const fur = '#ffc65c', spot = '#8a4f2c', { c, headY, top, front, torsoY } = friend({ skin: fur, top: '#7be0c0', sleeve: fur, trousers: '#46406e', shoe: '#ffffff', sole: '#46406e', muzzle: { size: [0.3, 0.17, 0.09], color: '#fff6e2', nose: '#4a2c2c' } });
  c.pair(['earL', 'earR'], 0.2, 0.18, 0.12, 0.31, top + 0.04, -0.08, fur, { bevel: 0.06 }); c.pivot.earL = [0.28, top - 0.04, -0.08]; c.pivot.earR = [-0.28, top - 0.04, -0.08];
  c.pair('head', 0.035, 0.18, 0.02, 0.1, headY - 0.15, front, spot, { bevel: 0.006, turn: [0, 0, 0.25] });
  for (const [y, z] of [[0.12, 0.12], [-0.04, -0.04], [0.1, -0.16], [-0.17, 0.1]]) c.pair('head', 0.02, 0.08, 0.08, 0.37, headY + y, z, spot, { bevel: 0.006 });
  // an open helmet with a stripe
  c.box('head', 0.6, 0.15, 0.58, 0, top + 0.05, -0.01, '#ff7b93', { seat: 1, bevel: 0.06 }).box('head', 0.13, 0.17, 0.6, 0, top + 0.055, -0.01, '#ffffff', { bevel: 0.05 });
  c.box('torso', 0.07, 0.15, 0.03, 0.03, torsoY + 0.01, 0.185, '#46406e', { bevel: 0.01, turn: [0, 0, -0.5] }).box('torso', 0.07, 0.15, 0.03, -0.02, torsoY - 0.1, 0.185, '#46406e', { bevel: 0.01, turn: [0, 0, -0.5] });
  c.pivot.jet = [0, 0.2, -0.3];
  c.pair('jet', 0.07, 0.06, 0.75, 0.13, 0.14, -0.72, '#ffe98a', { glow: 0.9, bevel: 0.02 }).pair('jet', 0.05, 0.05, 0.5, 0.27, 0.34, -0.62, '#ff9f5c', { glow: 0.8, bevel: 0.015 });
  for (const z of [-0.09, 0.17]) c.pair(['legL', 'legR'], 0.26, 0.09, 0.09, 0.122, 0.045, z, '#ff8a5c', { bevel: 0.03 });
  c.pivot.tail = [0, torsoY - 0.13, -0.16];
  c.box('tail', 0.1, 0.1, 0.3, 0, torsoY - 0.1, -0.3, fur).box('tail', 0.1, 0.3, 0.1, 0, torsoY + 0.04, -0.45, fur).box('tail', 0.115, 0.07, 0.115, 0, torsoY + 0.04, -0.45, spot, { bevel: 0.02 }).box('tail', 0.12, 0.14, 0.12, 0, torsoY + 0.23, -0.45, spot);
  scarf(c, torsoY);
  return done(c);
}
/** Boing, a kangaroo acrobat in a striped leotard, with springs under the boots and a star in the pouch. */
function kangaroo(): Model {
  const fur = '#c98f78', pale = '#ffe9d6', { c, headY, top, front, torsoY } = friend({ skin: fur, top: '#fff3dc', sleeve: fur, trousers: '#8f7be0', shoe: '#ffd35c', sole: '#8a93a8', muzzle: { size: [0.3, 0.2, 0.15], color: pale, nose: '#4a2f3a' } });
  c.pair(['earL', 'earR'], 0.17, 0.4, 0.11, 0.23, top + 0.17, -0.04, fur, { bevel: 0.05, turn: [0, 0, -0.25] }).pair(['earL', 'earR'], 0.09, 0.27, 0.03, 0.23, top + 0.17, 0.02, '#ffb7b0', { bevel: 0.012, turn: [0, 0, -0.25] }); c.pivot.earL = [0.19, top, 0]; c.pivot.earR = [-0.19, top, 0];
  c.box('head', 0.77, 0.09, 0.63, 0, top - 0.09, 0, '#ff7b93', { seat: 1, bevel: 0.03 });
  for (const x of [-0.16, 0, 0.16]) c.box('torso', 0.07, 0.4, 0.37, x, torsoY - 0.01, 0, '#8f7be0', { bevel: 0.015 });
  c.box('torso', 0.34, 0.2, 0.08, 0, torsoY - 0.1, 0.19, fur, { bevel: 0.035 });
  for (const a of [0, Math.PI / 4]) c.box('torso', 0.13, 0.13, 0.05, 0, torsoY + 0.02, 0.18, '#ffd35c', { bevel: 0.015, glow: 0.3, turn: [0, 0, a] });
  c.pivot.tail = [0, torsoY - 0.14, -0.16];
  c.box('tail', 0.2, 0.18, 0.3, 0, torsoY - 0.17, -0.29, fur, { bevel: 0.06, turn: [-0.35, 0, 0] }).box('tail', 0.14, 0.13, 0.34, 0, torsoY - 0.29, -0.53, fur, { bevel: 0.05, turn: [-0.2, 0, 0] });
  scarf(c, torsoY); void headY; void front;
  return done(c, 1.72);
}
/** Quill, an owl who invents things: star-shaped badge, big spectacles and a propeller hat. */
function owl(): Model {
  const plume = '#6f86c9', pale = '#e9eeff', { c, headY, top, front, torsoY } = friend({ skin: plume, top: '#fffaf0', sleeve: plume, trousers: '#a0623f', shoe: '#ffb02e', sole: '#e08a1e', glove: '#8fa4e0', cheeks: '', face: { gap: 0.175, white: true, mouthY: 0.86, mouth: 0.7 } });
  c.pair('head', 0.32, 0.34, 0.025, 0.175, headY - 0.03, front - 0.006, '#ffd35c', { bevel: 0.01 }).pair('head', 0.27, 0.29, 0.03, 0.175, headY - 0.03, front - 0.004, pale, { bevel: 0.01 });
  c.box('head', 0.12, 0.13, 0.12, 0, headY - 0.12, front + 0.04, '#ffa02e', { bevel: 0.04 });
  c.pair(['earL', 'earR'], 0.15, 0.22, 0.12, 0.33, top + 0.04, 0, '#5a6fb3', { bevel: 0.04, turn: [0, 0, -0.5] }); c.pivot.earL = [0.3, top, 0]; c.pivot.earR = [-0.3, top, 0];
  c.box('head', 0.44, 0.13, 0.42, 0, top + 0.05, 0, '#ff7b93', { seat: 1, bevel: 0.05 }).box('head', 0.05, 0.14, 0.05, 0, top + 0.17, 0, '#5a5470', { bevel: 0.01 }).pair('head', 0.26, 0.035, 0.1, 0.15, top + 0.25, 0, '#ffd35c', { bevel: 0.012, turn: [0.3, 0, 0] });
  c.pair(['armL', 'armR'], 0.06, 0.3, 0.24, 0.41, torsoY + 0.02, -0.03, '#5a6fb3', { bevel: 0.025 });
  c.box('torso', 0.05, 0.38, 0.03, 0, torsoY - 0.02, 0.18, '#c9cfe6', { bevel: 0.01 }).box('torso', 0.13, 0.1, 0.03, -0.13, torsoY - 0.08, 0.185, '#ffd35c', { bevel: 0.015 });
  c.pivot.tail = [0, torsoY - 0.14, -0.17]; c.box('tail', 0.26, 0.24, 0.08, 0, torsoY - 0.2, -0.24, '#5a6fb3', { bevel: 0.03, turn: [0.5, 0, 0] });
  scarf(c, torsoY);
  return done(c);
}

const MAKE: Record<CharacterId, () => Model> = { heroA, heroB, grownup, zombie, wolf, sheep, chicken, pig, cat, dog, rabbit, panda, fox, frog, robot, dragon, penguin, miner, gardener, golem, cheetah, kangaroo, owl };
const made = new Map<CharacterId, Model>();
/** One geometry per character, shared by all its copies for the life of the page. */
export function model(id: CharacterId): Model {
  let m = made.get(id);
  if (!m) made.set(id, m = MAKE[id]());
  return m;
}
