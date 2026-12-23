/**
 * A block giant: about 480 blocks on a skeleton. Feet stay planted while the body moves over them,
 * legs and arms are two-bone chains that telescope when something is far away.
 * Rest shape (blocks): feet 0-2, legs 2-7, body 7-12, head 12-17; faces +z. Kid 0's half is x < 0.
 */
import * as THREE from 'three';
import type { Block, BlockSwarm } from '@shared/blocks/index.ts';
import { PIECES, SLOTS, SOCKETS, type KidIndex, type Piece, type Style } from '../contract.ts';
import { clamp01, mix, smooth, type Boxes } from './boxes.ts';

type Part = 'torso' | 'head' | 'thigh0' | 'thigh1' | 'shin0' | 'shin1' | 'foot0' | 'foot1'
  | 'upper0' | 'upper1' | 'fore0' | 'fore1' | 'hand0' | 'hand1';
const PARTS: readonly Part[] = ['torso', 'head', 'thigh0', 'thigh1', 'shin0', 'shin1', 'foot0', 'foot1', 'upper0', 'upper1', 'fore0', 'fore1', 'hand0', 'hand1'];
interface Cell { part: Part; x: number; y: number; z: number; owner: KidIndex | Piece | 'frame'; slot: number; block: Block | null; layer: number; toe: boolean }

export const HIP_Y = 7;
const THIGH = 2.5, SHIN = 2.5, ANKLE = 2;
const UPPER = 3, FORE = 3;
const SEAT_BLOCK: readonly Block[] = ['blue', 'orange'];
const FLIGHT = 0.45;

const LOOKS: Record<Style, readonly [Block, Block]> = {
  wood: ['planks', 'wood'], stone: ['stone', 'cobble'], gold: ['yellow', 'gold'], ice: ['ice', 'snow'], candy: ['pink', 'white'],
};
export const styleBlock = (style: Style, n: number): Block => LOOKS[style][style === 'candy' ? n % 2 : n % 4 === 3 ? 1 : 0];

function buildCells(): Cell[] {
  const out: Cell[] = [];
  /** A box of cells; `skip` leaves out what nobody can see. */
  const fill = (part: Part, x0: number, x1: number, y0: number, y1: number, z0: number, z1: number,
    o: Pick<Cell, 'owner' | 'slot'> & { block?: Block }, skip?: (x: number, y: number, z: number) => boolean) => {
    for (let x = x0; x < x1; x++) for (let y = y0; y < y1; y++) for (let z = z0; z < z1; z++) {
      if (skip?.(x, y, z)) continue;
      out.push({ part, x: x + 0.5, y: y + 0.5, z: z + 0.5, owner: o.owner, slot: o.slot, block: o.block ?? null, layer: y + z, toe: false });
    }
  };
  for (const kid of [0, 1] as const) {
    const slot = (name: (typeof SLOTS)[number]) => ({ owner: kid, slot: SLOTS.indexOf(name) });
    const from = out.length;
    // Legs, in the space of each joint (x centred on the leg).
    fill(`foot${kid}`, 0, 3, 0, 2, 0, 5, slot('foot'), (x, y, z) => x === 1 && y === 0 && z > 0 && z < 4);
    fill(`shin${kid}`, 0, 3, 0, 2, 0, 3, slot('shin'), (x, _y, z) => x === 1 && z === 1);
    fill(`shin${kid}`, 0, 3, 2, 3, 0, 3, slot('knee'));
    fill(`thigh${kid}`, 0, 3, 0, 2, 0, 3, slot('thigh'), (x, _y, z) => x === 1 && z === 1);
    for (const c of out.slice(from)) {
      c.x -= 1.5;
      if (c.part.startsWith('foot')) { c.y -= ANKLE; c.z -= 2; c.toe = c.z > 1; }
      else if (c.part.startsWith('shin')) { c.y -= SHIN; c.z -= 1.5; }
      else { c.y -= THIGH - 0.5; c.z -= 1.5; }
    }
    // Half a body: x 0..4 on the kid's own side, mirrored below.
    const body = out.length;
    (['hip', 'belly', 'ribs', 'chest', 'shoulder'] as const).forEach((name, y) => {
      fill('torso', 0, 4, y, y + 1, 0, 4, slot(name), (x, yy, z) => x < 3 && z > 0 && z < 3 && yy > 0 && yy < 4);
    });
    for (const c of out.slice(body)) c.z -= 2;
    const head = out.length;
    fill('head', 0, 3, 0, 1, 0, 5, slot('jaw'));
    const inside = (x: number, _y: number, z: number) => x < 2 && z > 0 && z < 4;
    fill('head', 0, 3, 1, 2, 0, 5, slot('cheek'), inside);
    fill('head', 0, 3, 2, 4, 0, 5, slot('eye'), inside);
    fill('head', 0, 3, 4, 5, 0, 5, slot('brow'));
    for (const c of out.slice(head)) c.z -= 2.5;
    if (kid === 0) for (const c of out.slice(body)) c.x *= -1;
  }
  // The grown-up's pieces.
  const core = out.length;
  fill('head', -2, 2, 1, 4, 1, 4, { owner: 'head', slot: 0, block: 'white' }, (x, y, z) => x > -2 && x < 1 && y === 2 && z === 2);
  for (const c of out.slice(core)) c.z -= 2.5;
  for (const [i, piece] of (['armL', 'armR'] as const).entries()) {
    const from = out.length;
    fill(`upper${i as KidIndex}`, 0, 2, 0, 3, 0, 2, { owner: piece, slot: 0, block: 'white' });
    fill(`fore${i as KidIndex}`, 0, 2, 0, 3, 0, 2, { owner: piece, slot: 0, block: 'stone' });
    for (const c of out.slice(from)) { c.x -= 1; c.z -= 1; c.y -= 3; if (c.part.startsWith('upper') && c.y > -1) c.block = 'yellow'; }
    const hand = out.length;
    fill(`hand${i as KidIndex}`, 0, 3, 0, 1, 0, 3, { owner: piece, slot: 0, block: 'yellow' });
    for (const c of out.slice(hand)) { c.x -= 1.5; c.z -= 1.5; c.y -= 1; }
  }
  // The bare frame everything is built on.
  fill('torso', 0, 1, 0, 5, 0, 1, { owner: 'frame', slot: 0, block: 'planks' });
  for (const c of out.slice(-5)) { c.x = 0; c.z = 0; }
  return out;
}
const CELLS = buildCells();

export interface Pose {
  x: number; y: number; z: number; yaw: number; lean: number;
  /** The hips: lowered by, moved forward by, and the body's bend. */
  drop: number; push: number; pitch: number; roll: number; twist: number;
  /** Soles of the feet in the world. */
  feet: [THREE.Vector3, THREE.Vector3];
  toe: [number, number];                          // foot pitch
  /** Hands in the world; null = hanging. */
  hands: [THREE.Vector3 | null, THREE.Vector3 | null];
  headYaw: number; headPitch: number;
  eyes: number;                                   // 1 open, 0 closed
  mouth: number;                                  // 0 smile .. 1 wide open
  look: { x: number; y: number };                 // pupils, -1..1
}
/** How much of it exists. */
export interface Built {
  styles: [readonly Style[], readonly Style[]];
  /** Seconds since each chunk was tossed, and from where; undefined = long ago. */
  age(kid: KidIndex, slot: number): number;
  from(kid: KidIndex, out: THREE.Vector3): THREE.Vector3;
  /** 0 = hangs somewhere else (see `at`), 1 = in place. */
  piece(p: Piece): number;
  at(p: Piece, out: THREE.Vector3): THREE.Vector3 | null; // null = not to be seen yet
}

const v = new THREE.Vector3(), a = new THREE.Vector3(), b = new THREE.Vector3(), mid = new THREE.Vector3();
const ax = new THREE.Vector3(), ay = new THREE.Vector3(), az = new THREE.Vector3();
const off = new THREE.Vector3(), forward = new THREE.Vector3(), right = new THREE.Vector3();
const m = new THREE.Matrix4(), e = new THREE.Euler();

export class Rig {
  readonly at = Object.fromEntries(PARTS.map((p) => [p, new THREE.Matrix4()])) as Record<Part, THREE.Matrix4>;
  readonly root = new THREE.Matrix4();
  private stretch: Record<string, number> = {};
  private hands = [new THREE.Vector3(-6, 5, 0), new THREE.Vector3(6, 5, 0)];
  private inverse = new THREE.Matrix4();
  private fresh = true;

  /** `boots`: toes in the seats' colours, so each child knows their leg. */
  constructor(private readonly built: Built, private readonly antenna = '#ffd84a', private readonly boots = true) {}

  /** The next pose jumps instead of easing. */
  cut(): void { this.fresh = true; }

  pose(p: Pose, dt: number): void {
    const root = this.root.makeRotationFromEuler(e.set(0, p.yaw, 0, 'YXZ')).setPosition(p.x, p.y, p.z);
    root.multiply(m.makeRotationZ(-p.lean * 0.26));
    forward.set(Math.sin(p.yaw), 0, Math.cos(p.yaw));
    right.set(Math.cos(p.yaw), 0, -Math.sin(p.yaw));
    // The hips sink until both legs reach their feet.
    let hip = HIP_Y - p.drop;
    for (const k of [0, 1] as const) {
      v.set(k ? 2 : -2, 0, p.push).applyMatrix4(root);
      const flat = Math.hypot(p.feet[k].x - v.x, p.feet[k].z - v.z);
      const reach = Math.sqrt(Math.max(1, 5.1 ** 2 - flat ** 2));
      hip = Math.min(hip, p.feet[k].y - p.y + ANKLE + reach);
    }
    const torso = this.at.torso.copy(root).multiply(m.makeTranslation(0, Math.max(1.4, hip), p.push));
    torso.multiply(m.makeRotationFromEuler(e.set(p.pitch, p.twist, p.roll, 'YXZ')));
    this.at.head.copy(torso).multiply(m.makeTranslation(0, 5, 0)).multiply(m.makeRotationFromEuler(e.set(p.headPitch, p.headYaw, 0, 'YXZ')));
    this.inverse.copy(root).invert();

    for (const k of [0, 1] as const) {
      const side = k ? 1 : -1;
      a.set(side * 2, 0, 0).applyMatrix4(torso);
      const foot = this.at[`foot${k}`].makeRotationFromEuler(e.set(p.toe[k], p.yaw, 0, 'YXZ'));
      b.copy(p.feet[k]); b.y += ANKLE;
      foot.setPosition(b);
      this.chain(`thigh${k}`, `shin${k}`, THIGH, SHIN, forward);

      a.set(side * 5, 4.5, 0).applyMatrix4(torso);
      const want = p.hands[k];
      if (want) v.copy(want).applyMatrix4(this.inverse);
      else v.set(side * (6 + Math.abs(p.roll) * 2), -1.2, k ? p.twist * 6 : -p.twist * 6).applyMatrix4(torso).applyMatrix4(this.inverse);
      const h = this.hands[k];
      if (this.fresh) h.copy(v); else h.lerp(v, 1 - Math.exp(-13 * dt));
      b.copy(h).applyMatrix4(root);
      off.copy(right).multiplyScalar(side).addScaledVector(forward, -0.7);
      this.chain(`upper${k}`, `fore${k}`, UPPER, FORE, off);
      this.at[`hand${k}`].copy(this.at[`fore${k}`]).setPosition(b);
    }
    this.fresh = false;
  }

  /** Two bones from a to b, the joint bending towards `hint`; longer than both = it telescopes. */
  private chain(first: Part, second: Part, l1: number, l2: number, hint: THREE.Vector3): void {
    const d = Math.max(0.6, a.distanceTo(b));
    const s = Math.max(1, d / (l1 + l2 - 0.02));
    const x = (d * d + (l1 * s) ** 2 - (l2 * s) ** 2) / (2 * d);
    const out = Math.sqrt(Math.max(0, (l1 * s) ** 2 - x * x));
    ay.subVectors(b, a).normalize();
    az.copy(hint).addScaledVector(ay, -hint.dot(ay)).normalize();
    mid.copy(a).addScaledVector(ay, x).addScaledVector(az, out);
    this.stretch[first] = this.stretch[second] = s;
    this.bone(first, a, mid);
    this.bone(second, mid, b);
  }
  private bone(part: Part, from: THREE.Vector3, to: THREE.Vector3): void {
    ay.subVectors(from, to).normalize();
    az.copy(forward).addScaledVector(ay, -forward.dot(ay));
    if (az.lengthSq() < 0.02) az.set(0, -1, 0).addScaledVector(ay, ay.y);
    az.normalize();
    ax.crossVectors(ay, az);
    this.at[part].makeBasis(ax, ay, az).setPosition(from);
  }

  draw(swarm: BlockSwarm, solid: Boxes, glow: Boxes, p: Pose, time: number): void {
    const { built } = this;
    const angles = new Map<Part, THREE.Euler>();
    for (const part of PARTS) angles.set(part, new THREE.Euler().setFromRotationMatrix(this.at[part], 'XYZ'));
    // Pieces on the crane keep their shape: a shift from where they will be.
    const shift = {} as Record<Piece, THREE.Vector3 | null>;
    for (const piece of PIECES) {
      const on = smooth(built.piece(piece));
      if (on >= 1) { shift[piece] = off.set(0, 0, 0).clone(); continue; }
      const at = built.at(piece, v);
      const s = SOCKETS[piece];
      shift[piece] = at ? new THREE.Vector3(at.x - s.x - p.x, at.y - s.y - p.y, at.z - p.z).multiplyScalar(1 - on) : null;
    }
    this.headShift = shift.head;
    for (const c of CELLS) {
      const kid = typeof c.owner === 'number' ? c.owner : -1;
      let f = 1, block = c.block;
      if (kid >= 0) {
        const style = built.styles[kid as KidIndex][c.slot];
        if (!style) continue;
        block = c.toe && this.boots ? SEAT_BLOCK[kid] : styleBlock(style, c.layer + 8);
        f = clamp01(built.age(kid as KidIndex, c.slot) / FLIGHT);
      }
      const s = this.stretch[c.part] ?? 1;
      v.set(c.x, c.y * s, c.z).applyMatrix4(this.at[c.part]);
      const move = c.part === 'head' ? shift.head : typeof c.owner === 'string' && c.owner !== 'frame' ? shift[c.owner] : off.set(0, 0, 0);
      if (!move) { if (kid < 0) continue; v.y += 0; } else v.add(move);
      const r = angles.get(c.part)!;
      if (f < 1) {
        const k = smooth(f);
        built.from(kid as KidIndex, a);
        v.set(mix(a.x, v.x, k), mix(a.y, v.y, k) + Math.sin(f * Math.PI) * 4, mix(a.z, v.z, k));
        swarm.add(block!, v.x, v.y, v.z, mix(0.35, 1, k), r.x + (1 - k) * 5, r.y + (1 - k) * 4, r.z);
        continue;
      }
      const pop = 1 + 0.25 * Math.max(0, 1 - (kid >= 0 ? built.age(kid as KidIndex, c.slot) - FLIGHT : 9) / 0.2);
      swarm.add(block!, v.x, v.y, v.z, pop, r.x, r.y, r.z);
    }
    this.joints(solid);
    this.trim(solid, glow, p, time, shift);
  }
  headShift: THREE.Vector3 | null = null;

  /** Dark rods inside the limbs, seen when they telescope or bend. */
  private joints(solid: Boxes): void {
    for (const k of [0, 1] as const) {
      const arm = this.built.piece(k ? 'armR' : 'armL') >= 1;
      const leg = this.built.styles[k].length > 3;
      for (const [part, len, on] of [[`thigh${k}`, THIGH, leg], [`shin${k}`, SHIN, leg], [`upper${k}`, UPPER, arm], [`fore${k}`, FORE, arm]] as const) {
        if (!on) continue;
        const l = len * (this.stretch[part] ?? 1);
        solid.base = this.at[part];
        solid.add('#5a6072', 0, -l / 2, 0, 1.1, l, 1.1);
      }
    }
    solid.base = null;
  }

  private trim(solid: Boxes, glow: Boxes, p: Pose, time: number, shift: Record<Piece, THREE.Vector3 | null>): void {
    const { built } = this;
    // The heart lamp beats.
    if (shift.heart) {
      const beat = 1 + 0.12 * Math.max(0, Math.sin(time * 5)) ** 4;
      const heart = m.makeTranslation(shift.heart.x, shift.heart.y, shift.heart.z).multiply(this.at.torso).clone();
      solid.base = glow.base = heart;
      solid.add('#5a6072', 0, 2.5, 2.1, 2.6, 2.4, 0.4);
      const c = '#ff5a6e';
      glow.add(c, -0.45, 2.8, 2.45, 0.8 * beat, 0.8 * beat, 0.5);
      glow.add(c, 0.45, 2.8, 2.45, 0.8 * beat, 0.8 * beat, 0.5);
      glow.add(c, 0, 2.35, 2.45, 1 * beat, 0.8 * beat, 0.5, 0, 0, Math.PI / 4);
    }
    if (shift.head) {
      const head = m.makeTranslation(shift.head.x, shift.head.y, shift.head.z).multiply(this.at.head).clone();
      solid.base = glow.base = head;
      solid.add('#5a6072', 0, 5.4, -1.7, 0.3, 0.9, 0.3);
      glow.add(this.antenna, 0, 6.1, -1.7, 0.8, 0.8, 0.8, 0, time, 0);
      const open = clamp01(p.eyes);
      for (const k of [0, 1] as const) {
        if (built.styles[k].length <= SLOTS.indexOf('eye') || built.age(k, SLOTS.indexOf('eye')) < FLIGHT) continue;
        const x = k ? 1.45 : -1.45;
        solid.add('#ffffff', x, 3, 2.56, 1.7, 1.7, 0.2);
        if (open > 0.15) {
          solid.add('#26263a', x + p.look.x * 0.35, 2.95 + p.look.y * 0.3, 2.7, 0.85, 1 * open, 0.12);
          glow.add('#ffffff', x + p.look.x * 0.35 + 0.18, 3.2 + p.look.y * 0.3, 2.78, 0.26, 0.26 * open, 0.06);
        }
        if (open < 0.99) solid.add('#e9b9a6', x, 3.85 - (1 - open) * 0.85, 2.72, 1.74, 0.02 + (1 - open) * 1.7, 0.18);
        if (open < 0.2) solid.add('#26263a', x, 2.55, 2.86, 1.5, 0.34, 0.12);
      }
      for (const k of [0, 1] as const) {
        if (built.styles[k].length <= SLOTS.indexOf('cheek') || built.age(k, SLOTS.indexOf('cheek')) < FLIGHT) continue;
        const s = k ? 1 : -1;
        const o = clamp01(p.mouth);
        solid.add('#4a3040', s * 0.55, 1.05 - o * 0.1, 2.56, 1.12, 0.3 + o * 0.9, 0.18);
        solid.add('#4a3040', s * 1.25, 1.3 - o * 0.15, 2.56, 0.4, 0.4 + o * 0.5, 0.18);
        solid.add('#ff9fb2', s * 2.2, 1.55, 2.56, 0.75, 0.5, 0.14);
      }
    }
    solid.base = glow.base = null;
  }

  /** A point of a part, in the world. */
  point(part: Part, x: number, y: number, z: number, out = new THREE.Vector3()): THREE.Vector3 {
    return out.set(x, y, z).applyMatrix4(this.at[part]);
  }
}
