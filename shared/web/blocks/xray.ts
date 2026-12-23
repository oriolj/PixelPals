import * as THREE from 'three';
import type { Actor, XRay } from './contract.ts';
import { meshes } from './actors.ts';
import { silhouetteMaterial } from './materials.ts';

/** A white outline and the seat's colour inside, drawn only where the world hides the actor. */
export function createXRay(): XRay {
  const shapes = new Map<Actor, THREE.SkinnedMesh[]>();
  const remove = (actor: Actor) => {
    for (const s of shapes.get(actor) ?? []) { s.removeFromParent(); (s.material as THREE.Material).dispose(); }
    shapes.delete(actor);
  };
  return {
    remove,
    add(actor, color) {
      remove(actor);
      const body = meshes.get(actor);
      if (!body) return;
      shapes.set(actor, [silhouetteMaterial('#ffffff', 0.04), silhouetteMaterial(color, 0)].map((material, i) => {
        const s = new THREE.SkinnedMesh(body.geometry, material);
        s.bind(body.skeleton, body.bindMatrix);
        s.frustumCulled = false;
        s.renderOrder = 1 + i * 0.1;
        body.add(s);
        return s;
      }));
    },
  };
}
