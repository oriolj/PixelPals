/** Ground, streets, river, the mountain, the little cars and trains, and toy folk on balloons. */
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { createRng } from '@shared/rng.ts';
import { D, RIVER, W, WATER_Y, type GameEvent, type GameState } from '../contract.ts';
import { idx } from '../sim/grid.ts';
import { BRIDGES, LOTS_X, RAIL_Z } from '../sim/city.ts';
import type { Mood } from './moods.ts';

const PX = 4; // canvas pixels per voxel
const STREET_X = [...LOTS_X.map((x) => x - 2), LOTS_X[LOTS_X.length - 1] + 11];
const STREET_Z = [5.5, 18.5, 31.5, 44.5, 57.5, 70.5, 83.5, 96.5, 109.5, 122.5, 135.5, 149.5, 172, 192, 205.5, 218.5, 231.5, 244.5];
const BRIDGE_X = BRIDGES.map((x) => x + 0.5);
const PALE = ['#f4f0e6', '#ffe3ab', '#ff9fc0', '#7cc8f5', '#d8705a', '#a98be8'];
const m4 = new THREE.Matrix4(), at = new THREE.Vector3(), q = new THREE.Quaternion(), e = new THREE.Euler(), s = new THREE.Vector3(), tint = new THREE.Color();

function ground(mood: Mood, z0: number, z1: number): { map: THREE.CanvasTexture; glow: THREE.CanvasTexture } {
  const make = () => { const c = document.createElement('canvas'); c.width = W * PX; c.height = (z1 - z0) * PX; return c; };
  const c = make(), g = c.getContext('2d')!, l = make(), h = l.getContext('2d')!;
  const rng = createRng(3 + z0);
  g.fillStyle = mood.ground; g.fillRect(0, 0, c.width, c.height);
  for (let i = 0; i < 2600; i++) { g.fillStyle = rng() < 0.5 ? '#ffffff12' : '#00000012'; g.fillRect(Math.floor(rng() * W) * PX, Math.floor(rng() * (z1 - z0)) * PX, PX * 2, PX * 2); }
  h.fillStyle = '#000'; h.fillRect(0, 0, l.width, l.height);
  const rect = (ctx: CanvasRenderingContext2D, x: number, z: number, w: number, d: number) => ctx.fillRect(x * PX, (z - z0) * PX, w * PX, d * PX);
  g.fillStyle = mood.street;
  for (const x of STREET_X) rect(g, x - 2, z0, 4, z1 - z0);
  for (const z of STREET_Z) rect(g, 0, z - 1.6, W, 3.2);
  for (const x of BRIDGE_X) rect(g, x - 3.5, z0, 7, z1 - z0);
  for (const ctx of [g, h]) {
    ctx.fillStyle = mood.line;
    ctx.globalAlpha = ctx === h ? 0.35 * mood.lamp : 0.85;
    for (const x of STREET_X) for (let z = z0; z < z1; z += 4) rect(ctx, x - 0.2, z, 0.4, 2);
    for (const z of STREET_Z) {
      for (let x = 0; x < W; x += 4) rect(ctx, x, z - 0.2, 2, 0.4);
      for (const x of STREET_X) for (let k = -1.4; k < 1.5; k += 0.9) { rect(ctx, x + 2.4, z + k, 1.6, 0.45); }
    }
    ctx.globalAlpha = 1;
  }
  if (mood.lamp) for (const x of STREET_X) for (const z of STREET_Z) {
    const px = (x + 2) * PX, pz = (z + 2 - z0) * PX, r = h.createRadialGradient(px, pz, 0, px, pz, 6 * PX);
    r.addColorStop(0, rng() < 0.7 ? '#a0703a' : '#70407a'); r.addColorStop(1, '#00000000');
    h.fillStyle = r; h.fillRect(px - 6 * PX, pz - 6 * PX, 12 * PX, 12 * PX);
  }
  const tex = (canvas: HTMLCanvasElement) => { const t = new THREE.CanvasTexture(canvas); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; return t; };
  return { map: tex(c), glow: tex(l) };
}

interface Car { along: 'x' | 'z'; lane: number; at: number; speed: number; color: string; x: number; y: number; z: number; vx: number; vy: number; vz: number; spin: number; r: number; gone: number }
interface Balloon { x: number; y: number; z: number; age: number; color: string }

export function createScenery(mood: Mood) {
  const object = new THREE.Group();
  const lambert = (color: string) => new THREE.MeshLambertMaterial({ color });
  const plane = (w: number, d: number, x: number, y: number, z: number, material: THREE.Material) => {
    const mesh = new THREE.Mesh(new THREE.PlaneGeometry(w, d).rotateX(-Math.PI / 2), material);
    mesh.position.set(x, y, z);
    mesh.receiveShadow = true;
    object.add(mesh);
    return mesh;
  };
  const grounds: THREE.MeshLambertMaterial[] = [];
  for (const [z0, z1] of [[0, RIVER.z0], [RIVER.z1, D]]) {
    const t = ground(mood, z0, z1);
    const lit = new THREE.MeshLambertMaterial({ map: t.map, emissive: '#ffffff', emissiveMap: t.glow });
    grounds.push(lit);
    plane(W, z1 - z0, W / 2, 0, (z0 + z1) / 2, lit);
  }
  // the land goes on to the horizon
  const flatAt = (w: number, d: number, x: number, z: number) => new THREE.PlaneGeometry(w, d).rotateX(-Math.PI / 2).translate(x, -0.06, z);
  object.add(new THREE.Mesh(mergeGeometries([
    flatAt(900, 560, W / 2, -280), flatAt(W, 120, W / 2, D + 60),
    ...[-200, W + 200].flatMap((x) => [flatAt(400, RIVER.z0, x, RIVER.z0 / 2), flatAt(400, 300, x, RIVER.z1 + 150)]),
  ]), lambert(mood.far)));
  const water = plane(900, RIVER.z1 - RIVER.z0, W / 2, WATER_Y, (RIVER.z0 + RIVER.z1) / 2, lambert(mood.water));
  water.receiveShadow = true;
  const block = new THREE.BoxGeometry(1, 1, 1);
  const boxes = (list: [number, number, number, number, number, number][], material: THREE.Material) => {
    const mesh = new THREE.InstancedMesh(block, material, list.length);
    list.forEach(([x, y, z, w, h, d], i) => mesh.setMatrixAt(i, m4.compose(at.set(x, y, z), q.identity(), s.set(w, h, d))));
    mesh.receiveShadow = true;
    object.add(mesh);
    return mesh;
  };
  const bank = lambert('#8d7d9c');
  boxes([[W / 2, -1, RIVER.z0 - 0.3, 900, 2, 0.6], [W / 2, -1, RIVER.z1 + 0.3, 900, 2, 0.6],
    ...BRIDGES.flatMap((x) => [RIVER.z0 - 2, RIVER.z0 + 7, RIVER.z1].filter((z) => z >= RIVER.z0 && z < RIVER.z1).map((z): [number, number, number, number, number, number] => [x + 0.5, -0.75, z + 1, 7, 1.5, 2]))], bank);
  const waves = boxes(Array.from({ length: 70 }, () => [0, -9, 0, 1, 1, 1] as [number, number, number, number, number, number]), new THREE.MeshBasicMaterial({ color: mood.wave, toneMapped: false }));

  // the mountain on the horizon, snow on its head, and two smaller friends
  const cone = (r0: number, r1: number, h: number, x: number, y: number, z: number, color: string) => {
    const g = new THREE.CylinderGeometry(r1, r0, h, 9).translate(x, y + h / 2, z), c = new THREE.Color(color);
    g.setAttribute('color', new THREE.Float32BufferAttribute(Array.from({ length: g.attributes.position.count }, () => [c.r, c.g, c.b]).flat(), 3));
    return g;
  };
  // It keeps its place on the horizon, wherever we walk.
  const mountain = new THREE.Mesh(mergeGeometries([
    cone(62, 14, 19, 0, -2, 0, mood.mountain), cone(14.2, 4, 8, 0, 17, 0, mood.snow),
    cone(40, 6, 9, -88, -2, 12, mood.mountain), cone(48, 5, 11, 96, -2, 8, mood.mountain),
  ]), new THREE.MeshBasicMaterial({ vertexColors: true, fog: false, toneMapped: false }));
  object.add(mountain);
  const rng = createRng(21);
  // the rest of the city, all round: too far to reach, so it only has to look busy, windows lit
  const towns: [number, number, number, number, number, number][] = [], lights: typeof towns = [];
  for (let i = 0; i < 480; i++) {
    const side = i % 3, w = 5 + rng() * 6, h = 3 + rng() * rng() * (side === 2 ? 7 : 12);
    const x = side === 0 ? -8 - rng() * 110 : side === 1 ? W + 8 + rng() * 110 : -100 + rng() * (W + 200);
    const z = side === 2 ? -10 - rng() * 110 : rng() * (D + 20);
    if (z > RIVER.z0 - 6 && z < RIVER.z1 + 6) continue;
    towns.push([x, h / 2, z, w, h, w]);
    for (let k = 0; k < 4; k++) if (rng() < 0.6) lights.push([x + (rng() - 0.5) * w * 0.7, 1 + rng() * (h - 2), z + w / 2 + 0.05, 0.9, 0.9, 0.1]);
  }
  const houses = boxes(towns, new THREE.MeshLambertMaterial());
  towns.forEach((_, i) => houses.setColorAt(i, tint.set(PALE[i % PALE.length]).lerp(new THREE.Color(mood.far), 0.55)));
  const windows = boxes(lights, new THREE.MeshBasicMaterial({ color: mood.night > 0.5 ? '#ffd27a' : '#5b6f9a', toneMapped: false }));
  const PAINT = ['#ff5d6c', '#ffd84a', '#4fc3ff', '#7be08a', '#ff9a3c', '#ffffff', '#c58cff'];
  const cars: Car[] = Array.from({ length: 72 }, (_, i) => {
    const along = i % 3 ? 'z' as const : 'x' as const, dir = rng() < 0.5 ? 1 : -1;
    const lane = i < 9 ? BRIDGE_X[i % 3] + dir * 1.4 : along === 'x' ? STREET_Z[Math.floor(rng() * STREET_Z.length)] + dir * 0.8 : STREET_X[Math.floor(rng() * STREET_X.length)] + dir * 0.9;
    return { along: i < 9 ? 'z' : along, lane, at: rng() * (along === 'x' ? W : D), speed: dir * (3 + rng() * 4), color: PAINT[i % PAINT.length], x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, spin: 0, r: 0, gone: 0 };
  });
  const TRAINS = [{ at: 10, speed: 11, color: '#7be08a' }, { at: 100, speed: 11, color: '#4fc3ff' }];
  const wagons: Car[] = TRAINS.flatMap((t) => Array.from({ length: 5 }, (_, i): Car => ({ along: 'x', lane: RAIL_Z + 0.5, at: t.at - i * 4.3, speed: t.speed, color: t.color, x: 0, y: 8, z: RAIL_Z + 0.5, vx: 0, vy: 0, vz: 0, spin: 0, r: 0, gone: 0 })));
  const all = [...cars, ...wagons];
  const instanced = (max: number, material: THREE.Material, geometry: THREE.BufferGeometry = block) => {
    const mesh = new THREE.InstancedMesh(geometry, material, max);
    mesh.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(max * 3), 3);
    mesh.frustumCulled = false;
    object.add(mesh);
    return mesh;
  };
  const vehicles = instanced(all.length * 3, new THREE.MeshLambertMaterial());
  vehicles.castShadow = true;
  const balloons: Balloon[] = [];
  const bubbles = instanced(60, new THREE.MeshLambertMaterial({ emissive: '#331a22' }), new THREE.SphereGeometry(0.5, 10, 8));
  const folk = instanced(180, new THREE.MeshLambertMaterial());
  let t = 0;

  function put(mesh: THREE.InstancedMesh, i: number, x: number, y: number, z: number, w: number, h: number, d: number, color: string, rx = 0, ry = 0): void {
    m4.compose(at.set(x, y, z), q.setFromEuler(e.set(rx, ry, rx * 0.5)), s.set(w, h, d));
    mesh.setMatrixAt(i, m4);
    mesh.setColorAt(i, tint.set(color));
  }
  const standing = (state: GameState, x: number, y: number, z: number) => x >= 0 && x < W && z >= 0 && z < D && state.vox[idx(Math.floor(x), y, Math.floor(z))] !== 0;

  function toss(c: Car, x: number, z: number, force: number): void {
    if (c.gone) return;
    const dx = c.x - x, dz = c.z - z, l = Math.hypot(dx, dz) + 1;
    c.vx = (dx / l) * force; c.vz = (dz / l) * force; c.vy = force * 0.8 + rng() * 5; c.spin = 4 + rng() * 6; c.gone = 0.001;
  }

  return {
    object,
    balloon(x: number, y: number, z: number, count: number): void {
      for (let i = 0; i < count && balloons.length < 60; i++) balloons.push({ x: x + (rng() - 0.5) * 7, y: Math.max(1, y - 2), z: z + (rng() - 0.5) * 7, age: -rng() * 0.8, color: PAINT[Math.floor(rng() * PAINT.length)] });
    },
    update(state: GameState | null, events: readonly GameEvent[], dt: number, splash: (x: number, z: number) => void): void {
      t += dt;
      if (state) mountain.position.set(state.mecha.x * 0.85 - 4, 0, Math.min(state.mecha.z - 215, -55));
      // the power station is gone: the lamps go out with the rest
      const power = 1 - Math.min(1, (state?.blackout?.r ?? 0) / 260);
      for (const g of grounds) g.emissiveIntensity = power;
      windows.visible = power > 0.3;
      for (let i = 0; i < 70; i++) {
        const x = ((i * 37 + t * (1 + (i % 3))) % (W + 80)) - 40, z = RIVER.z0 + 1.5 + ((i * 7) % 13);
        waves.setMatrixAt(i, m4.compose(at.set(x, WATER_Y + 0.03, z), q.identity(), s.set(1.5 + (i % 4), 0.04, 0.22)));
      }
      waves.instanceMatrix.needsUpdate = true;
      for (const ev of events) {
        if (ev.type === 'stomp') for (const c of all) if (Math.hypot(c.x - ev.x, c.z - ev.z) < 14) toss(c, ev.x, ev.z, 10);
        if (ev.type === 'boom') for (const c of all) if (Math.hypot(c.x - ev.x, c.z - ev.z) < 4 + ev.size * 2) toss(c, ev.x, ev.z, 9);
      }
      const m = state?.mecha;
      let n = 0;
      for (const [k, c] of all.entries()) {
        const train = k >= cars.length;
        if (c.gone) {
          c.gone += dt;
          c.vy -= 24 * dt; c.x += c.vx * dt; c.y += c.vy * dt; c.z += c.vz * dt; c.r += c.spin * dt;
          const wet = c.z > RIVER.z0 && c.z < RIVER.z1, floor = wet ? WATER_Y - 0.6 : 0.4;
          if (c.y < floor) {
            if (wet && c.vy < -3) { splash(c.x, c.z); c.vy = c.vx = c.vz = c.spin = 0; }
            else { c.vy = Math.abs(c.vy) * 0.3; c.vx *= 0.6; c.vz *= 0.6; c.spin *= 0.6; }
            c.y = floor;
          }
          // the city's traffic comes back from the edge; wrecked trains stay where they fell
          if (c.gone > 14 && !train) { c.gone = 0; c.at = 0; c.r = 0; }
        } else {
          const len = c.along === 'x' ? W : D;
          c.at = (((c.at + c.speed * dt) % len) + len) % len;
          c.x = c.along === 'x' ? c.at : c.lane;
          c.z = c.along === 'x' ? c.lane : c.at;
          const overWater = c.z > RIVER.z0 - 4 && c.z < RIVER.z1 + 4;
          const bridged = c.along === 'z' && BRIDGE_X.some((x) => Math.abs(x - c.x) < 3);
          c.y = train ? 8.9 : bridged && overWater ? 4.45 : 0.45;
          if (state) {
            if (train && !standing(state, c.x, 7, c.z)) { c.vx = c.speed; c.vy = 1; c.vz = (rng() - 0.5) * 5; c.spin = 2; c.gone = 0.001; }
            else if (!train && bridged && overWater && !standing(state, c.x, 3, c.z)) { c.vx = 0; c.vz = c.speed * 0.5; c.vy = 1; c.spin = 2.5; c.gone = 0.001; }
            else if (!train && m && Math.hypot(c.x - m.x, c.z - m.z) < 5) toss(c, m.x, m.z, 11);
          }
          // no road, no car
          if (!train && !bridged && c.z > RIVER.z0 && c.z < RIVER.z1) continue;
        }
        const ry = c.along === 'x' ? 0 : Math.PI / 2;
        if (train) {
          put(vehicles, n++, c.x, c.y + 0.3, c.z, 4, 1.8, 2, c.color, c.r, ry);
          put(vehicles, n++, c.x, c.y + 0.55, c.z, 3.4, 0.6, 2.06, '#fff3c2', c.r, ry);
          put(vehicles, n++, c.x, c.y + 1.3, c.z, 3.6, 0.25, 1.6, '#f4f0ff', c.r, ry);
        } else {
          put(vehicles, n++, c.x, c.y, c.z, 1.9, 0.6, 1, c.color, c.r, ry);
          put(vehicles, n++, c.x, c.y + 0.5, c.z, 1, 0.5, 0.95, '#d8f2ff', c.r, ry);
        }
      }
      vehicles.count = n;
      vehicles.instanceMatrix.needsUpdate = true;
      if (vehicles.instanceColor) vehicles.instanceColor.needsUpdate = true;

      let b = 0, f = 0;
      for (let i = balloons.length - 1; i >= 0; i--) {
        const p = balloons[i];
        p.age += dt;
        if (p.age > 9) { balloons.splice(i, 1); continue; }
        if (p.age < 0) continue;
        const x = p.x + Math.sin(p.age * 1.4 + i) * 0.8, y = p.y + p.age * 3.4;
        put(bubbles, b++, x, y + 2.3, p.z, 1.7, 2, 1.7, p.color);
        put(folk, f++, x, y + 0.9, p.z, 0.06, 1, 0.06, '#f4f0ff');
        put(folk, f++, x, y, p.z, 0.6, 0.7, 0.45, p.color);
        put(folk, f++, x, y + 0.62, p.z, 0.55, 0.55, 0.55, '#ffd2a8');
      }
      for (const [mesh, count] of [[bubbles, b], [folk, f]] as const) {
        mesh.count = count;
        mesh.instanceMatrix.needsUpdate = true;
        if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
      }
    },
    dispose(): void {
      object.removeFromParent();
      object.traverse((o) => {
        const mesh = o as THREE.Mesh;
        if (!mesh.isMesh) return;
        mesh.geometry.dispose();
        const mat = mesh.material as THREE.MeshLambertMaterial;
        mat.map?.dispose(); mat.emissiveMap?.dispose(); mat.dispose();
      });
    },
  };
}
