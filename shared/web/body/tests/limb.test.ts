import * as THREE from 'three';
import { expect, it } from 'vitest';
import { Limbs, type Sleeve } from '../limb.ts';

const sleeve: Sleeve = { cut: [[0, 0.1], [1, 0.15], [2, 0.12], [3, 0.1]], color: new THREE.Color('#fff'), smooth: 60, fold: (t, a) => 0.004 * Math.sin(t * 40 + a) };
const make = (...at: [number, number, number][]) => { const l = new Limbs([{ points: at.map((p) => new THREE.Vector3(...p)), sleeves: [sleeve] }], new THREE.MeshBasicMaterial()); l.update(); return l.mesh.geometry.attributes; };
const spot = (g: ReturnType<typeof make>, i: number, name = 'position') => new THREE.Vector3().fromBufferAttribute(g[name] as THREE.BufferAttribute, i);
const RING = 17;

it('a bent arm is one smooth tube: no step from ring to ring, and its light points outwards', () => {
  const g = make([0, 1, 0], [0.35, 1, 0], [0.5, 0.5, 0.1], [0.1, 0.4, 0.6]), rings = g.position.count / RING;
  const middle = (r: number) => { const c = new THREE.Vector3(); for (let k = 0; k < RING - 1; k++) c.add(spot(g, r * RING + k)); return c.divideScalar(RING - 1); };
  for (let r = 1; r < rings; r++) {
    expect(middle(r).distanceTo(middle(r - 1))).toBeLessThan(0.05);
    for (let k = 0; k < RING; k++) expect(spot(g, r * RING + k).sub(middle(r)).normalize().dot(spot(g, r * RING + k, 'normal'))).toBeGreaterThan(0.6);
  }
});

it('lost or doubled joints never break the picture', () => {
  for (const g of [make([0, 1, 0], [0, 1, 0], [0, 1, 0], [0, 1, 0]), make([0, 0, 0], [0, 0, 1], [0, 0, 2], [0, 0, 1]), make([0, 1, 0], [0.3, 1, 0], [0.3, 0.5, 0], [0.3, 1, 0])])
    for (const name of ['position', 'normal']) expect([...(g[name].array as Float32Array)].every(Number.isFinite)).toBe(true);
});
