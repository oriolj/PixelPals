/** Everything standing on the hill: trees, rocks, items, gates, walls, ramps, the village. */
import * as THREE from 'three';
import { ITEM_KINDS, KIDS, ROUND_LENGTH, type GameState, type ItemKind, type KidIndex, type Thing } from '../contract.ts';
import { Batch, FxBatch, raw } from './batch.ts';
import { CLEAR_S, edgeAt, hash, LANTERN_STEP, pitchAt, place, worldY, yawAt } from './bend.ts';
import { Builder, ball, cyl, tube } from './geo.ts';
import type { Materials } from './materials.ts';
import * as M from './models.ts';

export const FX = { blue: raw('#2f8bff'), orange: raw('#ff8a14'), white: raw('#ffffff'), gold: raw('#ffd45a'), warm: raw('#ffb24d'), shade: raw('#5b86cf'), green: raw('#58e07a') };
export const KID_FX = [FX.blue, FX.orange];
const AHEAD = 165;

const p = new THREE.Vector3();
const q = new THREE.Vector3();
const one = new THREE.Vector3(1, 1, 1);
const mBase = new THREE.Matrix4();
const mLocal = new THREE.Matrix4();
const tint = new THREE.Color();
const DECOR = 5;
const BULBS = ['#ff4d6a', '#ffd23f', '#4fc3ff', '#6fe07f', '#ff9a3c', '#d78bff'].map((c) => new THREE.Color(c));

export class Props {
  readonly items = {} as Record<ItemKind, Batch>;
  readonly itemGeo = M.itemGeometries();
  readonly rings: Batch[];
  readonly fx: FxBatch;
  readonly bits: Record<'twig' | 'leaf' | 'rock', Batch>;
  readonly parts: { puff: Batch; star: Batch; shard: Batch; spark: Batch };
  private decor: Batch[];
  private tree: Batch;
  private rock: Batch;
  private heap: Batch;
  private ramps: Batch[];
  private turbos: Batch;
  private ice: Batch;
  private gate: Batch;
  private door: Batch;
  private bells: Batch[];
  private poles: Batch;
  private lanterns: Batch;
  private lamps: Batch;
  private bulbs: THREE.InstancedMesh;
  private village = new THREE.Group();
  private all: Batch[] = [];
  private decorFrom = NaN;
  private bellAt = new Map<number, number>();
  private time = 0;
  private own: { dispose(): void }[] = [];

  constructor(scene: THREE.Scene, mats: Materials) {
    const mk = (g: THREE.BufferGeometry, m: THREE.Material, cap: number, o: ConstructorParameters<typeof Batch>[4] = {}) => {
      const b = new Batch(scene, g, m, cap, o);
      this.all.push(b);
      return b;
    };
    const lit = { cast: true, receive: true };
    for (const k of ITEM_KINDS) this.items[k] = mk(this.itemGeo[k], mats.solid, 48, { cast: true });
    this.rings = KIDS.map((k) => mk(M.ringGeometry(k), mats.glow, 48));
    this.decor = [0, 2].map((v) => mk(M.treeGeometry(v), mats.solid, 190, { cast: true }));
    this.tree = mk(M.treeGeometry(1), mats.solid, 60, lit);
    this.rock = mk(M.rockGeometry(0), mats.solid, 60, lit);
    this.heap = mk(M.heapGeometry(), mats.soft, 60, lit);
    this.ramps = KIDS.map((k) => mk(M.rampGeometry(k), mats.solid, 6, lit));
    this.turbos = mk(M.turboGeometry(), mats.solid, 16, { receive: true });
    this.ice = mk(M.iceBlockGeometry(), mats.ice, 60, lit);
    this.gate = mk(M.gateGeometry(), mats.ice, 2, { cast: true });
    this.door = mk(M.doorGeometry(), mats.ice, 4, { cast: true });
    this.bells = KIDS.map((k) => mk(M.bellGeometry(k), mats.solid, 2, { cast: true }));
    this.poles = mk(M.poleGeometry(), mats.solid, 60, { cast: true });
    this.lanterns = mk(M.lanternGeometry(), mats.solid, 24, { cast: true });
    this.lamps = mk(M.lampGeometry(), mats.glow, 24, { tint: true });
    this.bits = { twig: mk(M.twigGeometry(), mats.solid, 60), leaf: mk(M.leafGeometry(), mats.solid, 60), rock: mk(M.rockGeometry(1), mats.solid, 40) };
    this.parts = {
      puff: mk(M.puffGeometry(), mats.soft, 260, { tint: true }),
      star: mk(M.starGeometry(), mats.glow, 160, { tint: true }),
      shard: mk(M.shardGeometry(), mats.ice, 90, { cast: true }),
      spark: mk(M.sparkGeometry(), mats.glow, 420, { tint: true }),
    };
    // small things never count as hiding a kid: they are drawn after the silhouettes
    const small = [...Object.values(this.items), ...this.rings, ...Object.values(this.bits), ...Object.values(this.parts)];
    for (const b of small) b.mesh.renderOrder = 3;
    this.fx = new FxBatch(scene, 220);

    // ---- the village: static, merged
    const cabins = new Batch(this.village, M.cabinGeometry(), mats.solid, 9, lit);
    const windows = new Batch(this.village, M.cabinWindows(), mats.glow, 9);
    cabins.begin(); windows.begin();
    for (const [x, ds, turn, s] of [[-12, 13, 0.35, 1.15], [-4.6, 21, 0.1, 1.1], [5.5, 20, -0.12, 1.2], [13, 12, -0.4, 1.15], [-21, 7, 0.75, 1.1], [22, 6, -0.8, 1.05], [-15, 27, 0.3, 1.2], [15, 27, -0.3, 1.2]]) {
      place(p, CLEAR_S + ds, x, -0.25);
      cabins.add(p, 0, turn, 0, s); windows.add(p, 0, turn, 0, s);
    }
    cabins.end(); windows.end();

    const wires = new Builder();
    const bulbs: [THREE.Vector3, number][] = [];
    const posts: THREE.Vector3[] = [[-13.5, -4], [-11, 8], [0, 13.5], [11, 8], [13.5, -4]].map(([x, ds], i) => place(new THREE.Vector3(), CLEAR_S + ds, x, i === 2 ? 8.6 : 6.4));
    posts.forEach((top) => wires.add(cyl(0.1, 0.14, 9, 8), { c: '#6b4252', c2: '#8a5a68', p: [top.x, top.y - 4.4, top.z] }).add(ball(0.22, 10, 8), { c: '#ffd23f', p: [top.x, top.y + 0.2, top.z] }));
    for (let i = 0; i < posts.length - 1; i++) {
      const pts: [number, number, number][] = [];
      for (let j = 0; j <= 10; j++) {
        const t = j / 10;
        p.lerpVectors(posts[i], posts[i + 1], t);
        p.y -= 1.9 * 4 * t * (1 - t);
        pts.push([p.x, p.y, p.z]);
        if (j > 0 && j < 10) bulbs.push([new THREE.Vector3(p.x, p.y - 0.2, p.z), bulbs.length]);
      }
      wires.add(tube(pts, 0.035, 20, 4), { c: '#4b3a5a' });
    }
    // the big tree, wound with lights
    const treeAt = place(new THREE.Vector3(), CLEAR_S + 16, 0, -0.2);
    const big = new THREE.Mesh(M.treeGeometry(0), mats.solid);
    big.position.copy(treeAt); big.scale.set(15, 14, 15); big.castShadow = true;
    this.village.add(big);
    for (let i = 0; i < 46; i++) {
      const t = i / 46, a = i * 0.72, rad = 15 * 0.31 * (1 - t * 0.86) + 0.25;
      bulbs.push([new THREE.Vector3(treeAt.x + Math.sin(a) * rad, treeAt.y + 14 * (0.17 + t * 0.78), treeAt.z + Math.cos(a) * rad), i]);
    }
    const wire = new THREE.Mesh(wires.build(), mats.solid);
    this.village.add(wire);
    const bulbGeo = new Builder().add(ball(1, 8, 6), { c: '#ffffff' }).build();
    this.bulbs = new THREE.InstancedMesh(bulbGeo, mats.glow, bulbs.length + 1);
    bulbs.forEach(([at], i) => {
      mLocal.makeScale(0.17, 0.21, 0.17).setPosition(at);
      this.bulbs.setMatrixAt(i, mLocal);
      this.bulbs.setColorAt(i, BULBS[i % BULBS.length]);
    });
    mLocal.makeScale(0.6, 0.6, 0.6).setPosition(treeAt.x, treeAt.y + 14.6, treeAt.z);
    this.bulbs.setMatrixAt(bulbs.length, mLocal);
    this.bulbs.setColorAt(bulbs.length, BULBS[1]);
    this.bulbs.frustumCulled = false;
    this.village.add(this.bulbs);
    scene.add(this.village);
    this.all.push(cabins, windows);
    this.own.push(big.geometry, wire.geometry, bulbGeo, this.bulbs);
  }

  begin(dt: number) {
    this.time += dt;
    for (const k of ITEM_KINDS) this.items[k].begin();
    for (const b of [this.tree, this.rock, this.heap, this.turbos, this.ice, this.gate, this.door, this.bits.twig, this.bits.leaf, this.bits.rock]) b.begin();
    for (const k of KIDS) { this.rings[k].begin(); this.ramps[k].begin(); this.bells[k].begin(); }
    this.fx.begin();
  }
  end() {
    for (const k of ITEM_KINDS) this.items[k].end();
    for (const b of [this.tree, this.rock, this.heap, this.turbos, this.ice, this.gate, this.door, this.bits.twig, this.bits.leaf, this.bits.rock]) b.end();
    for (const k of KIDS) { this.rings[k].end(); this.ramps[k].end(); this.bells[k].end(); }
    this.fx.end();
  }

  /** Forest, poles and lanterns depend only on where the camera is. */
  scenery(camS: number, lantern: number, night: number) {
    this.village.visible = camS > ROUND_LENGTH - 215;
    const from = Math.floor((camS - 2) / DECOR);
    if (from !== this.decorFrom) {
      this.decorFrom = from;
      this.poles.begin(); this.lanterns.begin();
      for (const b of this.decor) b.begin();
      for (let c = from; c < from + 40; c++) for (const side of [-1, 1]) for (let row = 0; row < 3; row++) {
        const h1 = hash(c * 3 + row, side), h2 = hash(c * 3 + row, side + 9);
        if (row === 0 && h1 < 0.25) continue;
        const s = (c + h1) * DECOR;
        const x = side * (edgeAt(s) + [3.2, 9, 17][row] + h2 * [4.5, 7, 16][row]);
        const size = [3.6, 5.2, 7.5][row] * (0.75 + 0.55 * h2);
        if (s > CLEAR_S - 6 && s < CLEAR_S + 34 && Math.abs(x) < 29) continue;
        // never between the join camera and the three friends, nor in front of the vista
        if (s < 14 && Math.abs(x) < 24 - s * 0.3) continue;
        place(p, s, x, -0.15);
        this.decor[(c + row) & 1].add(p, (h2 - 0.5) * 0.08, h1 * 6.3, (h1 - 0.5) * 0.08, size * 1.05, size, size * 1.05);
      }
      const s0 = from * DECOR;
      for (let i = Math.floor(s0 / 8); i < Math.floor((s0 + 190) / 8); i++) {
        const s = i * 8 + 4;
        if (s < -20 || s > ROUND_LENGTH - 8) continue;
        for (const side of [-1, 1]) {
          place(p, s, side * (edgeAt(s) - 0.1), -0.1);
          this.poles.add(p, 0, 0, side * -0.06, 1);
        }
      }
      for (let i = Math.floor(s0 / LANTERN_STEP); i < (s0 + 190) / LANTERN_STEP; i++) for (const side of [-1, 1]) {
        const s = i * LANTERN_STEP + (side > 0 ? LANTERN_STEP / 2 : 0);
        if (s < -24 || s > CLEAR_S + 6) continue;
        place(p, s, side * (edgeAt(s) + 0.3), -0.1);
        this.lanterns.add(p, 0, side > 0 ? Math.PI : 0, 0, 1);
      }
      this.poles.end(); this.lanterns.end();
      for (const b of this.decor) b.end();
    }
    // lamps change with the light, halos with the camera
    this.lamps.begin();
    tint.setRGB(0.55 + 0.75 * lantern, 0.5 + 0.7 * lantern, 0.55 + 0.4 * lantern);
    const s0 = from * DECOR;
    for (let i = Math.floor(s0 / LANTERN_STEP); i < (s0 + 190) / LANTERN_STEP; i++) for (const side of [-1, 1]) {
      const s = i * LANTERN_STEP + (side > 0 ? LANTERN_STEP / 2 : 0);
      if (s < -24 || s > CLEAR_S + 6) continue;
      place(p, s, side * (edgeAt(s) + 0.3) - side * 0.72, 2.3);
      this.lamps.add(p, 0, 0, 0, 1, 1, 1, tint);
      this.fx.add(p, 1.9 + 0.1 * Math.sin(this.time * 5 + i * 3), FX.warm, 0.62 * lantern);
    }
    this.lamps.end();
    if (this.village.visible && night > 0.2) {
      for (const [x, ds] of [[-12, 13], [-4.6, 21], [5.5, 20], [13, 12]]) {
        place(p, CLEAR_S + ds - 2.6, x, 1.6);
        this.fx.add(p, 3.6, FX.warm, 0.28 * night);
      }
    }
  }

  /** String lights chase to the beat (party), otherwise twinkle calmly. */
  twinkle(beat: number, lively: boolean) {
    if (!this.village.visible) return;
    const step = Math.floor(lively ? beat * 2 : this.time * 1.2);
    for (let i = 0; i < this.bulbs.count - 1; i++) {
      tint.copy(BULBS[(i + step) % BULBS.length]).multiplyScalar((i + step) % 2 ? 1 : 0.62);
      this.bulbs.setColorAt(i, tint);
    }
    this.bulbs.instanceColor!.needsUpdate = true;
  }

  ringBell(id: number) { this.bellAt.set(id, this.time); }
  resetRound() { this.bellAt.clear(); }

  /** One item wearing its owner's ring. */
  owned(kind: ItemKind, kid: KidIndex, at: THREE.Vector3, size: number, spin: number, pulse: number) {
    this.items[kind].add(at, 0, spin, 0, size * 1.22);
    this.rings[kid].add(at, 0, 0, 0, size * 0.98 * pulse);
    this.fx.add(at, size * 2.0, KID_FX[kid], 0.75);
    this.fx.add(at, size * 0.95, FX.white, 0.75);
  }

  things(state: GameState, camS: number) {
    const { things, ball: b } = state;
    const t = this.time;
    let i = 0;
    let hi = things.length;
    while (i < hi) { const mid = (i + hi) >> 1; if (things[mid].s < camS - 1) i = mid + 1; else hi = mid; }
    // ramps and gates are long: start a little earlier
    for (i = Math.max(0, i - 3); i < things.length && things[i].s < b.s + AHEAD; i++) this.thing(things[i], state, t, camS);
  }

  private thing(o: Thing, state: GameState, t: number, camS: number) {
    // rises out of the snow at the far end instead of popping in
    const rise = Math.min(1, (state.ball.s + AHEAD - o.s) / 14);
    const near = Math.max(0, Math.min(1, (o.s - camS - 1) / 3.5));
    switch (o.type) {
      case 'snow': {
        if (o.taken) return;
        place(p, o.s, o.x, -0.12);
        const breathe = 1 + 0.04 * Math.sin(t * 3 + o.id);
        this.heap.add(p, 0, o.id, 0, o.r * 1.15 * rise, o.r * 1.15 * breathe * rise, o.r * 1.15 * rise);
        p.y += 0.2;
        this.fx.add(p, o.r * 2.4, FX.shade, 0.8, 0, 0, true);
        const wink = Math.max(0, Math.sin(t * 2.6 + o.id * 2.3));
        p.y += o.r * 1.25; p.x += o.r * 0.35; p.z += 0.5;
        this.fx.add(p, 0.5 + 0.55 * wink, FX.white, wink, 2, 0, false, o.id);
        return;
      }
      case 'item': {
        if (o.taken || !state.sleds[o.kid].present && (state.sleds[0].present || state.sleds[1].present)) return;
        const far = Math.max(0, (o.s - camS - 28) / 100);
        const size = (1.12 + far * 0.7) * rise * (0.4 + 0.6 * near);
        const bob = 0.1 * Math.sin(t * 3 + o.id * 1.7);
        const air = o.h > 1;
        place(p, o.s, o.x, air ? o.h + 0.55 + bob : 1.22 * size + 0.12 + bob);
        this.owned(o.kind, o.kid, p, size, 0.75 * Math.sin(t * 1.9 + o.id), 1 + 0.045 * Math.sin(t * 5 + o.id));
        p.y = worldY(o.s, o.x) + 0.1;
        this.fx.add(p, 1.15 * size, KID_FX[o.kid], air ? 0.4 : 0.8, 1, 0.45, true);
        return;
      }
      case 'tree': case 'rock': {
        const age = o.hit < 0 ? 9 : state.time - o.hit;
        const sway = age < 1.4 ? Math.sin(age * 22) * 0.2 * (1 - age / 1.4) : 0;
        place(p, o.s, o.x, -0.1);
        if (o.type === 'tree') {
          const h = (2.5 + o.r * 2.4) * rise;
          const w = h * 1.02;
          this.tree.add(p, sway * 0.5, o.id * 1.3, sway, w, h * (1 + sway * 0.2), w);
          this.fx.add(place(q, o.s, o.x, 0.12), h * 0.42, FX.shade, 0.5, 0, 0, true);
        } else this.rock.add(p, 0, o.id * 2.1, sway * 0.4, o.r * 1.12 * rise);
        return;
      }
      case 'wall': {
        if (o.broken) return;
        const n = Math.max(4, Math.round((o.halfWidth * 2) / 1.25));
        const w = (o.halfWidth * 2) / n;
        const shake = state.ball.bump > 0.3 && Math.abs(o.s - state.ball.s) < 5 ? 0.05 : 0;
        for (let r = 0; r < 2; r++) for (let c = 0; c < n - r; c++) {
          const x = o.x - o.halfWidth + (c + 0.5 + r * 0.5) * w + shake * Math.sin(t * 60 + c);
          const h = 1.2;
          place(p, o.s, x, (h * 0.48 + r * h * 0.92) * rise);
          this.ice.add(p, 0, yawAt(o.s) + (hash(c, o.id + r) - 0.5) * 0.35, (hash(c, r + 7) - 0.5) * 0.1, w * 1.06, h * rise, 1.05);
        }
        return;
      }
      case 'turbo': {
        place(p, o.s, o.x, 0.04);
        this.turbos.add(p, pitchAt(o.s), yawAt(o.s), 0, rise);
        // a light running downhill over the arrows
        const u = (t * 1.6 + o.id * 0.13) % 1;
        place(q, o.s - 2 + u * 4, o.x, 0.2);
        this.fx.add(q, 2.2 * rise, FX.gold, Math.sin(u * Math.PI) * 0.7, 1, 0.5, true);
        return;
      }
      case 'ramp': {
        place(p, o.s, o.x, 0.02);
        this.ramps[o.kid].add(p, pitchAt(o.s + o.length / 2), yawAt(o.s), 0, o.halfWidth, rise, o.length);
        // running lights towards the lip
        for (let k = 0; k < 3; k++) {
          const u = (t * 0.7 + k / 3) % 1;
          place(q, o.s - 5 + u * 4.6, o.x, 0.14);
          this.fx.add(q, 0.95, KID_FX[o.kid], Math.sin(u * Math.PI) * 0.75, 1, 0.5, true);
        }
        return;
      }
      case 'gate': {
        const yaw = yawAt(o.s);
        place(p, o.s, 0, 0);
        this.gate.add(p, 0, yaw, 0, 1, rise, 1);
        const ease = o.open * o.open * (3 - 2 * o.open);
        for (const side of [-1, 1]) {
          place(p, o.s, side * 11.1, 0);
          this.door.add(p, 0, yaw + (side < 0 ? ease * 1.75 : -ease * 1.75), 0, side < 0 ? 10.9 : -10.9, rise, side < 0 ? 1 : -1);
        }
        for (const kid of KIDS) {
          const rung = this.bellAt.get(o.id * 2 + kid);
          const age = rung === undefined ? 99 : t - rung;
          const swing = age < 4 ? Math.sin(age * 9) * 0.85 * Math.exp(-age * 0.9) : o.rung[kid] ? 0 : Math.sin(t * 2.4 + kid) * 0.1;
          const x = o.bellX[kid];
          place(p, o.s - 0.75, x, 5.0 + 1.5 * (1 - (x / 11.6) ** 2) - 0.45);
          const size = 1.35 + (o.rung[kid] ? 0 : 0.07 * Math.sin(t * 5));
          this.bells[kid].add(p, 0, yaw, swing, size);
          p.y -= 1.2;
          this.fx.add(p, 3.1, KID_FX[kid], o.rung[kid] ? 0.35 : 0.72);
          if (o.rung[kid]) this.fx.add(p, 2.8, FX.gold, 0.5, 2, 0, false, t);
          else {
            // a landing spot under the bell shows where to drive
            for (let k = 0; k < 2; k++) {
              const u = (t * 0.8 + k * 0.5) % 1;
              place(q, o.s - 3.4, x, 0.14);
              this.fx.add(q, 0.7 + u * 2.4, KID_FX[kid], (1 - u) * 0.9, 1, 0.3, true);
            }
          }
        }
        return;
      }
    }
  }

  /** Fixed to a moving parent: ball bits, things on the snowman. */
  attached(b: Batch, parent: THREE.Matrix4, at: THREE.Vector3, rot: THREE.Quaternion, size: number) {
    b.matrix(mBase.multiplyMatrices(parent, mLocal.compose(at, rot, one.setScalar(size))));
  }

  dispose() {
    for (const b of this.all) { b.mesh.geometry.dispose(); b.mesh.dispose(); }
    this.fx.mesh.geometry.dispose(); this.fx.material.dispose();
    for (const o of this.own) o.dispose();
  }
}
