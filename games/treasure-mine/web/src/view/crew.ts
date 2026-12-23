/** Everybody who walks: the three players and the six animals, shared by all scenes. */
import * as THREE from 'three';
import { kit, SEAT_COLORS, type Actor, type BlockStage, type Crumbs } from '@shared/blocks/index.ts';
import { lookOf, type GameState } from '../contract.ts';
import { ease, type Pens, type Rig } from './gfx.ts';

const ANIMAL_IDS = ['chicken', 'chicken', 'sheep', 'sheep', 'wolf', 'wolf'] as const;

export class Crew {
  readonly players: Actor[];
  readonly animals: Actor[];
  private turns = new Map<Actor, number>();
  private xray;
  private seen = new Set<Actor>();
  constructor(stage: BlockStage) {
    this.xray = kit.createXRay(stage);
    const make = (id: Actor['id']): Actor => { const a = kit.createActor(id, 'own'); a.object.rotation.order = 'YXZ'; a.object.visible = false; stage.scene.add(a.object); return a; };
    this.players = (['grownup', 'heroA', 'heroB'] as const).map((id, i) => { const a = make(id); a.setSeatColor(SEAT_COLORS[i]); if (i) this.xray.add(a, SEAT_COLORS[i]); return a; });
    this.animals = ANIMAL_IDS.map((id, i) => { const a = make(id); a.setSeatColor(SEAT_COLORS[1 + (i % 2)]); return a; });
  }
  begin(): void { this.seen.clear(); }
  /** Put an actor in the scene this frame. Turning is eased. */
  put(a: Actor, x: number, y: number, z: number, turn: number, tall: number, dt: number, tiltX = 0, tiltZ = 0): void {
    if (!Number.isFinite(x + y + z + turn + tall + tiltX + tiltZ)) return;
    const was = a.object.visible ? this.turns.get(a) ?? turn : turn, now = was + Math.atan2(Math.sin(turn - was), Math.cos(turn - was)) * ease(14, dt);
    this.turns.set(a, now);
    a.object.position.set(x, y, z);
    a.object.rotation.set(tiltX, now, tiltZ);
    a.object.scale.setScalar(tall / a.height);
    this.seen.add(a);
  }
  /** Hide and rest whoever was not put, move the others. */
  end(dt: number, beat: number): void {
    for (const a of [...this.players, ...this.animals]) {
      a.object.visible = this.seen.has(a);
      if (!a.object.visible) continue;
      a.beat = beat;
      a.update(dt);
    }
  }
  hide(): void { for (const a of [...this.players, ...this.animals]) a.object.visible = false; }
}

/** What a scene may use. */
export interface Ctx {
  stage: BlockStage; crew: Crew; pens: Pens; crumbs: Crumbs; rig: Rig;
  lights: THREE.PointLight[];   // always five, so that no shader is ever rebuilt
  t: number;                    // seconds of drawing, for idle movement
}
export function light(l: THREE.PointLight, x: number, y: number, z: number, c: string, strength: number, reach: number): void {
  if (!Number.isFinite(x + y + z + strength)) return;
  l.position.set(x, y, z); l.color.set(c); l.intensity = strength; l.distance = reach;
}
/** An animal's index in the crew. */
export const animalIndex = (a: GameState['animals'][number]): number => lookOf(a.depth) * 2 + a.kid;
export const ANIMAL_TALL = [0.95, 1.2, 1.2];
