/** Puppets on their islands, bubbles and stars. Reads the simulation, never changes it. */
import * as THREE from 'three';
import { BONES, JOINTS, type JointName } from '../../../contract.ts';
import type { Point } from '../../../puppet.ts';
import { LANE, TOP, laneX, type Event, type State } from './sim.ts';

export const COLORS = ['#ffd84a', '#3fa7ff', '#ff9a3c', '#63c74d'];
const MAX_BUBBLES = 48, MAX_SPARKS = 400;
const FOLLOW = 30; // how fast a puppet closes in on the newest skeleton, per second: hides the 25/s steps

interface Limb { mesh: THREE.Mesh; a: JointName; b: JointName }
interface Doll { root: THREE.Group; island: THREE.Mesh; limbs: Limb[]; balls: Map<JointName, THREE.Mesh>; head: THREE.Group; body: THREE.Mesh; wand: THREE.Group; at: Record<JointName, Point> | null; ring: THREE.Mesh; ringAge: number }

const UP = new THREE.Vector3(0, 1, 0), from = new THREE.Vector3(), to = new THREE.Vector3(), matrix = new THREE.Matrix4(), color = new THREE.Color();

/** See-through in the middle, bright at the rim: one cheap shader instead of refraction. */
const bubbleMaterial = () => new THREE.ShaderMaterial({
  transparent: true, depthWrite: false,
  vertexShader: `varying vec3 n; varying vec3 v; varying vec3 c;
    void main() { vec4 p = modelViewMatrix * instanceMatrix * vec4(position, 1.); v = normalize(-p.xyz);
      n = normalize(normalMatrix * mat3(instanceMatrix) * normal); c = instanceColor; gl_Position = projectionMatrix * p; }`,
  fragmentShader: `varying vec3 n; varying vec3 v; varying vec3 c;
    void main() { float rim = pow(1. - max(dot(n, v), 0.), 1.6); float shine = smoothstep(.93, .97, dot(n, normalize(vec3(-.5, .6, .7))));
      gl_FragColor = vec4(mix(c, vec3(1.), rim * .3 + shine), .42 + rim * .55 + shine);
      #include <colorspace_fragment>
    }`,
});

export function createView(canvas: HTMLCanvasElement) {
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance', stencil: false });
  renderer.shadowMap.enabled = true;
  const scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera(30, 16 / 9, 1, 100);
  scene.background = new THREE.Color('#8fd6f7');
  scene.fog = new THREE.Fog('#8fd6f7', 24, 60);
  const sun = new THREE.DirectionalLight('#fff3d6', 2.6);
  sun.position.set(-5, 12, 9);
  sun.castShadow = true;
  sun.shadow.mapSize.set(1024, 1024);
  Object.assign(sun.shadow.camera, { left: -11, right: 11, top: 9, bottom: -4 });
  scene.add(sun, new THREE.HemisphereLight('#dff4ff', '#6fae6a', 1.7));

  const sphere = new THREE.SphereGeometry(1, 20, 14), tube = new THREE.CylinderGeometry(1, 1, 1, 12);
  const mat = (c: string) => new THREE.MeshStandardMaterial({ color: c, roughness: 0.6 });
  const mesh = (g: THREE.BufferGeometry, m: THREE.Material, scale = 1) => { const o = new THREE.Mesh(g, m); o.scale.setScalar(scale); o.castShadow = true; return o; };

  const sea = new THREE.Mesh(new THREE.CircleGeometry(60, 40), mat('#4fb7e8'));
  sea.rotation.x = -Math.PI / 2;
  sea.position.y = -1.2;
  scene.add(sea);
  for (let i = 0; i < 9; i++) {
    const cloud = mesh(sphere, new THREE.MeshBasicMaterial({ color: '#f4fbff' }));
    cloud.scale.set(3 + (i % 3), 1.1, 1.4);
    cloud.position.set((i - 4) * 6, 5 + ((i * 7) % 5), -20 - (i % 4) * 3);
    cloud.castShadow = false;
    scene.add(cloud);
  }

  const bubbles = new THREE.InstancedMesh(sphere, bubbleMaterial(), MAX_BUBBLES);
  bubbles.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(MAX_BUBBLES * 3), 3);
  const sparks = new THREE.InstancedMesh(sphere, new THREE.MeshBasicMaterial(), MAX_SPARKS);
  sparks.setColorAt(0, color);
  bubbles.frustumCulled = sparks.frustumCulled = false;
  const giant = new THREE.InstancedMesh(sphere, bubbleMaterial(), 1);
  giant.setColorAt(0, color.set('#ff8ad8'));
  const stars = Array.from({ length: 16 }, () => { const m = mesh(new THREE.OctahedronGeometry(0.22), new THREE.MeshBasicMaterial({ color: '#fff27a' })); m.castShadow = false; scene.add(m); return m; });
  scene.add(bubbles, sparks, giant);
  const live: { x: number; y: number; z: number; vx: number; vy: number; vz: number; age: number; size: number; hue: number }[] = [];

  let dolls: Doll[] = [];
  function makeDoll(lane: number, lanes: number): Doll {
    const root = new THREE.Group(), skin = mat('#ffd9b8'), cloth = mat(COLORS[lane]), dark = mat('#2b2f45');
    const island = mesh(new THREE.CylinderGeometry(1.75, 1.5, 0.5, 40), mat(COLORS[lane]));
    island.position.set(laneX(lane, lanes), -0.3, 0);
    island.receiveShadow = true;
    const ring = new THREE.Mesh(new THREE.TorusGeometry(1, 0.06, 8, 48), new THREE.MeshBasicMaterial({ color: '#fff', transparent: true }));
    ring.rotation.x = -Math.PI / 2;
    ring.position.set(laneX(lane, lanes), 0.05, 0);
    const limbs = BONES.filter(([a, b]) => !(a.endsWith('Shoulder') && b.endsWith('Hip')) && !(a.endsWith('Shoulder') && b.endsWith('Shoulder')) && !(a.endsWith('Hip') && b.endsWith('Hip')))
      .map(([a, b]) => { const m = mesh(tube, /Hip|Knee/.test(a) ? dark : cloth); root.add(m); return { mesh: m, a, b }; });
    const balls = new Map<JointName, THREE.Mesh>();
    for (const n of JOINTS) {
      if (n === 'nose' || n.endsWith('Hip')) continue;
      const m = mesh(sphere, n.endsWith('Hand') ? skin : /Knee|Foot/.test(n) ? dark : cloth, n.endsWith('Hand') ? 0.21 : n.endsWith('Foot') ? 0.2 : 0.14);
      balls.set(n, m);
      root.add(m);
    }
    const body = mesh(new THREE.CapsuleGeometry(0.36, 0.55, 6, 16), cloth);
    const head = new THREE.Group();
    head.add(mesh(sphere, skin, 0.4));
    for (const s of [-1, 1]) { const eye = mesh(sphere, dark, 0.055); eye.position.set(s * 0.14, 0.05, 0.38); head.add(eye); }
    const smile = new THREE.Mesh(new THREE.TorusGeometry(0.13, 0.025, 6, 16, Math.PI), dark);
    smile.position.set(0, -0.08, 0.37);
    smile.rotation.z = Math.PI;
    const cap = new THREE.Mesh(new THREE.SphereGeometry(0.43, 20, 10, 0, 7, 0, 1.35), cloth);
    head.add(smile, cap);
    const wand = new THREE.Group(), stick = mesh(tube, mat('#ffffff')), tip = mesh(new THREE.OctahedronGeometry(0.16), new THREE.MeshBasicMaterial({ color: '#fff27a' }));
    stick.scale.set(0.045, 0.55, 0.045);
    stick.position.y = 0.3;
    tip.position.y = 0.62;
    wand.add(stick, tip);
    root.add(body, head, wand);
    scene.add(root, island, ring);
    return { root, island, limbs, balls, head, body, wand, at: null, ring, ringAge: 9 };
  }
  function setLanes(lanes: number) {
    for (const d of dolls) scene.remove(d.root, d.island, d.ring);
    dolls = Array.from({ length: lanes }, (_, i) => makeDoll(i, lanes));
    frame();
  }

  let width = 1280, height = 720, ratio = 1;
  function frame() {
    renderer.setPixelRatio(ratio);
    renderer.setSize(width, height, false);
    camera.aspect = width / Math.max(1, height);
    const half = Math.tan((camera.fov * Math.PI) / 360), wide = (dolls.length * LANE + 0.8) / 2 / camera.aspect;
    camera.position.set(0, 3.1, Math.max(3.6, wide) / half + 0.6);
    camera.lookAt(0, 2.55, 0);
    camera.updateProjectionMatrix();
  }

  const burst = (x: number, y: number, hue: number, count: number, speed: number, size: number) => {
    for (let i = 0; i < count; i++) {
      if (live.length >= MAX_SPARKS) live.shift();
      const a = Math.random() * 2 * Math.PI, v = speed * (0.4 + Math.random() * 0.6);
      live.push({ x, y, z: 0.2, vx: Math.cos(a) * v, vy: Math.sin(a) * v + 1, vz: (Math.random() - 0.3) * v, age: 0, size: size * (0.5 + Math.random()), hue: hue + Math.random() * 0.15 });
    }
  };
  function between(m: THREE.Mesh, a: Point, b: Point, x0: number, thick: number) {
    from.set(x0 + a.x, a.y, 0); to.set(x0 + b.x, b.y, 0);
    m.position.copy(from).add(to).multiplyScalar(0.5);
    const long = Math.max(0.01, from.distanceTo(to));
    m.quaternion.setFromUnitVectors(UP, to.sub(from).divideScalar(long));
    m.scale.set(thick, long, thick);
  }

  return {
    setLanes,
    resize(w: number, h: number) { width = w; height = h; frame(); },
    setQuality(pixelRatio: number, shadows: boolean) { ratio = pixelRatio; renderer.shadowMap.enabled = shadows; sun.castShadow = shadows; frame(); },
    stats: () => ({ calls: renderer.info.render.calls, triangles: renderer.info.render.triangles }),
    /** `tilt`: how each lane's Wii Remote is rolled, radians. */
    render(state: State, events: readonly Event[], tilt: readonly number[], dt: number) {
      for (const e of events) {
        if (e.type === 'pop') burst(e.x, e.y, e.hue, 14, 3.2, e.r * 0.22);
        else if (e.type === 'giant') burst(e.x, e.y, Math.random(), 160, 8, 0.14);
        else if (e.type === 'arrive') burst(e.x, 1, 0.15, 24, 4, 0.08);
        else if (e.type === 'jump') { dolls[e.lane].ringAge = 0; dolls[e.lane].ring.position.x = e.x; }
      }
      const near = 1 - Math.exp(-dt * FOLLOW);
      state.players.forEach((p, lane) => {
        const d = dolls[lane], x0 = laneX(lane, state.players.length);
        d.root.visible = !!p.pose;
        (d.island.material as THREE.MeshStandardMaterial).emissive.set(COLORS[lane]).multiplyScalar(p.pose ? 0.15 : 0);
        d.ringAge += dt;
        d.ring.visible = d.ringAge < 0.5;
        d.ring.scale.setScalar(0.5 + d.ringAge * 5);
        (d.ring.material as THREE.MeshBasicMaterial).opacity = 1 - d.ringAge * 2;
        if (!p.pose) { d.at = null; return; }
        const { joints } = p.pose;
        d.at ??= structuredClone(joints);
        const at = d.at;
        for (const n of JOINTS) { at[n].x += (joints[n].x - at[n].x) * near; at[n].y += (joints[n].y - at[n].y) * near; }
        for (const l of d.limbs) between(l.mesh, at[l.a], at[l.b], x0, 0.13);
        for (const [n, m] of d.balls) m.position.set(x0 + at[n].x, Math.max(n.endsWith('Foot') ? 0.15 : 0, at[n].y), n.endsWith('Foot') ? 0.08 : 0);
        const mid = (a: Point, b: Point) => ({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 });
        const neck = mid(at.leftShoulder, at.rightShoulder), hips = mid(at.leftHip, at.rightHip);
        between(d.body, neck, hips, x0, 1);
        d.body.scale.set(1, 1, 0.8);
        d.head.position.set(x0 + at.nose.x, Math.max(at.nose.y, neck.y + 0.35), 0);
        d.head.rotation.z = -(at.nose.x - neck.x) * 0.6;
        d.wand.visible = p.wand !== null;
        if (p.wand) { d.wand.position.set(x0 + at[p.wand].x, at[p.wand].y, 0.15); d.wand.rotation.z = -tilt[lane]; }
      });

      let n = 0;
      for (const b of state.bubbles) {
        if (n >= MAX_BUBBLES) break;
        const grow = Math.min(1, b.age / 0.35), r = b.r * grow * (1 + Math.sin(state.time * 6 + b.sway) * 0.03);
        bubbles.setMatrixAt(n, matrix.makeScale(r, r, r).setPosition(b.x, b.y, 0.1));
        bubbles.setColorAt(n++, color.setHSL(b.hue, 0.9, 0.6));
      }
      bubbles.count = n;
      bubbles.instanceMatrix.needsUpdate = bubbles.instanceColor!.needsUpdate = true;
      const g = state.giant;
      giant.visible = g > 0.02;
      const wobble = Math.sin(state.time * (8 + g * 20)) * 0.04 * g;
      giant.setMatrixAt(0, matrix.makeScale(g * 1.5 * (1 + wobble), g * 1.5 * (1 - wobble), g * 1.5).setPosition(0, TOP - 0.6, -0.8));
      giant.instanceMatrix.needsUpdate = true;
      stars.forEach((m, i) => { const s = state.stars[i]; m.visible = !!s; if (s) { m.position.set(s.x, s.y, 0.2); m.rotation.set(s.age * 9, s.age * 7, 0); } });
      for (const s of state.stars) if (dt && Math.random() < dt * 40) burst(s.x, s.y, 0.13, 1, 0.6, 0.06);
      n = 0;
      for (let i = live.length - 1; i >= 0; i--) {
        const s = live[i];
        s.age += dt; s.vy -= 6 * dt; s.x += s.vx * dt; s.y += s.vy * dt; s.z += s.vz * dt;
        if (s.age > 0.9) { live.splice(i, 1); continue; }
        const r = s.size * (1 - s.age / 0.9);
        sparks.setMatrixAt(n, matrix.makeScale(r, r, r).setPosition(s.x, s.y, s.z));
        sparks.setColorAt(n++, color.setHSL(s.hue % 1, 0.95, 0.65));
      }
      sparks.count = n;
      sparks.instanceMatrix.needsUpdate = true;
      if (sparks.instanceColor) sparks.instanceColor.needsUpdate = true;
      renderer.render(scene, camera);
    },
  };
}
