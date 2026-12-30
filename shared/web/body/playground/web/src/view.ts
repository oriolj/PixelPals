/** Avatars on their islands, bubbles, stars and sparkles. Reads the simulation, never changes it. */
import * as THREE from 'three';
import { headSize } from '../../../base/gestures.ts';
import { createAvatar, type Avatar } from '../../../avatar.ts';
import { JOINTS, type JointName } from '../../../contract.ts';
import type { Look } from '../../../look.ts';
import { LANE_COLORS } from '../../../picture.ts';
import type { Point } from '../../../puppet.ts';
import { CAMERA, createScene } from './scene.ts';
import { LANE, TOP, laneX, type Event, type State } from './sim.ts';

const MAX_BUBBLES = 48, MAX_SPARKS = 420, MAX_RINGS = 24;
/** Never draw more than this, whatever the screen: a sharper picture costs skeletons, and the game's own speed does not show it. */
const MAX_PIXELS = Number(new URLSearchParams(location.search).get('pixels')) || 1600 * 900;
const FOLLOW = 30; // how fast an avatar closes in on the newest skeleton, per second: hides the 25/s steps

interface Doll { avatar: Avatar; wand: THREE.Group; at: Record<JointName, Point> | null; wave: THREE.Mesh; waveAge: number; joy: number }
const matrix = new THREE.Matrix4(), flat = new THREE.Matrix4(), spot = new THREE.Vector3(), turn = new THREE.Quaternion(), size = new THREE.Vector3(), color = new THREE.Color(), Z = new THREE.Vector3(0, 0, 1);

/** Soap: nearly nothing in the middle, a rainbow that gets strong and a little dark at the rim, and two drawn lights. No refraction: cheap. */
const soap = (time: { value: number }) => new THREE.ShaderMaterial({
  transparent: true, depthWrite: false, uniforms: { time },
  vertexShader: `varying vec3 n; varying vec3 v; varying vec3 c; varying vec3 o; uniform float time;
    void main() { o = position; vec3 q = position * (1. + .025 * sin(time * 5. + position.y * 4. + instanceMatrix[3].x * 3.) + .02 * sin(time * 3.7 + position.x * 5.));
      vec4 p = modelViewMatrix * instanceMatrix * vec4(q, 1.); v = normalize(-p.xyz); n = normalize(normalMatrix * mat3(instanceMatrix) * normal);
      c = instanceColor; gl_Position = projectionMatrix * p; }`,
  fragmentShader: `varying vec3 n; varying vec3 v; varying vec3 c; varying vec3 o; uniform float time;
    void main() { float f = 1. - max(dot(n, v), 0.), rim = smoothstep(.35, .95, f), r = length(n.xy); vec2 d = n.xy / max(r, .001);
      vec3 film = .5 + .5 * cos(6.283 * (f * .9 + o.y * .25 + .08 * sin(o.x * 4. + time) + vec3(0., .33, .67)));
      float light = smoothstep(.62, .68, r) * (1. - smoothstep(.78, .84, r)) * smoothstep(.80, .90, dot(d, vec2(-.66, .75)))
        + (1. - smoothstep(.055, .085, length(n.xy - vec2(-.30, .66)))) + smoothstep(.70, .76, r) * (1. - smoothstep(.80, .86, r)) * smoothstep(.82, .95, dot(d, vec2(.7, -.71))) * .6;
      vec3 k = mix(c, film * film, .5) * mix(1.15, .8, smoothstep(.86, 1., f));
      gl_FragColor = vec4(mix(k, vec3(1.), min(1., light)), clamp(.13 + rim * .72 + light, 0., 1.));
      #include <colorspace_fragment>
    }`,
});

/** Small flat things that always face us, drawn by their shader: one draw call for all of one sort. `extra`: one more number each. */
function cards(count: number, extra: string, fragment: string): THREE.InstancedMesh {
  const g = new THREE.PlaneGeometry(2, 2);
  g.setAttribute(extra, new THREE.InstancedBufferAttribute(new Float32Array(count), 1));
  const m = new THREE.InstancedMesh(g, new THREE.ShaderMaterial({
    transparent: true, depthWrite: false,
    vertexShader: `attribute float ${extra}; varying vec2 p; varying vec3 c; varying float k;
      void main() { p = position.xy; c = instanceColor; k = ${extra}; gl_Position = projectionMatrix * modelViewMatrix * instanceMatrix * vec4(position, 1.); }`,
    fragmentShader: `varying vec2 p; varying vec3 c; varying float k; void main() { float r = length(p); vec4 o; ${fragment} if (o.a < .01) discard; gl_FragColor = o;
      #include <colorspace_fragment>
    }`,
  }), count);
  m.setColorAt(0, color.set('#ff9ede'));
  m.frustumCulled = false;
  return m;
}
/** What is left of a bubble. k: 0 just burst .. 1 gone. The film tears into strokes that get thinner. */
const TORN = `float turn = atan(p.y, p.x), out1 = 1. - (1. - k) * (1. - k), at = mix(.62, .93, out1), gap = smoothstep(k * 1.7 - .8, k * 1.7 - .1, .5 + .5 * sin(turn * 5. + c.g * 30.)), wide = .004 + .125 * (1. - k * .8) * gap;
  float line = (1. - smoothstep(wide * .7, wide, abs(r - at))) * step(.01, gap);
  float flash = (1. - smoothstep(.0, .8, r)) * pow(1. - k, 5.) * .55;
  o = vec4(mix(c, vec3(1.), max(flash, 1. - smoothstep(wide * .1, wide * .55, abs(r - at)))), max(line, flash) * (1. - smoothstep(.75, 1., k)));`;
/** k: 0 a drop with its light, 1 a glint with four points. */
const DROPS = `if (k < .5) { float a = 1. - smoothstep(.88, 1., r); o = vec4(mix(c * mix(1.1, .75, smoothstep(.45, .95, r)), vec3(1.), 1. - smoothstep(.2, .32, length(p - vec2(-.32, .36)))), a); }
  else { vec2 q = sqrt(abs(p)); float s = q.x + q.y; o = vec4(mix(vec3(1.), c, smoothstep(.55, .95, s)), 1. - smoothstep(.90, 1., s)); }`;
/** Where a sole meets the lawn: soft and dark, also without real shadows. k: how dark. */
const CONTACT = 'float a = 1. - smoothstep(.15, 1., r); o = vec4(.01, .10, .06, a * k);';

function starShape(points = 5, inner = 0.5): THREE.BufferGeometry {
  const s = new THREE.Shape();
  for (let i = 0; i < points * 2; i++) { const r = i % 2 ? inner : 1, t = (i / points) * Math.PI + Math.PI / 2; s[i ? 'lineTo' : 'moveTo'](Math.cos(t) * r, Math.sin(t) * r); }
  s.closePath();
  return new THREE.ExtrudeGeometry(s, { depth: 0.25, bevelSize: 0.12, bevelThickness: 0.12, bevelSegments: 3 }).center();
}

export function createView(canvas: HTMLCanvasElement) {
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance', stencil: false });
  renderer.shadowMap.enabled = true;
  renderer.toneMapping = THREE.NeutralToneMapping;
  renderer.toneMappingExposure = 1.05;
  const scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera(CAMERA.fov, 16 / 9, 1, 200), place = createScene(scene, renderer), time = { value: 0 };

  const ball = new THREE.SphereGeometry(1, 32, 22);
  const bubbles = new THREE.InstancedMesh(ball, soap(time), MAX_BUBBLES), giant = new THREE.InstancedMesh(new THREE.SphereGeometry(1, 48, 32), soap(time), 1);
  const sparks = cards(MAX_SPARKS, 'glint', DROPS), rings = cards(MAX_RINGS, 'age', TORN), contact = cards(12, 'dark', CONTACT);
  const extra = (m: THREE.InstancedMesh, name: string, i: number, value: number) => { m.geometry.attributes[name].array[i] = value; };
  const fresh = (m: THREE.InstancedMesh, name: string, count: number) => { m.count = count; m.instanceMatrix.needsUpdate = m.instanceColor!.needsUpdate = m.geometry.attributes[name].needsUpdate = true; };
  for (const m of [bubbles, giant]) { m.setColorAt(0, color.set('#ff9ede')); m.frustumCulled = false; }
  [contact, giant, bubbles, rings, sparks].forEach((m, i) => { m.renderOrder = i + 1; });
  const star = starShape(), gold = new THREE.MeshStandardMaterial({ color: '#ffd23e', emissive: '#ff9d00', emissiveIntensity: 0.55, roughness: 0.35 });
  const stars = Array.from({ length: 16 }, () => { const m = new THREE.Mesh(star, gold); m.scale.setScalar(0.24); scene.add(m); return m; });
  scene.add(bubbles, giant, sparks, rings, contact);
  const live: { x: number; y: number; z: number; vx: number; vy: number; vz: number; age: number; life: number; size: number; hue: number; glint: boolean }[] = [];
  const pops: { x: number; y: number; r: number; age: number; hue: number }[] = [];

  let dolls: Doll[] = [], looks: Look[] = [];
  function makeDoll(lane: number, lanes: number): Doll {
    const avatar = createAvatar(looks[lane], LANE_COLORS[lane]), wand = new THREE.Group();
    const stick = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.045, 0.6, 12), new THREE.MeshStandardMaterial({ color: '#fffaf0', roughness: 0.4 })), tip = new THREE.Mesh(star, gold);
    stick.position.y = 0.3;
    tip.position.y = 0.72;
    tip.scale.setScalar(0.17);
    wand.add(stick, tip);
    const wave = new THREE.Mesh(new THREE.TorusGeometry(1, 0.07, 8, 56), new THREE.MeshBasicMaterial({ color: '#fff', transparent: true, depthWrite: false }));
    wave.rotation.x = -Math.PI / 2;
    wave.position.set(laneX(lane, lanes), 0.08, 0);
    scene.add(avatar.object, wand, wave);
    return { avatar, wand, at: null, wave, waveAge: 9, joy: 0 };
  }
  function setLanes(lanes: number, who: Look[]) {
    for (const d of dolls) scene.remove(d.avatar.object, d.wand, d.wave);
    looks = who;
    dolls = Array.from({ length: lanes }, (_, i) => makeDoll(i, lanes));
    place.setLanes(lanes);
    frame();
  }

  let width = 1280, height = 720, ratio = 1, away = 14, strain = 0, shake = 0, shadows = true;
  function frame() {
    place.sun.castShadow = shadows && strain < 2;
    renderer.setPixelRatio(ratio * [1, 0.8, 0.8, 0.6][strain] * Math.min(1, Math.sqrt(MAX_PIXELS / Math.max(1, width * height))));
    renderer.setSize(width, height, false);
    camera.aspect = width / Math.max(1, height);
    const half = Math.tan((camera.fov * Math.PI) / 360), wide = (dolls.length * LANE + 0.8) / 2 / camera.aspect;
    away = Math.max(3.35, wide) / half + 0.6;
    place.stage(away, camera.aspect);
    camera.updateProjectionMatrix();
  }

  const burst = (x: number, y: number, hue: number, count: number, speed: number, size: number, life = 0.9) => {
    for (let i = 0; i < count; i++) {
      if (live.length >= MAX_SPARKS) live.shift();
      const t = Math.random() * 2 * Math.PI, v = speed * (0.4 + Math.random() * 0.6);
      live.push({ x, y, z: 0.2, vx: Math.cos(t) * v, vy: Math.sin(t) * v + 1, vz: (Math.random() - 0.3) * v, age: 0, life: life * (0.7 + Math.random() * 0.6), size: size * (0.6 + Math.random()), hue: hue + Math.random() * 0.15, glint: i % 4 === 3 });
    }
  };

  return {
    setLanes,
    setLook(lane: number, look: Look) { looks[lane] = look; dolls[lane]?.avatar.setLook(look); const p = dolls[lane]?.avatar.object; if (p) burst(laneX(lane, dolls.length), 2.6, Math.random(), 40, 4, 0.07); },
    resize(w: number, h: number) { width = w; height = h; frame(); },
    setQuality(pixelRatio: number, withShadows: boolean) { ratio = pixelRatio; shadows = withShadows; frame(); },
    /** The trackers are late: draw less, so that they get more of the GPU. False when there is nothing left to give. */
    giveWay(): boolean { if (strain >= 3) return false; strain++; frame(); return true; },
    get strain() { return strain; },
    /** Where the middle of a lane is on the screen, 0..1. */
    screenX: (lane: number): number => (spot.set(laneX(lane, dolls.length), 2, 0).project(camera).x + 1) / 2,
    /** Still finding out what this one looks like. */
    setBusy(lane: number, on: boolean) { dolls[lane]?.avatar.setBusy(on); },
    setMystery(lane: number, on: boolean) { dolls[lane]?.avatar.setMystery(on); },
    get looks() { return looks; },
    stats: () => ({ calls: renderer.info.render.calls, triangles: renderer.info.render.triangles }),
    /** `tilt`: how each lane's Wii Remote is rolled, radians. */
    render(state: State, events: readonly Event[], tilt: readonly number[], dt: number) {
      time.value = state.time;
      for (const e of events) {
        if (e.type === 'pop') {
          burst(e.x, e.y, e.hue, 8, 3, e.r * 0.18);
          if (pops.length >= MAX_RINGS) pops.shift();
          pops.push({ x: e.x, y: e.y, r: e.r, age: 0, hue: e.hue });
          dolls[e.lane].joy = 1;
        } else if (e.type === 'boom') {
          for (let i = 0; i < 6; i++) burst(e.x + (Math.random() - 0.5) * 1.6, e.y + (Math.random() - 0.5) * 1.6, i / 6, 45, 8, 0.13, 1.6);
          for (const [r, hue] of [[1.7, 0.12], [1.2, 0.95]]) { if (pops.length >= MAX_RINGS) pops.shift(); pops.push({ x: e.x, y: e.y, r, age: 0, hue }); }
          shake = 1;
          dolls[e.lane].joy = 3;
        } else if (e.type === 'giant') { for (let i = 0; i < 5; i++) burst(e.x, e.y, i / 5, 50, 9, 0.12, 1.8); for (const d of dolls) d.joy = 3; }
        else if (e.type === 'strong') { burst(e.x, 0.6, 0.55, 24, 5, 0.08); dolls[e.lane].joy = 1.5; }
        else if (e.type === 'droop') { burst(e.x, TOP - 0.6, 0.6, 24, 3, 0.08); dolls[e.lane].joy = 1.5; }
        else if (e.type === 'arrive') burst(e.x, 1, 0.12, 30, 4, 0.08);
        else if (e.type === 'jump') { dolls[e.lane].waveAge = 0; dolls[e.lane].wave.position.x = e.x; dolls[e.lane].joy = 1; }
      }
      const near = 1 - Math.exp(-dt * FOLLOW), first = dt === 0;
      state.players.forEach((p, lane) => {
        const d = dolls[lane], x0 = laneX(lane, state.players.length);
        d.avatar.object.visible = !!p.pose;
        d.waveAge += dt;
        d.wave.visible = d.waveAge < 0.5;
        d.wave.scale.setScalar(0.5 + d.waveAge * 2.4);
        (d.wave.material as THREE.MeshBasicMaterial).opacity = Math.max(0, 1 - d.waveAge * 2);
        d.wand.visible = !!p.pose && p.wand !== null;
        d.joy = Math.max(0, d.joy - dt * 1.4);
        if (!p.pose) { d.at = null; return; }
        const { joints } = p.pose;
        d.at ??= structuredClone(joints);
        for (const n of JOINTS) { d.at[n].x += (joints[n].x - d.at[n].x) * (first ? 1 : near); d.at[n].y += (joints[n].y - d.at[n].y) * (first ? 1 : near); }
        d.avatar.setHead(headSize(p.held));
        d.avatar.update(d.at, x0, p.held.on === 'ready' || p.held.on === 'strong' ? 1 : Math.min(1, d.joy), dt, p.pose.head, p.pose.face, p.pose.fists);
        if (p.wand) { d.wand.position.copy(d.avatar.hand(p.wand === 'leftHand' ? 'left' : 'right').position); d.wand.position.z += 0.08; d.wand.rotation.z = -tilt[lane]; }
      });

      let n = 0;
      const under = (x: number, z: number, w: number, d: number, dark: number) => { if (n >= 12 || dark < 0.01) return; contact.setMatrixAt(n, flat.makeRotationX(-Math.PI / 2).scale(size.set(w, d, 1)).setPosition(x, 0.03, z)); extra(contact, 'dark', n, dark); contact.setColorAt(n++, color); };
      dolls.forEach((d, lane) => {
        if (!d.at) return;
        const x = laneX(lane, dolls.length), { leftFoot: l, rightFoot: r } = d.at, off = (y: number) => Math.max(0, 1 - Math.max(0, y - 0.15) / 0.45);
        for (const f of [l, r]) under(x + f.x, 0.15, 0.34, 0.52, 0.85 * off(f.y));
        under(x + (l.x + r.x) / 2, 0.02, 0.85 + Math.abs(l.x - r.x) / 2, 0.55, 0.3 * (0.35 + 0.65 * off(Math.min(l.y, r.y))));
      });
      fresh(contact, 'dark', n);

      n = 0;
      for (const b of state.bubbles) {
        if (n >= MAX_BUBBLES) break;
        const u = Math.min(1, b.age / 0.35), r = b.r * u * (1 + Math.sin(u * Math.PI) * 0.25);
        bubbles.setMatrixAt(n, matrix.makeScale(r, r, r).setPosition(b.x, b.y, 0.15));
        bubbles.setColorAt(n++, color.setHSL(b.hue, 0.95, 0.66));
      }
      bubbles.count = n;
      bubbles.instanceMatrix.needsUpdate = bubbles.instanceColor!.needsUpdate = true;
      const g = state.giant, wobble = Math.sin(state.time * (8 + g * 20)) * 0.04 * g;
      giant.visible = g > 0.02;
      giant.setMatrixAt(0, matrix.makeScale(g * 1.5 * (1 + wobble), g * 1.5 * (1 - wobble), g * 1.5).setPosition(0, TOP - 0.6, -0.8));
      giant.instanceMatrix.needsUpdate = true;
      stars.forEach((m, i) => { const s = state.stars[i]; m.visible = !!s; if (s) { m.position.set(s.x, s.y, 0.3); m.rotation.set(0, s.age * 5, s.age * 7); } });
      for (const s of state.stars) if (dt && Math.random() < dt * 45) burst(s.x, s.y, 0.1, 1, 0.6, 0.06);

      n = 0;
      for (let i = pops.length - 1; i >= 0; i--) {
        const p = pops[i];
        if ((p.age += dt) > 0.28) { pops.splice(i, 1); continue; }
        const u = p.age / 0.28, r = p.r * 1.7;
        rings.setMatrixAt(n, matrix.compose(spot.set(p.x, p.y, 0.2), turn.setFromAxisAngle(Z, 0), size.set(r, r, 1)));
        extra(rings, 'age', n, u);
        rings.setColorAt(n++, color.setHSL(p.hue, 0.95, 0.68));
      }
      fresh(rings, 'age', n);
      n = 0;
      for (let i = live.length - 1; i >= 0; i--) {
        const s = live[i];
        s.age += dt; s.vy -= 6 * dt; s.x += s.vx * dt; s.y += s.vy * dt; s.z += s.vz * dt;
        if (s.age > s.life) { live.splice(i, 1); continue; }
        const r = s.size * Math.min(1, 2 * (1 - s.age / s.life)) * (s.glint ? 2 : 1);
        sparks.setMatrixAt(n, matrix.makeScale(r, r, r).setPosition(s.x, s.y, s.z));
        extra(sparks, 'glint', n, s.glint ? 1 : 0);
        sparks.setColorAt(n++, color.setHSL(((s.hue % 1) + 1) % 1, 0.95, 0.68));
      }
      fresh(sparks, 'glint', n);

      place.update(dt);
      // A breath of movement, so that the world has depth; too small to disturb the aim.
      shake = Math.max(0, shake - dt * 2.5);
      const jolt = shake * shake * 0.16;
      camera.position.set(Math.sin(state.time * 0.23) * 0.22 + Math.sin(state.time * 71) * jolt, CAMERA.y + Math.sin(state.time * 0.31) * 0.06 + Math.sin(state.time * 83) * jolt, away);
      camera.lookAt(0, CAMERA.look, 0);
      renderer.render(scene, camera);
    },
  };
}
