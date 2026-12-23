import * as THREE from 'three';
import { BLOCKS, type BlockSwarm } from './contract.ts';
import { litWorlds, lampLight, type LampSource } from './lamps.ts';
import { swarmMaterial, U } from './materials.ts';
import { FACES } from './textures.ts';

const index = new Map(BLOCKS.map((b, i) => [b, i]));
const at = new THREE.Vector3(), turn = new THREE.Quaternion(), angles = new THREE.Euler(), size = new THREE.Vector3(), m = new THREE.Matrix4();

/** Centred unit cube that knows which face is which. */
function cube(): THREE.BoxGeometry {
  const g = new THREE.BoxGeometry(1, 1, 1); // faces in the order +x -x +y -y +z -z
  g.setAttribute('aFace', new THREE.BufferAttribute(Float32Array.from({ length: 24 }, (_, i) => (i >> 2 === 2 ? 1 : i >> 2 === 3 ? 2 : 0)), 1));
  return g;
}

export function createSwarm(max: number): BlockSwarm {
  const geometry = cube(), material = swarmMaterial();
  const tiles = new THREE.InstancedBufferAttribute(new Float32Array(max * 3), 3);
  const light = new THREE.InstancedBufferAttribute(new Float32Array(max * 2), 2);
  for (const a of [tiles, light]) a.setUsage(THREE.DynamicDrawUsage);
  geometry.setAttribute('iTiles', tiles);
  geometry.setAttribute('iLight', light);
  const object = new THREE.InstancedMesh(geometry, material, max);
  object.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  object.castShadow = object.receiveShadow = true;
  object.frustumCulled = false;
  object.renderOrder = 3; // after the silhouettes: a block in the hands does not count as hiding
  object.count = 0;
  let worlds: LampSource[] = [];
  return {
    object,
    begin() { object.count = 0; worlds = U.uLampGain.value > 0.5 ? litWorlds() : []; },
    add(block, x, y, z, scale = 1, rotX = 0, rotY = 0, rotZ = 0, glow = 0) {
      const i = object.count;
      if (i >= max || !Number.isFinite(x + y + z + scale + rotX + rotY + rotZ)) return;
      m.compose(at.set(x, y, z), turn.setFromEuler(angles.set(rotX, rotY, rotZ)), size.setScalar(scale)).toArray(object.instanceMatrix.array, i * 16);
      const f = FACES[index.get(block)!];
      tiles.setXYZ(i, f.top[0], f.side[0], f.bottom[0]);
      light.setXY(i, worlds.length ? lampLight(x, y, z, worlds) * 0.8 : 0, Math.max(glow, block === 'lamp' ? 0.85 : 0));
      object.count++;
    },
    end() {
      object.visible = object.count > 0;
      if (object.count) object.instanceMatrix.needsUpdate = tiles.needsUpdate = light.needsUpdate = true;
    },
    dispose() { geometry.dispose(); material.dispose(); object.dispose(); object.removeFromParent(); },
  };
}
