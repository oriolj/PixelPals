/** Each child's big target, in their colour, drawn over everything so it is never lost. */
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { SEAT_COLORS } from '@shared/blocks/index.ts';
import type { GameState } from '../contract.ts';

export function createTargets() {
  const object = new THREE.Group();
  const flat = (color: string, opacity = 1) => new THREE.MeshBasicMaterial({ color, depthTest: false, depthWrite: false, transparent: true, opacity, toneMapped: false, fog: false, side: THREE.DoubleSide });
  const marks = [0, 1].map((n) => {
    const color = SEAT_COLORS[n + 1], group = new THREE.Group(), ground = new THREE.Group(), lock = new THREE.Group();
    // missiles aim with a circle, the laser with a square: told apart by shape too
    const sides = n ? 4 : 28, turn = n ? Math.PI / 4 : 0;
    const paint = (g: THREE.BufferGeometry, c: string) => {
      const col = new THREE.Color(c);
      g.setAttribute('color', new THREE.Float32BufferAttribute(Array.from({ length: g.attributes.position.count }, () => [col.r, col.g, col.b]).flat(), 3));
      return g;
    };
    const ringAt = (r0: number, r1: number, c: string) => paint(new THREE.RingGeometry(r0, r1, sides, 1, turn), c);
    const merged = (list: THREE.BufferGeometry[]) => { const mat = flat('#ffffff'); mat.vertexColors = true; return new THREE.Mesh(mergeGeometries(list), mat); };
    const outer = merged([ringAt(2.3, 3, color), ringAt(3, 3.25, '#2b2748')]);
    outer.rotation.x = -Math.PI / 2;
    ground.add(outer);
    const ticks = [0, 1, 2, 3].map((k) => paint(new THREE.PlaneGeometry(0.4, 1.3).translate(0, 2.5, 0).rotateZ((-k * Math.PI) / 2), color));
    lock.add(merged([ringAt(1.5, 2.05, color), ringAt(2.05, 2.3, '#ffffff'), ringAt(0, 0.45, '#ffffff'), ...ticks]));
    const arrow = new THREE.Mesh(new THREE.ConeGeometry(0.9, 1.8, 4).rotateX(Math.PI), flat(color));
    const stem = new THREE.Mesh(new THREE.BoxGeometry(0.22, 1, 0.22), flat(color, 0.5));
    group.add(ground, lock, arrow, stem);
    group.traverse((o) => { o.renderOrder = 10; });
    object.add(group);
    return { group, ground, lock, arrow, stem, at: new THREE.Vector3() };
  });
  let t = 0;
  return {
    object,
    update(state: GameState, camera: THREE.Camera, dt: number): void {
      t += dt;
      for (const [n, mark] of marks.entries()) {
        const w = state.weapons[n];
        mark.group.visible = state.phase === 'play';
        const k = dt ? Math.min(1, dt * 18) : 1;
        mark.at.lerp(new THREE.Vector3(w.tx, w.ty, w.tz), mark.at.lengthSq() ? k : 1);
        mark.ground.position.set(w.cx, 0.3, w.cz);
        mark.ground.rotation.y = n ? 0 : t;
        mark.lock.position.copy(mark.at);
        mark.lock.quaternion.copy(camera.quaternion);
        const firing = w.beam > 0 || w.cooldown > 0.55;
        mark.lock.rotateZ(n ? t * 1.5 : -t * 1.5);
        const full = w.power >= 1 || w.mega > 0;
        mark.lock.scale.setScalar(full ? 2 + 0.45 * Math.sin(t * 11) : w.locked ? (firing ? 1.3 : 1.1 + 0.08 * Math.sin(t * 7)) : 0.7);
        mark.ground.scale.setScalar(full ? 1.7 + 0.3 * Math.sin(t * 11) : 1);
        const lift = 5 + Math.sin(t * 5 + n * 2) * 0.5 + n * 0.8;
        mark.arrow.position.set(mark.at.x, mark.at.y + lift, mark.at.z);
        mark.arrow.rotation.y = t * 2;
        mark.stem.position.set(mark.at.x, mark.at.y + lift / 2 + 0.5, mark.at.z);
        mark.stem.scale.y = lift - 3;
      }
    },
  };
}
