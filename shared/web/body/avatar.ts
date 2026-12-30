/**
 * A toy person drawn from a Look and moved by a Pose: everybody who stands in front of the camera gets their own.
 * Rounded limbs that meet in balls, so any pose stays in one piece. Units: torsos (see puppet.ts), facing +z.
 * Head, hair and hat are one mesh, and so are the trunk, each hand and each shoe: about 30 draw calls per person.
 */
import * as THREE from 'three';
import { bake } from './bake.ts';
import type { JointName } from './contract.ts';
import type { Look } from './look.ts';
import type { Point } from './puppet.ts';

type Joints = Record<JointName, Point>;
export interface Avatar {
  object: THREE.Group;
  setLook(look: Look): void;
  /** `joy` 0..1 opens the smile. `x`: where the lane's middle is. */
  update(joints: Joints, x: number, joy: number, dt: number): void;
  /** Where the hand is in space, for things to hold. */
  hand(side: 'left' | 'right'): THREE.Object3D;
}

const Y = new THREE.Vector3(0, 1, 0), along = new THREE.Vector3(), a = new THREE.Vector3(), b = new THREE.Vector3();
const { smoothstep, lerp } = THREE.MathUtils;

/** Matte toy plastic with a little light round the edge, so that it stands out from any background. */
function soft(color: THREE.ColorRepresentation, more: THREE.MeshStandardMaterialParameters = {}): THREE.MeshStandardMaterial {
  const m = new THREE.MeshStandardMaterial({ color, roughness: 0.7, ...more });
  m.onBeforeCompile = (s) => {
    s.fragmentShader = s.fragmentShader.replace('#include <emissivemap_fragment>',
      `#include <emissivemap_fragment>
      totalEmissiveRadiance += (diffuseColor.rgb * .7 + .12) * pow(1. - max(dot(normal, normalize(vViewPosition)), 0.), 3.) * .5;`);
  };
  return m;
}
const paint = (color: THREE.ColorRepresentation) => new THREE.MeshBasicMaterial({ color }); // only its colour is used: baked
const mix = (from: string, to: string, by: number) => new THREE.Color(from).lerp(new THREE.Color(to), by);
const ball = (detail = 14) => new THREE.SphereGeometry(1, detail + 6, detail);
const lathe = (points: [number, number][], segments = 30) => new THREE.LatheGeometry(new THREE.SplineCurve(points.map(([r, y]) => new THREE.Vector2(r, y))).getPoints(points.length * 4), segments);

/** The head: a ball with full cheeks and a small chin, one surface, so that no seam shows on the face. */
function skull(x: number, y: number, z: number): [number, number, number] {
  const jaw = 0.12 * Math.exp(-(((y + 0.62) / 0.3) ** 2));
  return [x * (0.98 + jaw), y * (y < 0 ? 0.93 : 1), z * (0.95 + jaw * 0.5)];
}
/**
 * A skin over the head, for hair and beards. It covers what lies between two heights that depend on the direction:
 * `u` is 0 at the face, 1 at the back of the head. Its edge is thick and round, never a cut.
 */
function shell(thick: number, top: (u: number) => number, low: (u: number) => number, puff: (u: number, v: number) => number = () => 0, back = 1, hang = false): THREE.BufferGeometry {
  const around = 64, down = 22, spots: number[] = [], index: number[] = [];
  for (let i = 0; i <= down; i++) for (let j = 0; j <= around; j++) {
    const turn = (j / around - 0.5) * 2 * Math.PI * back, u = Math.abs(turn) / Math.PI, v = i / down;
    const y = lerp(top(u), low(u), v), flat = Math.sqrt(Math.max(0, 1 - Math.min(1, Math.abs(y)) ** 2));
    // Under the ears hair hangs straight down instead of following the chin.
    const r = hang && y < -0.1 ? Math.max(flat, 0.94) : flat;
    const [x, h, z] = skull(Math.sin(turn) * r, Math.max(-1, y), Math.cos(turn) * r);
    const edge = Math.min(1, Math.min(v * (top(u) > 0.99 ? 99 : 1), 1 - v) * 7), out = 1 - 0.03 + (thick + 0.03) * Math.sqrt(edge * (2 - edge)) + puff(u, v);
    spots.push(x * out, (y < -1 ? y : h) * (y > 0 ? out : 1), z * out);
    if (i < down && j < around) { const n = i * (around + 1) + j; index.push(n, n + around + 1, n + 1, n + 1, n + around + 1, n + around + 2); }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(spots, 3));
  g.setIndex(index);
  g.computeVertexNormals();
  return g;
}

export function createAvatar(look: Look, seat: string): Avatar {
  const object = new THREE.Group();
  /** Things stretched from one joint to another; `from`..`to` is the part of the way they cover. */
  let tubes: { mesh: THREE.Mesh; a: JointName; b: JointName; from: number; to: number }[] = [];
  let knobs: { mesh: THREE.Object3D; at: JointName }[] = [];
  const hands = { left: new THREE.Group(), right: new THREE.Group() };
  let feet: { mesh: THREE.Object3D; at: JointName }[] = [];
  let torso = new THREE.Group(), head = new THREE.Group(), neck = new THREE.Mesh(), skirt: THREE.Mesh | null = null;
  let eyes: THREE.Object3D[] = [], calm = new THREE.Object3D(), laugh = new THREE.Object3D();
  let R = 0.5, blinkIn = 2, smile = 0, looked = 0;
  const at = {} as Record<JointName, THREE.Vector3>;

  function mesh(g: THREE.BufferGeometry, m: THREE.Material, parent: THREE.Object3D, x = 0, y = 0, z = 0, sx = 1, sy = sx, sz = sx): THREE.Mesh {
    const o = new THREE.Mesh(g, m);
    o.position.set(x, y, z);
    o.scale.set(sx, sy, sz);
    o.castShadow = o.receiveShadow = true;
    parent.add(o);
    return o;
  }

  function clear() {
    object.traverse((o) => { if (o instanceof THREE.Mesh) { o.geometry.dispose(); (o.material as THREE.Material).dispose(); } });
    object.clear();
    for (const h of Object.values(hands)) h.clear();
    tubes = []; knobs = []; feet = []; eyes = []; skirt = null;
    torso = new THREE.Group(); head = new THREE.Group();
  }

  function setLook(l: Look) {
    clear();
    const skin = soft(l.skin), top = soft(l.top), bottom = soft(l.bottom), white = soft('#fbfbf7'), band = soft(seat), painted = () => soft('#ffffff', { vertexColors: true });
    const wide = l.build, arm = 0.135 * (0.6 + wide * 0.4), leg = 0.18 * (0.55 + wide * 0.45);
    const tube = (m: THREE.Material, from: JointName, to: JointName, r0: number, r1: number, part: [number, number] = [0, 1]) =>
      tubes.push({ mesh: mesh(new THREE.CylinderGeometry(r1, r0, 1, 20, 1), m, object), a: from, b: to, from: part[0], to: part[1] });
    const knob = (m: THREE.Material, joint: JointName, r: number) => knobs.push({ mesh: mesh(ball(), m, object, 0, 0, 0, r), at: joint });

    for (const s of ['left', 'right'] as const) {
      const long = l.sleeves === 'long', cloth = long ? top : skin, out = s === 'left' ? -1 : 1;
      knob(top, `${s}Shoulder`, arm * 1.12);
      tube(cloth, `${s}Shoulder`, `${s}Elbow`, arm, arm * 0.9);
      knob(cloth, `${s}Elbow`, arm * 0.9);
      tube(cloth, `${s}Elbow`, `${s}Hand`, arm * 0.9, arm * 0.72);
      if (!long) tube(top, `${s}Shoulder`, `${s}Elbow`, arm * 1.12, arm * 1.34, [0, 0.66]);
      tube(band, `${s}Elbow`, `${s}Hand`, arm * 0.95, arm * 0.95, [0.74, 0.88]); // whose is it: the lane's colour
      const hand = new THREE.Group(), flesh = paint(l.skin);
      mesh(ball(10), flesh, hand, 0, 0.05, 0, 0.145, 0.15, 0.1);
      for (let f = 0; f < 3; f++) mesh(ball(7), flesh, hand, (f - 1) * 0.08, 0.18 - Math.abs(f - 1) * 0.02, 0.01, 0.05, 0.095, 0.055);
      mesh(ball(7), flesh, hand, -out * 0.14, 0.06, 0.03, 0.052, 0.09, 0.052).rotation.z = out * 0.7;
      hands[s].add(bake(hand, painted()));
      object.add(hands[s]);

      const covered = l.trousers === 'long' && !l.skirt, cloth2 = covered ? bottom : skin;
      knob(bottom, `${s}Hip`, leg * 0.82); // under the shirt's hem or the skirt
      tube(cloth2, `${s}Hip`, `${s}Knee`, leg, leg * 0.86);
      knob(cloth2, `${s}Knee`, leg * 0.86);
      tube(cloth2, `${s}Knee`, `${s}Foot`, leg * 0.86, covered ? leg * 0.84 : leg * 0.62);
      if (covered) tube(soft(mix(l.bottom, '#ffffff', 0.18)), `${s}Knee`, `${s}Foot`, leg * 0.92, leg * 0.94, [0.8, 0.95]); // turned-up ends
      else {
        if (!l.skirt) tube(bottom, `${s}Hip`, `${s}Knee`, leg * 1.04, leg * 1.24, [0, 0.86]);
        tube(white, `${s}Knee`, `${s}Foot`, leg * 0.78, leg * 0.74, [0.62, 1]);
      }
      const foot = new THREE.Group(), shoe = paint(l.shoes), sole = paint(mix(l.shoes, '#ffffff', 0.75)), lace = paint(mix(l.shoes, '#000000', 0.25));
      mesh(ball(), shoe, foot, 0, -0.02, 0.11, 0.165, 0.125, 0.25);
      mesh(ball(), shoe, foot, 0, 0.04, -0.01, 0.15, 0.13, 0.145);
      mesh(new THREE.CylinderGeometry(1, 1, 1, 26), sole, foot, 0, -0.115, 0.1, 0.175, 0.055, 0.265);
      for (const z of [0.14, 0.21]) mesh(new THREE.CapsuleGeometry(0.014, 0.12, 3, 6), lace, foot, 0, 0.1 - (z - 0.14) * 0.35, z).rotation.z = Math.PI / 2;
      const boot = bake(foot, painted());
      object.add(boot);
      feet.push({ mesh: boot, at: `${s}Foot` });
    }

    // The trunk, from the hips (0) to the shoulders (1). The hem is wider than the hips, so nothing pokes out of it.
    const trunk = new THREE.Group(), cloth = paint(l.top), trim = paint(mix(l.top, '#000000', 0.14)), hips = (0.225 + leg) / Math.min(1, wide);
    const shirt = lathe([[0.02, -0.2], [hips * 0.9, -0.2], [hips, -0.17], [hips * 0.97, 0], [0.345, 0.3], [0.36, 0.6], [0.385, 0.85], [0.33, 0.99], [0.2, 1.07], [0.11, 1.12]]);
    mesh(shirt, cloth, trunk, 0, 0, 0, wide, 1, 0.74 * wide);
    mesh(new THREE.TorusGeometry(hips * 0.985, 0.022, 8, 40), trim, trunk, 0, -0.165, 0, wide, 0.74 * wide, 1).rotation.x = Math.PI / 2;
    mesh(new THREE.TorusGeometry(0.15, 0.036, 10, 26), trim, trunk, 0, 1.09, 0.01).rotation.x = Math.PI / 2 - 0.12;
    mesh(ball(), paint(l.bottom), trunk, 0, -0.17, 0, (0.19 + leg * 0.9) * wide, 0.17, 0.24 * wide);
    // The lane's star on the chest: which one am I?
    const star = new THREE.Shape();
    for (let i = 0; i < 10; i++) { const r = i % 2 ? 0.055 : 0.105, t = (i / 5) * Math.PI + Math.PI / 2; star[i ? 'lineTo' : 'moveTo'](Math.cos(t) * r, Math.sin(t) * r); }
    mesh(new THREE.CylinderGeometry(0.155, 0.155, 0.06, 30), paint('#fffdf5'), trunk, 0, 0.6, 0.262 * wide).rotation.x = Math.PI / 2;
    mesh(new THREE.ExtrudeGeometry(star, { depth: 0.02, bevelSize: 0.008, bevelThickness: 0.008, bevelSegments: 1 }), paint(seat), trunk, 0, 0.6, 0.262 * wide + 0.026);
    torso.add(bake(trunk, painted()));
    if (l.skirt) {
      const g = lathe([[hips * 0.93, 0.02], [hips * 1.04, -0.12], [0.5, -0.42], [0.6, -0.7], [0.585, -0.73]], 72), p = g.attributes.position;
      for (let i = 0; i < p.count; i++) { // pleats, deeper towards the hem
        const fold = 1 + 0.05 * Math.cos(Math.atan2(p.getZ(i), p.getX(i)) * 12) * smoothstep(-p.getY(i), 0.1, 0.7);
        p.setXYZ(i, p.getX(i) * fold, p.getY(i), p.getZ(i) * fold);
      }
      g.computeVertexNormals();
      skirt = mesh(g, soft(l.bottom, { side: THREE.DoubleSide }), object, 0, 0, 0, wide, 1, 0.82 * wide);
    }
    neck = mesh(new THREE.CylinderGeometry(0.115, 0.13, 1, 18), skin, object);

    R = l.child ? 0.6 : 0.52;
    drawHead(l);
    object.add(torso, head);
    looked = 1;
  }

  /** Everything here is in head radii, then the whole head is scaled. */
  function drawHead(l: Look) {
    const all = new THREE.Group(), skin = paint(l.skin), hair = paint(l.hair), dark = paint('#2a2024'), covered = l.hat !== 'none';
    const face = new THREE.SphereGeometry(1, 48, 36), p = face.attributes.position;
    for (let i = 0; i < p.count; i++) p.setXYZ(i, ...skull(p.getX(i), p.getY(i), p.getZ(i)));
    face.computeVertexNormals();
    mesh(face, skin, all);
    const blush = paint(mix(l.skin, '#e8413c', 0.2)), nose = paint(mix(l.skin, '#d8452f', 0.13));
    mesh(ball(10), nose, all, 0, -0.17, 0.95, 0.105, 0.085, 0.085);
    for (const s of [-1, 1]) {
      mesh(ball(10), skin, all, s * 0.97, -0.1, -0.02, 0.14, 0.2, 0.12);
      mesh(ball(8), blush, all, s * 0.99, -0.1, 0.05, 0.07, 0.11, 0.06);
      if (l.beard !== 'beard') mesh(ball(10), blush, all, s * 0.56, -0.29, 0.722, 0.15, 0.1, 0.03).rotation.y = s * 0.62;
      mesh(new THREE.CapsuleGeometry(0.036, 0.19, 4, 8), paint(mix(l.hair, '#1c1210', 0.25)), all, s * 0.36, 0.33, 0.87).rotation.set(-0.35, 0, Math.PI / 2 - s * 0.18);
      const eye = new THREE.Group();
      mesh(ball(12), dark, eye, 0, 0, 0, 0.125, 0.175, 0.05);
      mesh(ball(8), paint('#ffffff'), eye, 0.04, 0.07, 0.04, 0.043);
      mesh(ball(6), paint('#ffffff'), eye, -0.035, -0.06, 0.045, 0.02);
      const lid = bake(eye, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.3 }));
      lid.position.set(s * 0.35, 0.02, 0.9);
      lid.rotation.y = s * 0.3;
      lid.castShadow = lid.receiveShadow = false;
      head.add(lid);
      eyes.push(lid);
    }

    // Heights of the hair's edge: over the forehead, round the ear, down to the nape.
    const line = (front: number, ear: number, nape: number) => (u: number) => (u < 0.46 ? lerp(front, ear, smoothstep(u, 0.2, 0.46)) : lerp(ear, nape, smoothstep(u, 0.55, 0.8)));
    const crown = () => 1;
    if (l.hairStyle === 'short') {
      mesh(shell(0.09, crown, line(covered ? 0.66 : 0.6, 0.02, -0.6), (u, v) => (covered ? 0 : 0.035 * Math.sin(u * 40 + v * 6) * smoothstep(v, 0.2, 0.7))), hair, all);
      if (!covered) for (let i = 0; i < 5; i++) { // a fringe swept to one side
        const u = i / 4, lock = mesh(ball(9), hair, all, -0.5 + u * 0.98, 0.71 - Math.abs(u - 0.35) * 0.26, 0.69 - (u - 0.5) ** 2 * 0.9, 0.27, 0.13, 0.15);
        lock.rotation.set(-0.4, 0, 0.42 - u * 0.8);
      }
    } else if (l.hairStyle === 'long') {
      mesh(shell(0.1, crown, (u) => lerp(covered ? 0.66 : 0.6, -1.32, smoothstep(u, 0.2, 0.34)), (u, v) => 0.01 + 0.1 * smoothstep(v, 0.45, 0.85) + 0.012 * Math.sin(u * 60), 1, true), hair, all);
      if (!covered) for (const s of [-1, 1]) mesh(ball(12), hair, all, s * 0.38, 0.72, 0.6, 0.46, 0.15, 0.2).rotation.set(-0.45, s * 0.35, -s * 0.42);
    } else if (l.hairStyle === 'curly') {
      mesh(shell(0.1, crown, line(0.62, -0.05, -0.55)), hair, all);
      for (let i = 0; i < 90; i++) {
        const y = 1 - (i / 89) * 1.5, r = Math.sqrt(Math.max(0, 1 - y * y)), turn = i * 2.39996, z = Math.sin(turn) * r;
        if ((z > 0.1 && y < 0.58) || (covered && y > 0.12)) continue; // leave the face, and room for the hat
        mesh(ball(7), hair, all, Math.cos(turn) * r * 1.1, y * 1.1, z * 1.08 - 0.03, 0.2 + (i % 3) * 0.035);
      }
    }
    const cloth = paint(l.hatColor), trim = paint(mix(l.hatColor, '#ffffff', 0.25));
    if (l.hat === 'cap') {
      const cap = new THREE.Group();
      mesh(new THREE.SphereGeometry(1.13, 34, 14, 0, Math.PI * 2, 0, 1.5), cloth, cap, 0, 0, 0, 1, 0.98, 1);
      mesh(ball(8), trim, cap, 0, 1.12, 0, 0.1, 0.05, 0.1);
      for (let i = 0; i < 3; i++) mesh(new THREE.TorusGeometry(1.135, 0.012, 5, 40, Math.PI), trim, cap, 0, 0, 0, 1, 0.98, 1).rotation.y = (i / 3) * Math.PI;
      const peak = mesh(ball(16), trim, cap, 0, 0.1, 0.98, 0.8, 0.07, 0.72);
      peak.rotation.x = 0.32; // tipped down, or nobody sees it from the front
      cap.rotation.x = -0.1;
      cap.position.y = 0.26;
      all.add(cap);
    } else if (l.hat === 'beanie') {
      const wool = new THREE.SphereGeometry(1.13, 96, 18, 0, Math.PI * 2, 0, 1.5), q = wool.attributes.position;
      for (let i = 0; i < q.count; i++) { // knitted ribs
        const rib = 1 + 0.022 * Math.cos(Math.atan2(q.getZ(i), q.getX(i)) * 24) * smoothstep(1.13 - q.getY(i), 0.02, 0.4);
        q.setXYZ(i, q.getX(i) * rib, q.getY(i) * 1.02, q.getZ(i) * rib);
      }
      wool.computeVertexNormals();
      const beanie = new THREE.Group(), fold = new THREE.TorusGeometry(1.07, 0.12, 12, 96), f = fold.attributes.position;
      for (let i = 0; i < f.count; i++) { const rib = 1 + 0.014 * Math.cos(Math.atan2(f.getY(i), f.getX(i)) * 24); f.setXYZ(i, f.getX(i) * rib, f.getY(i) * rib, f.getZ(i)); }
      fold.computeVertexNormals();
      mesh(wool, cloth, beanie);
      mesh(fold, trim, beanie, 0, 0.14, 0, 1, 1, 1.5).rotation.x = Math.PI / 2;
      for (let i = 0; i < 26; i++) { // a pompom of wool
        const y = 1 - (i / 25) * 2, r = Math.sqrt(1 - y * y), t = i * 2.39996;
        mesh(ball(6), trim, beanie, Math.cos(t) * r * 0.17, 1.27 + y * 0.17, Math.sin(t) * r * 0.17, 0.1);
      }
      beanie.rotation.x = -0.12;
      beanie.position.y = 0.3;
      all.add(beanie);
    }
    if (l.glasses) {
      const frame = paint('#2a2a35');
      for (const s of [-1, 1]) {
        mesh(new THREE.TorusGeometry(0.265, 0.036, 8, 32), frame, all, s * 0.36, 0.01, 0.99).rotation.y = s * 0.2;
        mesh(new THREE.CapsuleGeometry(0.026, 0.72, 3, 6), frame, all, s * 0.83, 0.03, 0.55).rotation.set(Math.PI / 2, 0, s * 0.42);
      }
      mesh(new THREE.CapsuleGeometry(0.03, 0.12, 3, 6), frame, all, 0, 0.05, 1.03).rotation.z = Math.PI / 2;
    }
    const beard = l.beard === 'beard';
    // From the ears down along the jaw, and under the nose only a moustache: the cheeks stay free.
    if (beard) mesh(shell(0.1, (u) => lerp(-0.4, 0.12, smoothstep(u, 0.13, 0.42)), () => -0.985, (u, v) => 0.09 * Math.sin(v * Math.PI) * (1 - u), 0.52), hair, all);
    if (l.beard !== 'none') for (const s of [-1, 1]) mesh(ball(9), hair, all, s * 0.16, -0.3, 0.965, 0.2, 0.075, 0.08).rotation.z = -s * 0.28;

    const whole = bake(all, soft('#ffffff', { vertexColors: true, side: THREE.DoubleSide }));
    whole.receiveShadow = false; // a hat's shadow over the eyes, or the nose's over the mouth, only looks like dirt
    head.add(whole);

    const lips = mix(l.skin, '#7a1420', 0.75), z = beard ? 1.03 : 0.945;
    const curve = new THREE.QuadraticBezierCurve3(new THREE.Vector3(-0.2, 0.05, -0.03), new THREE.Vector3(0, -0.13, 0.05), new THREE.Vector3(0.2, 0.05, -0.03));
    calm = mesh(new THREE.TubeGeometry(curve, 14, 0.026, 6), new THREE.MeshBasicMaterial({ color: beard ? '#f3b3a6' : lips }), head, 0, -0.45, z - 0.025);
    const open = new THREE.Shape(), mouth = new THREE.Group();
    open.moveTo(-0.27, 0);
    open.quadraticCurveTo(0, -0.07, 0.27, 0);
    open.bezierCurveTo(0.25, -0.24, 0.12, -0.34, 0, -0.34);
    open.bezierCurveTo(-0.12, -0.34, -0.25, -0.24, -0.27, 0);
    const teeth = new THREE.Shape([new THREE.Vector2(-0.22, -0.018), new THREE.Vector2(0, -0.04), new THREE.Vector2(0.22, -0.018), new THREE.Vector2(0.2, -0.085), new THREE.Vector2(0, -0.105), new THREE.Vector2(-0.2, -0.085)]);
    mesh(new THREE.ShapeGeometry(open, 12), paint('#6d1a28'), mouth);
    mesh(new THREE.ShapeGeometry(teeth), paint('#ffffff'), mouth, 0, 0, 0.004);
    mesh(new THREE.CircleGeometry(0.12, 18), paint('#ef6f78'), mouth, 0, -0.25, 0.004, 1.1, 0.6, 1);
    laugh = bake(mouth, new THREE.MeshBasicMaterial({ vertexColors: true }));
    laugh.position.set(0, -0.38, z + 0.005);
    laugh.rotation.x = 0.32;
    laugh.castShadow = calm.castShadow = false;
    head.add(laugh);
  }

  function stretch(o: THREE.Object3D, from: THREE.Vector3, to: THREE.Vector3) {
    along.subVectors(to, from);
    const long = Math.max(0.01, along.length());
    o.position.addVectors(from, to).multiplyScalar(0.5);
    o.quaternion.setFromUnitVectors(Y, along.divideScalar(long));
    o.scale.y = long;
  }

  setLook(look);
  return {
    object, setLook, hand: (side) => hands[side],
    update(joints, x, joy, dt) {
      const mid = (p: Point, q: Point) => ({ x: (p.x + q.x) / 2, y: (p.y + q.y) / 2 });
      const chest = mid(joints.leftShoulder, joints.rightShoulder), hips = mid(joints.leftHip, joints.rightHip);
      for (const n of Object.keys(joints) as JointName[]) {
        const p = joints[n];
        // The picture is flat: an arm in front of the body has to go round it.
        const inFront = /Hand|Elbow/.test(n) && p.y < chest.y + 0.9 && p.y > hips.y - 0.3 ? Math.exp(-(((p.x - chest.x) / 0.45) ** 2)) * (n.endsWith('Hand') ? (p.y > chest.y + 0.1 ? 0.8 : 0.52) : 0.3) : 0;
        (at[n] ??= new THREE.Vector3()).set(x + p.x, n.endsWith('Foot') ? Math.max(0.15, p.y) : p.y, n.endsWith('Hand') ? 0.08 + inFront : inFront);
      }
      for (const t of tubes) stretch(t.mesh, a.lerpVectors(at[t.a], at[t.b], t.from), b.lerpVectors(at[t.a], at[t.b], t.to));
      for (const o of knobs) o.mesh.position.copy(at[o.at]);
      for (const f of feet) { f.mesh.position.copy(at[f.at]); f.mesh.rotation.set(Math.min(0.5, Math.max(0, at[f.at].y - 0.15) * 1.5), f.at === 'leftFoot' ? -0.3 : 0.3, 0); }
      for (const s of ['left', 'right'] as const) {
        hands[s].position.copy(at[`${s}Hand`]);
        along.subVectors(at[`${s}Hand`], at[`${s}Elbow`]).normalize();
        hands[s].quaternion.setFromUnitVectors(Y, along);
      }
      a.set(x + hips.x, hips.y, 0);
      b.set(x + chest.x, chest.y, 0);
      stretch(torso, a, b);
      torso.position.copy(a);
      if (skirt) { skirt.position.set(x + hips.x, hips.y - 0.02, 0); skirt.rotation.z = -(chest.x - hips.x) * 0.3; }

      const side = Math.max(-0.5, Math.min(0.5, joints.nose.x - chest.x));
      head.position.set(x + chest.x + side * 0.9, Math.max(joints.nose.y - 0.3, chest.y + 0.17) + R * 0.98, 0.04);
      head.rotation.set(0.04, side * 1.1, -side * 0.55 - (chest.x - hips.x) * 0.2);
      a.set(x + chest.x, chest.y - 0.02, 0);
      b.copy(head.position).y -= R * 0.7;
      stretch(neck, a, b);

      if ((blinkIn -= dt) < 0) blinkIn = 1.5 + Math.random() * 3.5;
      for (const e of eyes) e.scale.y = blinkIn < 0.12 ? 0.12 : 1;
      smile += (joy - smile) * Math.min(1, dt * 12);
      laugh.visible = smile > 0.12;
      calm.visible = !laugh.visible;
      laugh.scale.set(0.8 + smile * 0.25, 0.3 + smile * 0.8, 1);
      looked = Math.max(0, looked - dt * 2.5); // a new look arrives with a little bounce
      head.scale.setScalar(R * (1 + Math.sin(looked * Math.PI) * 0.18));
    },
  };
}
