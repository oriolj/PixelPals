/** Who gives lamp light right now: lamp blocks light the actors near them, carried lamps light everything. */
import type * as THREE from 'three';
import { lampAt, type LampSpot } from './mesher.ts';

export interface LampSource { object: THREE.Object3D; spots(): Iterable<LampSpot> }
/** Lamp blocks, by world. */
export const lampWorlds = new Set<LampSource>();
/** Carried lamps: position and strength, kept up to date by their actor. */
export interface Glow { object: THREE.Object3D; at: THREE.Vector3; strength: number }
export const glows = new Set<Glow>();

/** Shown at all? A world of another screen must not light this one. */
export function shown(o: THREE.Object3D): boolean {
  let top = o;
  for (;;) {
    if (!top.visible) return false;
    if (!top.parent) return (top as THREE.Scene).isScene === true;
    top = top.parent;
  }
}

/** Lamp light at a point, 0..1. */
export function lampLight(x: number, y: number, z: number, worlds: Iterable<LampSource> = lampWorlds): number {
  let dark = 1;
  for (const w of worlds) {
    const o = w.object.position;
    for (const l of w.spots()) dark *= 1 - lampAt(Math.hypot(l.x + o.x - x, l.y + o.y - y, l.z + o.z - z));
  }
  return 1 - dark;
}
export const litWorlds = () => [...lampWorlds].filter((w) => shown(w.object));
