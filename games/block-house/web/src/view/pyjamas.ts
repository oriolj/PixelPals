/** Six pyjamas for the visitors: the kit's sleepwalker with other colours on its cap, stripes and slippers. */
import * as THREE from 'three';
import type { Actor } from '@shared/blocks/contract.ts';

// The colours of the kit's sleepwalker, and what each look wears instead.
const PARTS = ['#ff8a7a', '#fff3dc', '#5b8def', '#6d9cf5', '#ffd84a', '#ffb3cf', '#c9b2ea', '#b89ee0', '#a98cd6'] as const;
const LOOKS: readonly (readonly string[])[] = [
  //  stripes    cloth      cap        cap top    pompom     slippers   skin       ears       eyelids
  ['#ff8a7a', '#fff3dc', '#5b8def', '#6d9cf5', '#ffd84a', '#ffb3cf', '#c9b2ea', '#b89ee0', '#a98cd6'],
  ['#4fc3b4', '#f2fff8', '#e2607f', '#f07c97', '#ffffff', '#ffe08a', '#b6e0c4', '#9ccfae', '#86bb9b'],
  ['#ffd84a', '#7d8bf0', '#ffb23e', '#ffc765', '#ff7bd0', '#ffffff', '#f3c4d8', '#e2a9c2', '#cf8fac'],
  ['#ffffff', '#f06fa0', '#7a5bd0', '#9074e0', '#7be3ff', '#7be3ff', '#b9d6f5', '#9dc0e6', '#86a9d2'],
  ['#8a6be0', '#e6dcff', '#3fb67a', '#5acb90', '#ff8a7a', '#c4f0a0', '#f1d3a8', '#e0bd8c', '#cba576'],
  ['#ff9a3c', '#d8f4ff', '#2f9fc4', '#49b8dc', '#ffd84a', '#ff8a7a', '#d7c1f0', '#bfa5e0', '#a98cd6'],
];
const cache = new Map<number, THREE.BufferGeometry>();

export function dress(actor: Actor, look: number): void {
  const i = ((look % LOOKS.length) + LOOKS.length) % LOOKS.length;
  actor.object.traverse((o) => {
    const mesh = o as THREE.SkinnedMesh;
    if (!mesh.isSkinnedMesh) return;
    let g = cache.get(i);
    if (!g) {
      cache.set(i, g = mesh.geometry.clone());
      const color = g.getAttribute('color') as THREE.BufferAttribute;
      const from = PARTS.map((c) => new THREE.Color(c)), to = LOOKS[i].map((c) => new THREE.Color(c));
      for (let v = 0; v < color.count; v++) {
        const n = from.findIndex((c) => Math.abs(c.r - color.getX(v)) + Math.abs(c.g - color.getY(v)) + Math.abs(c.b - color.getZ(v)) < 0.004);
        if (n >= 0) color.setXYZ(v, to[n].r, to[n].g, to[n].b);
      }
    }
    mesh.geometry = g;
  });
}
