/** The camera that keeps every point in view: it solves its own distance, then eases. */
import * as THREE from 'three';
import type { CameraOptions } from './contract.ts';

const f = new THREE.Vector3(), r = new THREE.Vector3(), u = new THREE.Vector3(), aim = new THREE.Vector3(), p = new THREE.Vector3();
const ease = (rate: number, dt: number) => 1 - Math.exp(-rate * Math.max(0, dt));
const HEADROOM = 1.12; // toys stand up from the points the game gives us

export function createFraming(camera: THREE.PerspectiveCamera) {
  const look = new THREE.Vector3();
  let yaw = 0, pitch = 0.6, dist = 0, fresh = true;
  return (points: readonly { x: number; y: number; z: number }[], o: CameraOptions, dt: number): void => {
    const all = points.filter((q) => Number.isFinite(q.x + q.y + q.z));
    if (!all.length) return;
    const snap = fresh || !!o.snap, margin = o.margin ?? 2;
    fresh = false;
    const turn = Math.atan2(Math.sin(o.yaw - yaw), Math.cos(o.yaw - yaw)); // the short way round
    yaw += turn * (snap ? 1 : ease(3, dt));
    pitch += (o.pitch - pitch) * (snap ? 1 : ease(3, dt));
    f.set(-Math.sin(yaw) * Math.cos(pitch), -Math.sin(pitch), -Math.cos(yaw) * Math.cos(pitch));
    r.set(Math.cos(yaw), 0, -Math.sin(yaw));
    u.crossVectors(r, f);
    const tv = Math.tan(THREE.MathUtils.degToRad(camera.fov / 2)), th = tv * camera.aspect;
    // Centre and distance depend on each other (perspective), so settle them in a few rounds.
    aim.set(0, 0, 0);
    for (const q of all) aim.add(p.set(q.x, q.y, q.z));
    aim.divideScalar(all.length);
    const need = () => {
      let d = 0;
      for (const q of all) {
        p.set(q.x, q.y, q.z).sub(aim);
        const depth = p.dot(f);
        d = Math.max(d, (Math.abs(p.dot(r)) + margin) / th - depth, (Math.abs(p.dot(u)) + margin * HEADROOM) / tv - depth);
      }
      return d;
    };
    let d = need();
    for (let round = 0; round < 4; round++) {
      let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity;
      for (const q of all) {
        p.set(q.x, q.y, q.z).sub(aim);
        const depth = Math.max(0.1, d + p.dot(f));
        const x = p.dot(r) / depth, y = p.dot(u) / depth;
        x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y);
      }
      aim.addScaledVector(r, ((x0 + x1) / 2) * d).addScaledVector(u, ((y0 + y1) / 2) * d);
      d = need();
    }
    d = Math.min(o.maxDistance, Math.max(o.minDistance, d));
    look.lerp(aim, snap ? 1 : ease(4, dt));
    // Open quickly so nobody runs out of the picture, close in slowly.
    dist += (d - dist) * (snap ? 1 : ease(d > dist ? 4 : 1.2, dt));
    camera.position.copy(look).addScaledVector(f, -dist);
    camera.lookAt(look);
  };
}
