import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

/**
 * Many small coloured meshes that never move apart become one: one draw call instead of thirty. The trackers share the
 * GPU with the game, so draw calls count double here. Returns the merged mesh, in the group's own space; the group's
 * parts are thrown away. Every part's plain material colour is kept (per vertex), and `userData.rough` as the attribute `rough`:
 * how matt it is, for materials that read it. Its other settings are not.
 */
export function bake(group: THREE.Object3D, material: THREE.Material): THREE.Mesh {
  group.updateMatrixWorld(true);
  const home = group.matrixWorld.clone().invert(), parts: THREE.BufferGeometry[] = [];
  group.traverse((o) => {
    if (!(o instanceof THREE.Mesh)) return;
    const g = (o.geometry as THREE.BufferGeometry).index ? (o.geometry as THREE.BufferGeometry).toNonIndexed() : (o.geometry as THREE.BufferGeometry).clone();
    for (const name of Object.keys(g.attributes)) if (!['position', 'normal', 'color'].includes(name)) g.deleteAttribute(name);
    const { count } = g.attributes.position, { color } = o.material as THREE.MeshStandardMaterial, paint = new Float32Array(count * 3), own = g.attributes.color;
    for (let i = 0; i < count; i++) paint.set(own ? [own.getX(i) * color.r, own.getY(i) * color.g, own.getZ(i) * color.b] : [color.r, color.g, color.b], i * 3);
    g.setAttribute('color', new THREE.BufferAttribute(paint, 3));
    g.setAttribute('rough', new THREE.BufferAttribute(new Float32Array(count).fill((o.material as THREE.Material).userData.rough ?? 0.9), 1));
    parts.push(g.applyMatrix4(home.clone().multiply(o.matrixWorld)));
    o.geometry.dispose();
    (o.material as THREE.Material).dispose();
  });
  const merged = mergeGeometries(parts);
  for (const p of parts) p.dispose();
  group.clear();
  const mesh = new THREE.Mesh(merged, material);
  mesh.castShadow = mesh.receiveShadow = true;
  return mesh;
}
