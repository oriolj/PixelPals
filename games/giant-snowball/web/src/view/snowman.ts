/** The snowman: stacked balls, a sleepy face, whatever the kids stuck on it, and its dance. */
import * as THREE from 'three';
import type { GameState, ItemKind, Stuck } from '../contract.ts';
import { CLEAR_S, place, hash } from './bend.ts';
import { ball, Builder, caps, tor } from './geo.ts';
import type { Materials } from './materials.ts';
import type { Props } from './props.ts';

const PI = Math.PI;
export interface Bit { dir: THREE.Vector3; rot: THREE.Quaternion; kind: 'twig' | 'leaf' | 'rock'; size: number }

const v = new THREE.Vector3();
const n = new THREE.Vector3();
const q2 = new THREE.Quaternion();
const m = new THREE.Matrix4();
const X = new THREE.Vector3(1, 0, 0);
const Y = new THREE.Vector3(0, 1, 0);
const xa = new THREE.Vector3();
const ya = new THREE.Vector3();

export function randomBit(seed: number): Bit {
  const y = 1 - 2 * hash(seed, 1), a = hash(seed, 2) * 6.283, r = Math.sqrt(1 - y * y);
  const dir = new THREE.Vector3(Math.cos(a) * r, y, Math.sin(a) * r);
  const kinds = ['twig', 'leaf', 'leaf', 'rock'] as const;
  const kind = kinds[Math.floor(hash(seed, 3) * 4)];
  const rot = new THREE.Quaternion().setFromUnitVectors(Y, dir).multiply(new THREE.Quaternion().setFromAxisAngle(Y, hash(seed, 4) * 6));
  return { dir, rot, kind, size: kind === 'twig' ? 0.6 : kind === 'leaf' ? 0.36 : 0.17 };
}

/** Which ball a height belongs to, and the point there. Local to that ball's centre. */
export class Snowman {
  readonly root = new THREE.Group();
  /** displayed radii and centres; big balls are drawn a little smaller so the friends stay visible */
  scale = 1;
  height = 0;
  private r: number[] = [];
  private c: number[] = [];
  readonly nodes: THREE.Group[] = [];
  private meshes: THREE.Mesh[] = [];
  private eyes: THREE.Mesh;
  private lids: THREE.Mesh;
  private smile: THREE.Mesh;
  private mouth: THREE.Mesh;
  private arms: THREE.Mesh[];
  /** the face glides round the head; hats and carrots on the head stay at u + turn */
  private face = new THREE.Group();
  private faceAt = 0;     // radians on screen, 0 = looking at the camera
  private faceGoal = 0;
  private lastTurn = 0;
  private squash = 0;
  private squashV = 0;
  private armUp = 0;
  private wake = 0;
  private built = -1;
  private own: THREE.BufferGeometry[] = [];
  private at: { ball: number; pos: THREE.Vector3; rot: THREE.Quaternion; size: number; kind: ItemKind; born: number }[] = [];
  bits: Bit[][] = [[], [], []];

  constructor(scene: THREE.Scene, ballGeo: THREE.BufferGeometry, mats: Materials) {
    for (let i = 0; i < 3; i++) {
      const g = new THREE.Group();
      const mesh = new THREE.Mesh(ballGeo, mats.soft);
      mesh.castShadow = mesh.receiveShadow = true;
      mesh.rotation.set(0.5 + i, i * 1.3, 0.4 * i);
      g.add(mesh);
      this.meshes.push(mesh);
      this.nodes.push(g);
      if (i) this.nodes[i - 1].add(g); else this.root.add(g);
    }
    const mk = (b: Builder) => {
      const mesh = new THREE.Mesh(b.build(), mats.solid);
      this.own.push(mesh.geometry);
      this.face.add(mesh);
      return mesh;
    };
    this.nodes[2].add(this.face);
    const eyes = new Builder(), lids = new Builder();
    for (const s of [-1, 1]) {
      eyes.add(ball(0.17, 16, 12), { c: '#17142b', p: [s * 0.32, 0.17, 0.9], s: [1, 1.3, 0.6] })
        .add(ball(0.06, 8, 6), { c: '#ffffff', p: [s * 0.32 + 0.05, 0.27, 0.99] })
        .add(ball(0.03, 6, 5), { c: '#ffffff', p: [s * 0.32 - 0.06, 0.1, 1.0] });
      lids.add(tor(0.15, 0.035, PI, 12, 6), { c: '#17142b', p: [s * 0.32, 0.2, 0.94], r: [0.05, s * 0.3, PI] });
      for (const b of [eyes, lids]) b.add(ball(0.13, 10, 8), { c: '#ffb0c0', p: [s * 0.58, -0.1, 0.77], s: [1.1, 0.7, 0.4], r: [0, s * 0.6, 0] });
    }
    this.eyes = mk(eyes);
    this.lids = mk(lids);
    this.smile = mk(new Builder().add(tor(0.22, 0.032, PI, 14, 6), { c: '#17142b', p: [0, -0.12, 0.98], r: [0.12, 0, PI] }));
    this.mouth = mk(new Builder().add(ball(0.25, 16, 12), { c: '#6d1734', p: [0, -0.24, 0.9], s: [1.05, 0.85, 0.42] }).add(ball(0.16, 12, 8), { c: '#ff7f96', p: [0, -0.34, 0.96], s: [1, 0.6, 0.4] }));
    this.arms = [-1, 1].map((s) => {
      const mesh = new THREE.Mesh(new Builder()
        .add(caps(0.075, 1.25, 7), { c: '#6b4630', c2: '#8a5c3c', p: [0, 0.65, 0] })
        .add(caps(0.05, 0.4, 6), { c: '#8a5c3c', p: [s * 0.14, 1.22, 0], r: [0, 0, -s * 0.7] })
        .add(caps(0.05, 0.36, 6), { c: '#8a5c3c', p: [-s * 0.13, 1.28, 0], r: [0, 0, s * 0.6] })
        .add(ball(0.17, 10, 8), { c: s < 0 ? '#ff4f68' : '#ff4f68', p: [0, 1.36, 0], s: [1, 1.2, 0.8] }).build(), mats.solid);
      mesh.castShadow = true;
      this.own.push(mesh.geometry);
      this.nodes[1].add(mesh);
      return mesh;
    });
    scene.add(this.root);
  }

  /** where ball `i` will rest: world centre and displayed radius */
  target(state: GameState, i: number, out: THREE.Vector3): number {
    this.layout(state.snowman.radii.length > i ? state.snowman.radii : [...state.snowman.radii, state.ball.r]);
    place(out, CLEAR_S, 0, 0);
    out.y += this.c[i] - 0.1;
    return this.r[i];
  }

  private layout(radii: number[]) {
    const full = radii.length < 3 ? this.guess(radii) : radii;
    const raw = full.reduce((h, r) => h + r * 1.72, 0);
    this.scale = raw > 5.2 ? (5.2 + (raw - 5.2) * 0.25) / raw : 1;
    this.r = full.map((r) => r * this.scale);
    this.c = [];
    let top = 0;
    this.r.forEach((r, i) => { this.c[i] = i ? top + r * 0.76 : r * 0.94; top = this.c[i] + r * 0.9; });
    this.height = this.c[2] + this.r[2];
  }
  /** unfinished: assume the rest in proportion, so finished balls never change size */
  private guess(radii: number[]) {
    const out = [...radii];
    while (out.length < 3) out.push(out[out.length - 1] * 0.75);
    return out;
  }

  land() { this.squashV = 5; }
  nudge() { this.squashV = Math.max(this.squashV, 1.6); }

  /** profile radius at height y (0 ground) and the ball it belongs to */
  private ballAt(y: number): number {
    if (y > (this.c[2] - this.r[2] * 0.72)) return 2;
    if (y > (this.c[1] - this.r[1] * 0.72)) return 1;
    return 0;
  }

  /** Surface point for height v01 and angle, in the frame of ball `out.ball`. */
  surface(v01: number, angle: number, pos: THREE.Vector3, normal: THREE.Vector3): number {
    const y = v01 * this.height;
    const i = this.ballAt(y);
    const r = this.r[i];
    const dy = Math.max(-0.92, Math.min(0.985, (y - this.c[i]) / r));
    const flat = Math.sqrt(1 - dy * dy);
    normal.set(Math.sin(angle) * flat, dy, Math.cos(angle) * flat);
    pos.copy(normal).multiplyScalar(r * 0.985);
    return i;
  }

  /** Orientation of a thing on the surface, by kind. */
  orient(kind: ItemKind, normal: THREE.Vector3, out: THREE.Quaternion) {
    if ((kind === 'hat' || kind === 'duck') && normal.y > 0.3) { // sits on the snow
      ya.copy(normal).lerp(Y, 0.35).normalize();
      xa.set(normal.z, 0, -normal.x);
      if (xa.lengthSq() < 0.02) xa.copy(X);
      xa.addScaledVector(ya, -xa.dot(ya)).normalize();
      v.crossVectors(xa, ya);
    } else {
      v.copy(normal);
      ya.copy(Y).addScaledVector(v, -Y.dot(v));
      if (ya.lengthSq() < 0.05) ya.set(0, 0, -1).addScaledVector(v, v.z);
      ya.normalize();
      xa.crossVectors(ya, v);
    }
    out.setFromRotationMatrix(m.makeBasis(xa, ya, v));
    if (kind === 'carrot') out.multiply(q2.setFromAxisAngle(X, -PI / 2 + 0.12)); // point outwards
  }
  /** how far a thing stands off the surface */
  static lift(kind: ItemKind) { return kind === 'hat' ? 0.27 : kind === 'duck' ? 0.44 : kind === 'carrot' ? 0.3 : kind === 'glasses' || kind === 'button' ? 0.06 : 0.14; }

  private sync(state: GameState) {
    const { radii, stuck } = state.snowman;
    let key = radii.length * 100;
    for (const r of radii) key += r;
    if (key !== this.built) {
      this.built = key;
      this.at.length = 0;
      if (radii.length) this.layout(radii);
    }
    if (this.at.length > stuck.length) this.at.length = 0;
    while (this.at.length < stuck.length) {
      const s = stuck[this.at.length];
      const pos = new THREE.Vector3(), rot = new THREE.Quaternion(), nn = new THREE.Vector3();
      const i = this.surface(s.v, s.u, pos, nn);
      this.orient(s.kind, nn, rot);
      const size = this.itemSize(s.kind);
      pos.addScaledVector(nn, Snowman.lift(s.kind) * size);
      this.at.push({ ball: i, pos, rot, size, kind: s.kind, born: state.time });
    }
  }
  itemSize(kind: ItemKind) { return kind === 'hat' ? 1.05 : kind === 'scarf' ? 0.95 : 0.82; }

  update(state: GameState, props: Props, dt: number, beat: number) {
    const count = state.snowman.radii.length;
    this.root.visible = count > 0;
    if (!count) return;
    this.sync(state);
    place(this.root.position, CLEAR_S, 0, -0.1);
    const alive = state.phase === 'party';
    this.wake += ((alive && state.phaseTime > 0.25 ? 1 : 0) - this.wake) * (1 - Math.exp(-9 * dt));

    // squash spring
    this.squashV += (-this.squash * 190 - this.squashV * 9) * dt;
    this.squash += this.squashV * dt;
    let sq = -this.squash;
    const t = state.phaseTime;
    let hop = 0, sway = 0, twist = 0;
    if (alive) {
      const start = Math.min(1, Math.max(0, (t - 1) / 0.6));
      sway = Math.sin(beat * PI) * start;
      hop = Math.abs(sway) * 0.45 * start;
      twist = Math.sin(beat * PI * 0.5) * 0.3 * start;
      sq += (0.09 * Math.cos(beat * PI * 2) - 0.02) * -start;
      if (t < 0.9) { sway = Math.sin(t * 40) * 0.14 * (1 - t / 0.9); sq += t < 0.5 ? -0.1 * t : 0.16 * Math.sin((t - 0.5) * 8); }
    }
    this.root.rotation.y = state.snowman.turn + twist;
    this.turnFace(state.snowman.turn, state.snowman.stuck, dt);
    this.root.position.y += hop;
    this.root.scale.set(1 - sq * 0.5, 1 + sq, 1 - sq * 0.5);
    for (let i = 0; i < 3; i++) {
      const node = this.nodes[i];
      node.visible = i < count;
      node.position.set(0, this.c[i] - (i ? this.c[i - 1] : 0), 0);
      this.meshes[i].scale.setScalar(this.r[i]);
      node.rotation.z = i ? sway * (i === 1 ? 0.13 : 0.2) : sway * -0.06;
      node.rotation.x = i === 2 && alive ? Math.sin(beat * PI * 2) * 0.05 : 0;
    }
    const rh = this.r[2];
    const w = this.wake;
    for (const f of [this.eyes, this.lids, this.smile, this.mouth]) f.scale.setScalar(rh * 0.99);
    const cycle = state.time % 3.1;
    const open = w > 0.5 && cycle > 0.12;
    this.eyes.visible = open; this.lids.visible = !open;
    this.mouth.visible = w > 0.5; this.smile.visible = !this.mouth.visible;
    if (this.mouth.visible) this.mouth.scale.y = rh * (0.75 + 0.25 * Math.abs(Math.sin(beat * PI)));
    const rb = this.r[1];
    this.armUp += ((alive ? 1 : 0) - this.armUp) * (1 - Math.exp(-7 * dt));
    this.arms.forEach((a, i) => {
      const s = i ? 1 : -1;
      a.position.set(s * rb * 0.86, rb * 0.28, 0.05);
      a.rotation.z = -s * (1.65 - this.armUp * (0.95 + 0.45 * Math.sin(beat * PI + (i ? 0 : 1.2))));
      a.scale.setScalar(rb * 0.95);
    });

    this.root.updateMatrixWorld(true);
    for (let i = 0; i < count; i++) this.drawBits(props, this.nodes[i].matrixWorld, this.r[i], this.bits[i], this.scale, i === 2);
    for (const o of this.at) {
      const age = state.time - o.born;
      const pop = age < 0.35 ? 1 + 0.5 * Math.sin((age / 0.35) * PI) : 1;
      props.attached(props.items[o.kind], this.nodes[o.ball].matrixWorld, o.pos, o.rot, o.size * pop);
    }
  }

  /**
   * The face goes along with the body while the grown-up turns it, then glides back to the
   * audience, to the spot near the front with the least stuck over it. A carrot or glasses
   * placed near the front attract it instead: that is a nose, that is where the eyes belong.
   */
  private turnFace(turn: number, stuck: Stuck[], dt: number) {
    this.faceAt = shortest(this.faceAt + turn - this.lastTurn);
    this.lastTurn = turn;
    const cost = (at: number) => {
      let c = at * at * 0.5;
      for (let i = 0; i < stuck.length; i++) {
        const o = this.at[i];
        if (o.ball !== 2) continue;
        const up = o.pos.y / this.r[2];
        const off = Math.abs(shortest(stuck[i].u + turn - at));
        if (o.kind === 'carrot' || o.kind === 'glasses') {
          if (up > -0.45 && up < 0.5) c -= Math.max(0, 1 - off / 0.35) * 1.2;
          else if (up < 0.75) c += Math.max(0, 1 - off / 0.8) * 0.6;
        } else if (up < 0.8) c += Math.max(0, 1 - off / 0.95) * (1 - 0.5 * Math.abs(up));
      }
      return c;
    };
    let best = cost(this.faceGoal) - 0.12; // stays unless another place is clearly better
    for (let i = -8; i <= 8; i++) {
      const at = i * 0.11, c = cost(at);
      if (c < best) { best = c; this.faceGoal = at; }
    }
    this.faceAt += shortest(this.faceGoal - this.faceAt) * (1 - Math.exp(-2.6 * dt));
    this.face.rotation.y = this.faceAt - turn;
  }

  drawBits(props: Props, parent: THREE.Matrix4, r: number, bits: Bit[], k: number, clearFace = false) {
    const a = this.face.rotation.y;
    for (const b of bits) {
      if (clearFace && b.dir.x * Math.sin(a) + b.dir.z * Math.cos(a) > 0.72) continue;
      v.copy(b.dir).multiplyScalar(r * 0.995);
      props.attached(props.bits[b.kind], parent, v, b.rot, b.size * k);
    }
  }

  /** World pose of a kid's cursor (screen x -1..1, height v). */
  cursor(x: number, v01: number, kind: ItemKind, pos: THREE.Vector3, rot: THREE.Quaternion): number {
    const i = this.surface(v01, Math.asin(Math.max(-1, Math.min(1, x))), pos, n);
    this.orient(kind, n, rot);
    const size = this.itemSize(kind);
    pos.addScaledVector(n, Snowman.lift(kind) * size + 0.06);
    pos.y += this.c[i];
    place(v, CLEAR_S, 0, -0.1);
    pos.add(v);
    return size;
  }

  dispose() { for (const g of this.own) g.dispose(); }
}
const shortest = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));
