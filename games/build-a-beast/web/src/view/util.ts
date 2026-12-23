/** Small maths shared by the view. */
import * as THREE from 'three';
import type { Block } from '@shared/blocks/contract.ts';

export const PI = Math.PI;
export const clamp = (x: number, a = 0, b = 1) => Math.max(a, Math.min(b, x));
export const smooth = (x: number) => { const t = clamp(x); return t * t * (3 - 2 * t); };
export const mix = (a: number, b: number, t: number) => a + (b - a) * t;
/** Frame-rate independent easing factor. */
export const ease = (rate: number, dt: number) => 1 - Math.exp(-rate * dt);
/** 0 -> 1 with an overshoot. */
export const back = (x: number) => { const t = clamp(x) - 1; return 1 + t * t * (2.7 * t + 1.7); };
export const wrap = (a: number) => a - Math.round(a / (2 * PI)) * 2 * PI;

/** Flat colours of the blocks, for ghosts, crumbs and splashes. */
const HEX: Record<Block, string> = {
  grass: '#6cc24a', dirt: '#9a6a43', stone: '#9aa0ab', sand: '#f0dc9a', snow: '#f7fbff', wood: '#7d5636', leaves: '#3f9d4a',
  planks: '#d3a25f', brick: '#c65a4a', cobble: '#7f8590', glass: '#c9f0ff', water: '#3f9be8', ice: '#a9e2ff', coal: '#3b3d49',
  gold: '#ffcf3f', diamond: '#6ff0ea', ruby: '#f0436a', emerald: '#32cf7c', lamp: '#ffe08a', cloud: '#ffffff', white: '#ffffff',
  red: '#f0453c', orange: '#ff8f2e', yellow: '#ffd84a', green: '#5cc94a', blue: '#3f7fe8', purple: '#9a5fe0', pink: '#ff8fc0', black: '#34344a',
};
export const BLOCK_COLOR = Object.fromEntries(Object.entries(HEX).map(([k, v]) => [k, new THREE.Color(v)])) as Record<Block, THREE.Color>;

const pos = new THREE.Vector3(), rot = new THREE.Quaternion(), sca = new THREE.Vector3(), eul = new THREE.Euler(0, 0, 0, 'YXZ');
/** Position, rotation (yaw first, then pitch and roll) and scale in one matrix. */
export function place(out: THREE.Matrix4, x: number, y: number, z: number, s = 1, rx = 0, ry = 0, rz = 0, sy = s, sz = s): THREE.Matrix4 {
  return out.compose(pos.set(x, y, z), rot.setFromEuler(eul.set(rx, ry, rz, 'YXZ')), sca.set(s, sy, sz));
}
