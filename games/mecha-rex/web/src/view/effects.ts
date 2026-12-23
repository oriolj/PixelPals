/** Dust, flashes, shockwaves, missiles, laser beams, splashes and fireworks. All pooled. */
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { kit, SEAT_COLORS } from '@shared/blocks/index.ts';
import { createRng } from '@shared/rng.ts';
import { WATER_Y, type GameEvent, type GameState } from '../contract.ts';

const m4 = new THREE.Matrix4(), at = new THREE.Vector3(), to = new THREE.Vector3(), q = new THREE.Quaternion(), s = new THREE.Vector3(), tint = new THREE.Color(), Y = new THREE.Vector3(0, 1, 0);
interface Puff { x: number; y: number; z: number; vx: number; vy: number; vz: number; size: number; grow: number; age: number; life: number; color: THREE.Color }

function cloud(max: number, geometry: THREE.BufferGeometry, material: THREE.Material) {
  const mesh = new THREE.InstancedMesh(geometry, material, max);
  mesh.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(max * 3), 3);
  mesh.frustumCulled = false;
  mesh.count = 0;
  const bits: Puff[] = [];
  let oldest = 0;
  return {
    mesh,
    add(p: Puff): void { if (bits.length < max) bits.push(p); else bits[oldest++ % max] = p; },
    update(dt: number, gravity: number, fade: boolean): void {
      let n = 0;
      for (let i = bits.length - 1; i >= 0; i--) {
        const p = bits[i];
        p.age += dt;
        if (p.age >= p.life) { bits[i] = bits[bits.length - 1]; bits.pop(); continue; }
        p.vy -= gravity * dt;
        p.x += p.vx * dt; p.y += p.vy * dt; p.z += p.vz * dt;
        const k = p.age / p.life;
        const size = (p.size + p.grow * Math.sqrt(k)) * Math.min(1, (1 - k) * 2);
        mesh.setMatrixAt(n, m4.compose(at.set(p.x, p.y, p.z), q.setFromAxisAngle(Y, p.age + i), s.setScalar(size)));
        mesh.setColorAt(n, fade ? tint.copy(p.color).multiplyScalar(1 - k * k) : p.color);
        n++;
      }
      mesh.count = n;
      mesh.visible = n > 0;
      mesh.instanceMatrix.needsUpdate = true;
      mesh.instanceColor!.needsUpdate = true;
    },
    clear(): void { bits.length = 0; },
  };
}

export function createEffects() {
  const object = new THREE.Group();
  const rng = createRng(9);
  const glow = (extra: THREE.MeshBasicMaterialParameters = {}) => new THREE.MeshBasicMaterial({ blending: THREE.AdditiveBlending, transparent: true, depthWrite: false, toneMapped: false, fog: false, ...extra });
  const dust = cloud(260, new THREE.IcosahedronGeometry(0.5, 1), new THREE.MeshLambertMaterial({ transparent: true, opacity: 0.55, depthWrite: false, emissive: '#2a2030' }));
  const fire = cloud(220, new THREE.IcosahedronGeometry(0.5, 1), glow());
  const sparks = cloud(700, new THREE.BoxGeometry(1, 1, 1), glow());
  const crumbs = kit.createCrumbs(400);
  object.add(dust.mesh, fire.mesh, sparks.mesh, crumbs.object);

  const rings = Array.from({ length: 6 }, () => {
    const mesh = new THREE.Mesh(new THREE.RingGeometry(0.82, 1, 40).rotateX(-Math.PI / 2), glow({ color: '#ffe6b0', side: THREE.DoubleSide }));
    mesh.visible = false;
    object.add(mesh);
    return { mesh, age: 9, size: 1 };
  });
  let ring = 0;
  const tube = new THREE.CylinderGeometry(1, 1, 1, 8, 1, true).translate(0, 0.5, 0);
  const beams = [['#ffffff', 0.22], [SEAT_COLORS[2], 0.62]].flatMap(([color, r]) => [0, 1].map(() => {
    const mesh = new THREE.Mesh(tube, glow({ color: color as string }));
    mesh.visible = false;
    mesh.userData.r = r;
    object.add(mesh);
    return mesh;
  }));
  const tip = new THREE.Mesh(new THREE.IcosahedronGeometry(1, 1), glow({ color: '#ffd9a0' }));
  object.add(tip);
  const part = (w: number, d: number, z: number, color: string) => {
    const g = new THREE.BoxGeometry(w, w, d).translate(0, 0, z), c = new THREE.Color(color);
    g.setAttribute('color', new THREE.Float32BufferAttribute(Array.from({ length: 24 }, () => [c.r, c.g, c.b]).flat(), 3));
    return g;
  };
  const rocketShape = mergeGeometries([part(0.8, 1.9, 0, '#f4f0ff'), part(0.6, 0.6, 1.2, SEAT_COLORS[1]), part(0.55, 1.1, -1.4, '#ffb340')]);
  const rocketPaint = new THREE.MeshBasicMaterial({ vertexColors: true, toneMapped: false });
  const rockets = Array.from({ length: 6 }, () => {
    const mesh = new THREE.Mesh(rocketShape, rocketPaint);
    mesh.visible = false;
    object.add(mesh);
    return mesh;
  });
  let t = 0, trail = 0;

  const puff = (kind: typeof dust, x: number, y: number, z: number, spread: number, speed: number, size: number, grow: number, life: number, color: string, up = 1) => {
    const a = rng() * Math.PI * 2, r = Math.sqrt(rng()) * spread;
    kind.add({ x: x + Math.cos(a) * r, y: y + rng() * spread * 0.4, z: z + Math.sin(a) * r, vx: Math.cos(a) * speed, vy: up * rng() * speed * 0.6, vz: Math.sin(a) * speed, size: size * (0.7 + rng() * 0.6), grow: grow * (0.6 + rng() * 0.8), age: 0, life: life * (0.7 + rng() * 0.6), color: new THREE.Color(color) });
  };
  const flash = (x: number, y: number, z: number, size: number) => {
    for (let i = 0; i < 4 + size * 4; i++) puff(fire, x, y, z, size, 3 + size * 2, size * 1.2, size * 1.6, 0.35, ['#ffd84a', '#ff8a34', '#ff4d5e', '#fff3c2'][i % 4]);
  };
  const shockwave = (x: number, z: number, size: number) => {
    const r = rings[ring++ % rings.length];
    r.age = 0; r.size = size;
    r.mesh.position.set(x, 0.25, z);
  };
  const splash = (x: number, z: number, size = 1) => {
    for (let i = 0; i < 6 + size * 5; i++) {
      const a = rng() * Math.PI * 2, v = rng() * 3 * size;
      sparks.add({ x: x + Math.cos(a), y: WATER_Y + 0.3, z: z + Math.sin(a), vx: Math.cos(a) * v, vy: 5 + rng() * 7 * Math.min(2, size), vz: Math.sin(a) * v, size: 0.35, grow: 0, age: 0, life: 0.9, color: new THREE.Color(rng() < 0.5 ? '#bfe9ff' : '#5ab4e8') });
    }
  };
  function firework(x: number, y: number, z: number, color: string): void {
    for (let i = 0; i < 90; i++) {
      const u = rng() * 2 - 1, a = rng() * Math.PI * 2, r = Math.sqrt(1 - u * u), v = 9 + rng() * 3;
      sparks.add({ x, y, z, vx: Math.cos(a) * r * v, vy: u * v + 2, vz: Math.sin(a) * r * v, size: 0.42, grow: 0, age: 0, life: 1.2 + rng() * 0.6, color: new THREE.Color(i % 5 ? color : '#ffffff') });
    }
    crumbs.confetti(x, y, z, 14);
    flash(x, y, z, 1);
  }

  return {
    object, splash,
    handle(e: GameEvent): void {
      if (e.type === 'boom') {
        flash(e.x, e.y + 0.5, e.z, Math.min(2.6, e.size));
        for (let i = 0; i < 4 + e.size * 4; i++) puff(dust, e.x, e.y, e.z, 1 + e.size, 2 + e.size, 1.2, 2.5 * e.size, 1.3, '#e6d3c4');
        if (e.size >= 2) shockwave(e.x, e.z, 14);
        if (e.size >= 5) { // the megabomb: a ball of fire and a mushroom of dust
          shockwave(e.x, e.z, 30);
          for (let i = 0; i < 40; i++) puff(fire, e.x, 2 + i * 0.4, e.z, 4 + (i > 28 ? 5 : 0), 3, 3, 5, 1.1, ['#ffd84a', '#ff8a34', '#ff4d5e', '#fff3c2'][i % 4]);
          for (let i = 0; i < 26; i++) puff(dust, e.x, 6 + (i % 13), e.z, 5, 3, 2.5, 6, 2.4, '#e6d3c4', 1.5);
        }
        for (let i = 0; i < 8; i++) puff(sparks, e.x, e.y, e.z, 0.5, 9, 0.28, 0, 0.55, '#ffcf6a', 2);
      } else if (e.type === 'crumble') {
        const n = Math.min(5, 1 + e.size / 20);
        for (let i = 0; i < n; i++) puff(dust, e.x, e.y, e.z, 2, 1.5, 0.8, 1.8, 0.9, '#d8c6bd');
        crumbs.burst({ x: e.x, y: e.y, z: e.z, color: '#f0d8c0', count: Math.min(10, e.size / 4), speed: 6 });
      } else if (e.type === 'collapse') {
        const r = Math.min(9, 2 + Math.sqrt(e.size) / 3);
        for (let i = 0; i < 16; i++) puff(dust, e.x, 0.8, e.z, r, 3.5, 1.5, 3.6, 2.1, i % 2 ? '#e2cfc4' : '#c3b1b8', 0.6);
      } else if (e.type === 'splash') splash(e.x, e.z, Math.min(3, 1 + e.size / 100));
      else if (e.type === 'stomp') {
        shockwave(e.x, e.z, 13);
        for (let i = 0; i < 18; i++) puff(dust, e.x, 0.3, e.z, 4, 7, 0.9, 2, 0.8, '#e6d3c4', 0.3);
      } else if (e.type === 'super') {
        for (let i = 0; i < 3; i++) shockwave(e.x, e.z, 10 + i * 9);
        flash(e.x, e.y + 3, e.z, 2.6);
        crumbs.confetti(e.x, e.y + 8, e.z, 60);
      } else if (e.type === 'special') {
        shockwave(e.x, e.z, 20);
        flash(e.x, e.y * 0.6, e.z, 2.6);
        crumbs.confetti(e.x, e.y, e.z, 40);
        if (e.kind === 'dam') splash(e.x, e.z + 4, 3);
      } else if (e.type === 'firework') firework(e.x, e.y, e.z, SEAT_COLORS[e.color] ?? '#ffffff');
    },
    update(state: GameState | null, dt: number, eye: (out: THREE.Vector3, side: number) => THREE.Vector3): void {
      t += dt;
      dust.update(dt, -0.6, false);
      fire.update(dt, -2, true);
      sparks.update(dt, 13, true);
      crumbs.update(dt);
      for (const r of rings) {
        r.age += dt;
        r.mesh.visible = r.age < 0.5;
        if (!r.mesh.visible) continue;
        r.mesh.scale.setScalar(1 + (r.age / 0.5) * r.size);
        (r.mesh.material as THREE.MeshBasicMaterial).opacity = 1 - r.age / 0.5;
      }
      const laser = state?.weapons[1];
      const mega = !!laser && laser.mega > 0;
      const on = !!laser && (laser.beam > 0 || mega);
      tip.visible = on;
      for (const [i, beam] of beams.entries()) {
        beam.visible = on;
        if (!on) continue;
        eye(at, i % 2 ? 1 : -1);
        to.set(laser.tx, laser.ty, laser.tz).sub(at);
        const len = to.length(), r = beam.userData.r * (1 + 0.25 * Math.sin(t * 45 + i)) * (mega ? 4.5 : 1);
        beam.position.copy(at);
        beam.quaternion.setFromUnitVectors(Y, to.divideScalar(len || 1));
        beam.scale.set(r, len, r);
      }
      trail += dt;
      if (on) {
        tip.position.set(laser.tx, laser.ty, laser.tz);
        tip.scale.setScalar((1.3 + 0.35 * Math.sin(t * 30)) * (mega ? 3.5 : 1));
        if (dt && trail > 0.04) { puff(sparks, laser.tx, laser.ty, laser.tz, 0.5, 8, 0.3, 0, 0.45, '#ffb340', 2); puff(fire, laser.tx, laser.ty, laser.tz, 1, 2, 0.8, 1, 0.3, '#ff8a34'); }
      }
      for (const [i, rocket] of rockets.entries()) {
        const m = state?.missiles[i];
        rocket.visible = !!m;
        if (!m) continue;
        const f = Math.min(1, m.t / m.dur);
        rocket.position.set(m.x, m.y, m.z);
        rocket.scale.setScalar(m.big ? 3.4 : 1);
        rocket.lookAt(m.x + (m.tx - m.sx), m.y + (m.ty - m.sy) + Math.cos(f * Math.PI) * 28, m.z + (m.tz - m.sz));
        if (dt && trail > 0.04) puff(dust, m.x, m.y, m.z, 0.2, 0.4, 0.5, 1, 0.6, '#ffffff');
      }
      if (state && dt && trail > 0.04) {
        const r = state.rocket, g = state.geyser, b = state.fuse;
        if (r) for (let i = 0; i < 3; i++) { puff(fire, r.x, r.y - 16, r.z, 1.5, 2, 2, 2.5, 0.5, i ? '#ff8a34' : '#ffd84a'); puff(dust, r.x, r.y - 19, r.z, 1, 2, 1.6, 4, 2.2, '#ffffff'); }
        if (g) for (let i = 0; i < 14; i++) sparks.add({ x: g.x, y: g.y, z: g.z, vx: (rng() - 0.5) * 12, vy: 9 + rng() * 12, vz: (rng() - 0.5) * 12, size: 0.55 + rng() * 0.4, grow: 0, age: 0, life: 1.7, color: new THREE.Color(rng() < 0.4 ? '#cdeeff' : '#4fb0ee') });
        if (b) puff(fire, b.x, b.y, b.z, 9, 4, 1.6, 2, 0.3, '#ffb340');
      }
      if (trail > 0.04) trail = 0;
    },
    clear(): void { dust.clear(); fire.clear(); sparks.clear(); },
  };
}
