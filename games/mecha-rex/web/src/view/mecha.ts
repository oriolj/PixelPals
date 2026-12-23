/**
 * Our own mecha dinosaur, built of boxes: teal with a cream belly and coral trim, a big friendly jaw,
 * a wind-up key on its back and three open seats where the heroes ride.
 */
import * as THREE from 'three';
import { kit, SEAT_COLORS, type Actor } from '@shared/blocks/index.ts';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { MECHA_SCALE as SCALE, TAIL_NODES, type GameState } from '../contract.ts';
import { cityMaterial } from './palette.ts';

type Box = [number, number, number, number, number, number, string]; // centre, size, colour
const TEAL = '#2fbfae', DEEP = '#1f8c8a', CREAM = '#ffe9b8', CORAL = '#ff6f61', STEEL = '#8e8ab4', INK = '#2b2748', GOLD = '#ffca3a', LIGHT = '#eaffff';

export function createMecha() {
  const object = new THREE.Group();
  const material = cityMaterial(false); // the same toy edges, and it glows a little after dark
  material.vertexColors = true;
  const glow = new THREE.MeshBasicMaterial({ vertexColors: true, toneMapped: false });
  // a pale rim all round, so it stands out from the busiest street
  const rim = new THREE.MeshBasicMaterial({ color: '#fff6cf', side: THREE.BackSide, toneMapped: false, fog: false });
  const body = new THREE.Group();
  object.add(body);
  /** `big` parts get the pale rim and throw a shadow; the rest save their draw calls. */
  function part(boxes: Box[], parent: THREE.Object3D, x = 0, y = 0, z = 0, mat: THREE.Material = material, big = true): THREE.Mesh {
    const geos = boxes.map(([cx, cy, cz, w, h, d, c]) => {
      const g = new THREE.BoxGeometry(w, h, d).translate(cx, cy, cz);
      const col = new THREE.Color(c);
      g.setAttribute('aLit', new THREE.Float32BufferAttribute(Array.from({ length: 24 }, () => [0, 0.22]).flat(), 2));
      g.setAttribute('color', new THREE.Float32BufferAttribute(Array.from({ length: 24 }, () => [col.r, col.g, col.b]).flat(), 3));
      return g;
    });
    const mesh = new THREE.Mesh(mergeGeometries(geos), mat);
    geos.forEach((g) => g.dispose());
    mesh.position.set(x, y, z);
    mesh.castShadow = big && mat === material;
    mesh.receiveShadow = true;
    parent.add(mesh);
    if (big && mat === material) {
      const hull = boxes.filter((b) => Math.min(b[3], b[4], b[5]) > 0.6).map(([cx, cy, cz, w, h, d]) => new THREE.BoxGeometry(w + 0.42, h + 0.42, d + 0.42).translate(cx, cy, cz));
      if (hull.length) mesh.add(new THREE.Mesh(mergeGeometries(hull), rim));
      hull.forEach((g) => g.dispose());
    }
    return mesh;
  }
  const hips = new THREE.Group();
  body.add(hips);
  part([
    [0, 6.6, -0.2, 5.6, 4.6, 5, TEAL], [0, 6.2, 2.45, 3.8, 3.4, 0.4, CREAM], [0, 8.9, -0.4, 5, 0.7, 4.2, DEEP],
    [0, 4.4, -0.2, 4.6, 0.8, 4, STEEL], [0, 7.2, 2.7, 1.4, 1.4, 0.3, GOLD],
    [-2.95, 7.6, -0.4, 0.4, 2.6, 3, CORAL], [2.95, 7.6, -0.4, 0.4, 2.6, 3, CORAL],
    // the neck and the shoulder decks the children ride on
    [0, 9.8, 1.4, 2.6, 2.2, 2.4, TEAL], [-4.7, 9.1, -0.4, 3.2, 0.8, 3.6, DEEP], [4.7, 9.1, -0.4, 3.2, 0.8, 3.6, DEEP],
  ], hips);
  part([[0, 6.2, 2.72, 0.8, 0.8, 0.2, LIGHT], [-1.2, 5, 2.7, 0.5, 0.5, 0.2, SEAT_COLORS[1]], [1.2, 5, 2.7, 0.5, 0.5, 0.2, SEAT_COLORS[2]]], hips, 0, 0, 0, glow);
  // seats: a cup round each child, in the child's colour
  for (const [side, color] of [[-1, SEAT_COLORS[1]], [1, SEAT_COLORS[2]]] as const) {
    const x = side * 5;
    part([[x, 9.9, 0.95, 2.8, 0.9, 0.35, color], [x, 10.3, -2.2, 2.8, 1.7, 0.35, color], [x - 1.45, 9.9, -0.6, 0.35, 0.9, 3, color], [x + 1.45, 9.9, -0.6, 0.35, 0.9, 3, color]], hips, 0, 0, 0, material, false);
  }
  // left: a missile rack; right: a laser dish
  part([[-7.3, 9.8, -0.4, 1.4, 1.8, 2.8, STEEL], [-7.3, 9.4, 1.1, 0.5, 0.5, 0.4, CORAL], [-7.3, 10.3, 1.1, 0.5, 0.5, 0.4, CORAL]], hips, 0, 0, 0, material, false);
  part([[7.3, 9.8, -0.4, 1.2, 1.4, 1.8, STEEL], [7.3, 9.8, 0.8, 1.8, 1.8, 0.3, CREAM]], hips, 0, 0, 0, material, false);
  part([[7.3, 9.8, 1.1, 0.7, 0.7, 0.4, SEAT_COLORS[2]]], hips, 0, 0, 0, glow);

  const head = new THREE.Group();
  head.position.set(0, 10.8, 2.6);
  head.scale.setScalar(1.3);
  hips.add(head);
  part([
    [0, 1, 0.6, 4, 2.2, 3.8, TEAL], [0, 0.8, 3.5, 3.2, 1.7, 2.4, TEAL], [0, 2.3, -0.2, 3.4, 0.5, 2.6, DEEP],
    [-2.2, 1.6, -0.2, 0.5, 1.2, 1.2, GOLD], [2.2, 1.6, -0.2, 0.5, 1.2, 1.2, GOLD],
    [-0.7, 1.6, 4.72, 0.4, 0.3, 0.2, INK], [0.7, 1.6, 4.72, 0.4, 0.3, 0.2, INK],
    [-1.1, -0.2, 4.4, 0.5, 0.5, 0.5, CREAM], [0, -0.2, 4.5, 0.5, 0.5, 0.5, CREAM], [1.1, -0.2, 4.4, 0.5, 0.5, 0.5, CREAM],
    // the driver's cockpit rim
    [0, 2.75, 0.9, 2.8, 0.6, 0.35, SEAT_COLORS[0]], [0, 2.9, -1.35, 2.8, 1, 0.35, SEAT_COLORS[0]], [-1.45, 2.75, -0.2, 0.35, 0.6, 2.5, SEAT_COLORS[0]], [1.45, 2.75, -0.2, 0.35, 0.6, 2.5, SEAT_COLORS[0]],
  ], head);
  const eyes = part([[-1.3, 1.4, 2.55, 0.9, 0.8, 0.2, LIGHT], [1.3, 1.4, 2.55, 0.9, 0.8, 0.2, LIGHT]], head, 0, 0, 0, glow);
  part([[-1.25, 1.35, 2.68, 0.35, 0.45, 0.1, INK], [1.25, 1.35, 2.68, 0.35, 0.45, 0.1, INK]], head, 0, 0, 0, glow);
  const jaw = part([[0, -0.45, 2.3, 3.2, 0.7, 4.6, CREAM], [0, -0.05, 4.3, 2.4, 0.25, 0.4, CORAL]], head, 0, -0.1, 0, material, false);

  const arms = [-1, 1].map((side) => {
    const arm = new THREE.Group();
    arm.position.set(side * 3.2, 7.2, 1);
    hips.add(arm);
    part([[side * 0.4, -0.6, 0.3, 1.1, 2, 1.3, TEAL], [side * 0.4, -1.5, 1.4, 1, 0.9, 2, STEEL], [side * 0.15, -1.5, 2.6, 0.35, 0.5, 0.8, CREAM], [side * 0.75, -1.5, 2.6, 0.35, 0.5, 0.8, CREAM]], arm, 0, 0, 0, material, false);
    return arm;
  });
  const legs = [-1, 1].map((side) => {
    const leg = new THREE.Group();
    leg.position.set(side * 2.3, 5, -0.4);
    body.add(leg);
    part([[side * 0.3, -1, 0, 2, 3, 2.8, DEEP], [side * 0.3, -2.9, -0.2, 1.6, 2, 1.8, STEEL], [side * 0.3, -4.3, 0.6, 2.4, 1.4, 3.6, TEAL],
      [side * 0.3 - 0.7, -4.6, 2.6, 0.5, 0.6, 0.6, CREAM], [side * 0.3, -4.6, 2.6, 0.5, 0.6, 0.6, CREAM], [side * 0.3 + 0.7, -4.6, 2.6, 0.5, 0.6, 0.6, CREAM]], leg);
    return leg;
  });
  // the tail lies where the simulation dragged it, so it is solid exactly where it is seen
  const tail = Array.from({ length: TAIL_NODES - 1 }, (_, i) => {
    const seg = new THREE.Group(), w = 3.2 - i * 0.5;
    seg.scale.setScalar(SCALE);
    object.add(seg);
    part([[0, 0, 0, w, w * 0.8, 2.2, i % 2 ? DEEP : TEAL], [0, w * 0.4 + 0.35, 0, 0.45, 0.9, 1.1, CORAL],
      ...(i === TAIL_NODES - 2 ? [[0, 0, -1.1, 1.5, 1.3, 0.9, GOLD] as Box] : [])], seg);
    return seg;
  });
  // over each child's seat, a gem that grows as their super fills
  const gems = [1, 2].map((seat) => {
    const gem = new THREE.Mesh(new THREE.OctahedronGeometry(1), new THREE.MeshBasicMaterial({ color: SEAT_COLORS[seat], toneMapped: false, fog: false }));
    const halo = new THREE.Mesh(new THREE.TorusGeometry(1.7, 0.22, 6, 24), new THREE.MeshBasicMaterial({ color: '#ffffff', toneMapped: false, fog: false }));
    gem.add(halo);
    gem.position.set(seat === 1 ? -5 : 5, 15, -0.6);
    hips.add(gem);
    return { gem, halo };
  });
  const key = part([[0, 0, -0.7, 0.5, 0.5, 1.6, STEEL], [-1.1, 0, -1.6, 1.4, 1.8, 0.5, GOLD], [1.1, 0, -1.6, 1.4, 1.8, 0.5, GOLD]], hips, 0, 7.6, -2.6, material, false);

  // The pilots: whoever each player chose, big enough to know at a glance.
  const actors: Actor[] = (['grownup', 'heroA', 'heroB'] as const).map((id, seat) => {
    const a = kit.createActor(id, 'own');
    a.setSeatColor(SEAT_COLORS[seat]);
    const k = seat ? 3.1 / a.height : 3.2 / a.height;
    a.object.scale.setScalar(k);
    (seat ? hips : head).add(a.object);
    a.object.position.set(seat === 0 ? 0 : seat === 1 ? -5 : 5, seat === 0 ? 2.55 : 9.5, seat === 0 ? -0.2 : -0.6);
    return a;
  });
  body.scale.setScalar(SCALE);
  let t = 0;

  return {
    object, actors,
    update(state: GameState, dt: number): void {
      t += dt;
      const m = state.mecha, party = state.phase === 'party';
      body.position.set(m.x, 0, m.z);
      body.rotation.y = m.face;
      const step = m.walk * 0.85, moving = m.speed > 0.2 ? 1 : 0;
      const stomp = m.stomp > 0 ? Math.sin((1 - m.stomp / 0.55) * Math.PI) : 0;
      legs[0].rotation.x = Math.sin(step) * 0.55 * moving;
      legs[1].rotation.x = -Math.sin(step) * 0.55 * moving - stomp * 0.9;
      const dance = party ? Math.abs(Math.sin(t * 4.2)) : 0;
      hips.position.y = Math.abs(Math.cos(step)) * 0.45 * moving + stomp * 0.9 + dance * 0.8;
      hips.rotation.x = (m.charge > 0 ? 0.22 : 0) + stomp * -0.08;
      hips.rotation.z = Math.sin(step) * 0.05 * moving + (party ? Math.sin(t * 4.2) * 0.07 : 0);
      tail.forEach((seg, i) => {
        const t2 = m.tail, x0 = t2[i * 2], z0 = t2[i * 2 + 1], x1 = t2[i * 2 + 2], z1 = t2[i * 2 + 3];
        seg.position.set((x0 + x1) / 2, (5.6 - i * 0.55) * SCALE + hips.position.y * SCALE * (1 - i / 5), (z0 + z1) / 2);
        seg.rotation.y = Math.atan2(x0 - x1, z0 - z1);
      });
      gems.forEach(({ gem, halo }, i) => {
        const w = state.weapons[i], full = w.power >= 1;
        gem.visible = !party && state.present[i + 1];
        gem.scale.setScalar(full ? 1.5 + Math.sin(t * 9) * 0.35 : 0.3 + w.power * 0.85);
        gem.rotation.y = t * (full ? 6 : 1.5);
        halo.visible = full;
      });
      arms.forEach((a, i) => { a.rotation.x = -Math.sin(step + i * Math.PI) * 0.4 * moving - (party ? 1.6 + Math.sin(t * 8 + i * 3) * 0.4 : 0); });
      const firing = state.weapons[1].beam > 0;
      jaw.rotation.x = party ? 0.2 + Math.sin(t * 8) * 0.15 : firing ? 0.3 : stomp * 0.4;
      // the head looks where the laser points
      const w = state.weapons[1], to = Math.atan2(w.tx - m.x, w.tz - m.z) - body.rotation.y;
      const look = party ? 0 : THREE.MathUtils.clamp(Math.atan2(Math.sin(to), Math.cos(to)), -0.35, 0.35);
      head.rotation.y += (look + Math.sin(t * 0.9) * 0.07 - head.rotation.y) * Math.min(1, dt * 6);
      eyes.scale.y = Math.sin(t * 1.3) > 0.985 ? 0.2 : 1;
      key.rotation.z = m.walk * 0.6 + t * 0.7;
      actors.forEach((a, seat) => {
        const busy = seat === 0 ? m.stomp > 0 || m.swipe > 0 || m.charge > 0 : state.weapons[seat - 1].beam > 0 || state.weapons[seat - 1].cooldown > 0.35;
        a.pose = party ? 'cheer' : busy ? 'cheer' : 'idle';
        a.object.visible = state.present[seat] || seat === 0;
        // they look out at us whichever way the mecha walks
        a.object.rotation.y = -body.rotation.y - (seat ? 0 : head.rotation.y);
        a.update(dt);
      });
    },
    /** World position of a mouth or shoulder, for beams and missiles. */
    point(out: THREE.Vector3, what: 'eye' | 'dish' | 'rack'): THREE.Vector3 {
      object.updateMatrixWorld(true);
      if (what === 'eye') return head.localToWorld(out.set(0, 1.1, 4));
      return hips.localToWorld(out.set(what === 'dish' ? 7.3 : -7.3, 9.9, 1.4));
    },
  };
}
