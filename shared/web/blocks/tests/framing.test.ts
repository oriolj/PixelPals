import * as THREE from 'three';
import { expect, it } from 'vitest';
import { createFraming } from '../framing.ts';

it('keeps every point in view from any side', () => {
  const camera = new THREE.PerspectiveCamera(38, 16 / 9, 0.5, 500), frame = createFraming(camera);
  const points = [{ x: -9, y: 0, z: 4 }, { x: 12, y: 3, z: -6 }, { x: 0, y: 8, z: 0 }];
  for (const yaw of [0, 1, 2.5, -2]) for (const pitch of [0.1, 0.6, 1.2]) {
    frame(points, { yaw, pitch, minDistance: 2, maxDistance: 200, snap: true }, 0);
    camera.updateMatrixWorld();
    for (const p of points) {
      const v = new THREE.Vector3(p.x, p.y, p.z).project(camera);
      expect(Math.max(Math.abs(v.x), Math.abs(v.y))).toBeLessThan(1);
    }
  }
  frame([], { yaw: 0, pitch: 0, minDistance: 1, maxDistance: 2 }, 0.1);
  frame([{ x: NaN, y: 0, z: 0 }], { yaw: 0, pitch: 0, minDistance: 1, maxDistance: 2 }, 0.1);
  expect(camera.position.toArray().every(Number.isFinite)).toBe(true);
});
