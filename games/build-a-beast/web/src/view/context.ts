/** What the workshop and the road share: stage, batches, actors, particles and the beasts. */
import * as THREE from 'three';
import { kit, SEAT_COLORS, type Actor, type BlockStage, type BlockSwarm } from '@shared/blocks/index.ts';
import type { GameState, Seat } from '../contract.ts';
import { Batch } from './batch.ts';
import { Beast } from './beast.ts';
import { DECOS, PROPS, STANDS, targetGeometry, type Sticker } from './geo.ts';
import { Ghosts } from './ghost.ts';
import { Overlay } from './overlay.ts';
import { Particles, type PropKind } from './particles.ts';
import { back } from './util.ts';

export const SEAT = SEAT_COLORS.map((c) => new THREE.Color(c));
export const col = (c: string) => new THREE.Color(c);
type TargetKind = `target${0 | 1}${0 | 1 | 2 | 3}`;
export type SolidKind = PropKind | Sticker | TargetKind;

const TARGET_COLORS = [['#2f8fff', '#a8dcff', '#1d5fc4'], ['#ff8a1f', '#ffe08a', '#c95a0c']] as const;
const targets = Object.fromEntries([0, 1].flatMap((k) => [0, 1, 2, 3].map((l) => [`target${k}${l}`, () => targetGeometry(l, TARGET_COLORS[k][0], TARGET_COLORS[k][1], TARGET_COLORS[k][2])]))) as Record<TargetKind, () => THREE.BufferGeometry>;

export class Context {
  readonly stage: BlockStage;
  readonly workshop = new THREE.Group();
  readonly road = new THREE.Group();
  readonly game = new THREE.Group();      // both of them; hidden while joining
  readonly solid: Batch<SolidKind>;
  readonly glow: Batch<SolidKind>;
  readonly swarm: BlockSwarm;
  readonly parts = new Particles(520);
  readonly ghosts: Ghosts;
  readonly overlay: Overlay;
  readonly actors: Actor[];
  readonly beasts: Beast[] = [];
  readonly m = new THREE.Matrix4();
  readonly m2 = new THREE.Matrix4();
  readonly v = new THREE.Vector3();
  /** The view's own clock, for wobbles. */
  t = 0;

  constructor(canvas: HTMLCanvasElement) {
    this.stage = kit.createStage(canvas);
    const { scene } = this.stage;
    scene.add(this.game);
    this.game.add(this.workshop, this.road);
    const models = { ...PROPS, ...DECOS, ...targets };
    this.solid = new Batch<SolidKind>(this.game, models, 900, new THREE.MeshLambertMaterial({ vertexColors: true }), true);
    this.glow = new Batch<SolidKind>(this.game, models, 800, new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, depthWrite: false }), false);
    this.solid.mesh.renderOrder = 1.5; // after the silhouettes: a crown or a rail does not count as hiding somebody
    this.glow.mesh.renderOrder = 20;
    this.swarm = kit.createSwarm(420);
    this.game.add(this.swarm.object);
    this.ghosts = new Ghosts(this.game, 260);
    this.overlay = new Overlay(scene);
    const cast = kit.castFromUrl(), xray = kit.createXRay(this.stage);
    this.actors = (['grownup', 'heroA', 'heroB'] as const).map((id, i) => {
      const a = kit.createActor(id, cast);
      a.setSeatColor(SEAT_COLORS[i]);
      a.object.rotation.order = 'YXZ';
      xray.add(a, SEAT_COLORS[i]);
      this.game.add(a.object);
      return a;
    });
  }

  /** One Beast per figure of the state; a new run or a jump makes new ones. */
  syncBeasts(state: GameState): void {
    state.figures.forEach((f, i) => {
      if (this.beasts[i]?.figure === f) return;
      this.beasts[i]?.dispose();
      this.beasts[i] = new Beast(this.game, f);
    });
    while (this.beasts.length > state.figures.length) this.beasts.pop()!.dispose();
  }

  /** What the children stuck on. `now` = state.time, for the little bounce when it lands. */
  drawDecos(beast: Beast, now: number): void {
    for (const d of beast.figure.decos) {
      if (d.kind === 'paint') continue;
      beast.voxelMatrix(d.voxel, this.m, d.nx * 0.5, d.ny * 0.5, d.nz * 0.5);
      this.solid.add(d.kind, this.m.multiply(facing(d.kind, d.nx, d.ny, d.nz, back((now - d.at) / 0.3) * 1.15 + 0.01)));
    }
  }
  /** An actor on a rider's place (or any matrix), turned by `yaw`, at a size. */
  seatActor(seat: Seat, at: THREE.Matrix4, size: number, yaw = 0): void {
    const o = this.actors[seat].object;
    at.decompose(o.position, o.quaternion, this.v);
    if (yaw) o.quaternion.multiply(q.setFromAxisAngle(UP, yaw));
    o.scale.setScalar(size);
    o.visible = true;
  }
}

const UP = new THREE.Vector3(0, 1, 0), q = new THREE.Quaternion();
const X = new THREE.Vector3(), Y = new THREE.Vector3(), Z = new THREE.Vector3();
const local = new THREE.Matrix4(), scaler = new THREE.Matrix4();
/** Turns a sticker so it stands on, or looks out of, a face. */
export function facing(kind: Sticker | 'frame', nx: number, ny: number, nz: number, scale: number): THREE.Matrix4 {
  Z.set(nx, ny, nz);
  if (kind !== 'frame' && STANDS.has(kind)) {
    Y.copy(Z).addScaledVector(UP, ny ? 0 : 0.9).normalize(); // on a side it leans up
    X.set(0, 0, 1).cross(Y); if (X.lengthSq() < 0.01) X.set(1, 0, 0);
    X.normalize(); Z.crossVectors(X, Y);
  } else {
    Y.set(0, ny ? 0 : 1, ny ? -ny : 0);
    X.crossVectors(Y, Z);
  }
  return local.makeBasis(X, Y, Z).multiply(scaler.makeScale(scale, scale, scale));
}
