import * as THREE from 'three';
import { createRng } from '../rng.ts';
import type { Sky } from './contract.ts';
import { U } from './materials.ts';

interface Mood { top: THREE.Color; low: THREE.Color; key: THREE.Color; power: number; above: THREE.Color; below: THREE.Color; fill: number; lamps: number; stars: number }
const mood = (top: string, low: string, key: string, power: number, above: string, below: string, fill: number, lamps: number, stars: number): Mood =>
  ({ top: new THREE.Color(top), low: new THREE.Color(low), key: new THREE.Color(key), power, above: new THREE.Color(above), below: new THREE.Color(below), fill, lamps, stars });
const NIGHT = mood('#141a4f', '#4a4f9e', '#a9bcff', 1.5, '#8b9dff', '#4d4583', 1.45, 1, 1);
const DAY = mood('#3d9bf0', '#c4ecff', '#fff0cf', 2.8, '#e2f1ff', '#d9c3ac', 2.0, 0.22, 0);
const CAVE = mood('#0d0b24', '#1d1838', '#8f8cff', 0.5, '#8d86dd', '#4a3a6e', 0.95, 1.1, 0);
/** Through the day; between two of them everything blends. */
const DAYTIME: [number, Mood][] = [
  [0, NIGHT], [0.19, NIGHT],
  [0.225, mood('#3b3f94', '#ff9d8c', '#ffb59a', 0.25, '#b7a3f0', '#7a5a80', 1.5, 0.9, 0.5)],
  [0.27, mood('#5f9be6', '#ffd3a3', '#ffc890', 2.1, '#ffe0cf', '#a98888', 1.55, 0.5, 0)],
  [0.36, DAY], [0.64, DAY],
  [0.74, mood('#5a62c4', '#ffb36b', '#ffb877', 2.6, '#ffd9cc', '#b98fb0', 1.8, 0.7, 0)],
  [0.785, mood('#343a90', '#ff8a86', '#ff9f80', 0.25, '#b99af0', '#6d5384', 1.45, 0.95, 0.4)],
  [0.83, NIGHT], [1, NIGHT],
];
const COLORS = ['top', 'low', 'key', 'above', 'below'] as const;
const NUMBERS = ['power', 'fill', 'lamps', 'stars'] as const;
function blend(out: Mood, a: Mood, b: Mood, k: number): void {
  for (const c of COLORS) out[c].lerpColors(a[c], b[c], k);
  for (const n of NUMBERS) out[n] = a[n] + (b[n] - a[n]) * k;
}

const right = new THREE.Vector3(), up = new THREE.Vector3(), toLight = new THREE.Vector3(), at = new THREE.Vector3(), basis = new THREE.Matrix4();
const ORIGIN = new THREE.Vector3(), Y = new THREE.Vector3(0, 1, 0);

export interface StageSky extends Sky { shadows(on: boolean, fine: boolean): void; readonly center: THREE.Vector3; dispose(): void }

export function createSky(scene: THREE.Scene, camera: THREE.PerspectiveCamera): StageSky {
  const object = new THREE.Group(), now = mood('#000000', '#000000', '#000000', 0, '#000000', '#000000', 0, 0, 0);
  const light = new THREE.DirectionalLight(0xffffff, 1), fill = new THREE.HemisphereLight(0xffffff, 0xffffff, 1);
  const fog = scene.fog = new THREE.Fog(0xffffff, 50, 200);
  light.castShadow = true;
  light.shadow.mapSize.set(2048, 2048);
  light.shadow.bias = -0.0004;
  light.shadow.normalBias = 0.035;
  light.shadow.radius = 2.5;
  light.shadow.intensity = 0.82;

  // One big box round the camera: gradient, a round sun that smiles, a moon asleep, round stars.
  const sun = new THREE.Vector3(), moon = new THREE.Vector3(), uCave = { value: 0 };
  const dome = new THREE.Mesh(new THREE.BoxGeometry(2, 2, 2), new THREE.ShaderMaterial({
    side: THREE.BackSide, depthWrite: false, depthTest: false, fog: false, toneMapped: false,
    uniforms: { uTop: { value: now.top }, uLow: { value: now.low }, uKey: { value: now.key }, uSun: { value: sun }, uMoon: { value: moon }, uStars: { value: 0 }, uCave, uTime: U.uTime },
    vertexShader: 'varying vec3 vDir; void main() { vDir = position; gl_Position = (projectionMatrix * vec4(mat3(viewMatrix) * position, 1.0)).xyww; }',
    fragmentShader: /* glsl */`
      varying vec3 vDir;
      uniform vec3 uTop, uLow, uKey, uSun, uMoon; uniform float uStars, uCave, uTime;
      vec2 disc(vec3 d, vec3 c) { vec3 r = normalize(cross(vec3(0.0, 1.0, 0.0), c)); vec3 u = cross(c, r); float f = dot(d, c); return f > 0.0 ? vec2(dot(d, r), dot(d, u)) / f : vec2(9.0); }
      float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
      float in_(float d) { return 1.0 - smoothstep(-0.0016, 0.0016, d); }
      // part of a circle's line, below (side = 1) or above (-1) the height y0
      float arc(vec2 p, float r, float w, float y0, float side) { return in_(max(abs(length(p) - r) - w, side * (p.y - y0))); }
      void main() {
        vec3 d = normalize(vDir);
        vec3 c = mix(uLow, uTop, pow(clamp(d.y * 1.15 + 0.06, 0.0, 1.0), 0.62));
        c = mix(c, uLow * 0.93, smoothstep(0.0, -0.5, d.y));
        vec2 grid = vec2(atan(d.x, d.z) * 26.0, d.y * 34.0), cell = floor(grid);
        float r = hash(cell); vec2 in01 = abs(fract(grid) - 0.5);
        float star = step(0.93, r) * (1.0 - smoothstep(0.5, 1.0, length(in01) / (0.09 + 0.12 * hash(cell + 7.0)))) * step(0.04, d.y);
        c += star * uStars * (0.7 + 0.3 * sin(uTime * (1.0 + r * 3.0) + r * 90.0)) * vec3(1.0, 0.95, 0.8);
        vec2 s = disc(d, uSun); float sr = length(s), up = smoothstep(-0.2, -0.08, uSun.y);
        c += uKey * 0.42 * exp(-sr * 5.0) * up;
        // twelve fat rays that turn slowly, a warm face, eyes, cheeks and a smile
        float a = atan(s.y, s.x) + uTime * 0.06, k = 6.2832 / 12.0; a -= k * floor(a / k + 0.5);
        vec2 ray = sr * vec2(cos(a), sin(a)) - vec2(0.142, 0.0);
        c = mix(c, vec3(1.0, 0.72, 0.2), up * in_(length(vec2(max(abs(ray.x) - 0.014, 0.0), ray.y)) - 0.012));
        c = mix(c, mix(vec3(1.0, 0.66, 0.14), vec3(1.0, 0.86, 0.32), smoothstep(-0.09, 0.05, s.y)), up * in_(sr - 0.105));
        vec2 e = vec2(abs(s.x), s.y);
        c = mix(c, vec3(1.0, 0.42, 0.3), up * 0.7 * in_(length(e - vec2(0.062, -0.018)) - 0.017));
        c = mix(c, vec3(0.32, 0.1, 0.16), up * max(in_(length((e - vec2(0.034, 0.02)) * vec2(1.0, 0.75)) - 0.0105), arc(s - vec2(0.0, -0.008), 0.034, 0.0042, -0.012, 1.0)));
        vec2 m = disc(d, uMoon); float mr = length(m), night = smoothstep(-0.2, -0.08, uMoon.y);
        c += vec3(0.35, 0.42, 0.75) * exp(-mr * 7.0) * uStars * 0.6;
        vec3 face = mix(vec3(0.72, 0.76, 1.0), vec3(1.0, 0.97, 0.88), smoothstep(0.03, 0.055, length(m - vec2(-0.075, 0.02)) - 0.03));
        face = mix(face, vec3(1.0, 0.68, 0.76), 0.6 * in_(length(vec2(abs(m.x) - 0.05, m.y + 0.018)) - 0.014));
        // closed eyes and a small smile: it is asleep
        face = mix(face, vec3(0.3, 0.27, 0.52), max(arc(vec2(abs(m.x) - 0.03, m.y - 0.016), 0.013, 0.0034, -0.001, 1.0), arc(m - vec2(0.0, -0.016), 0.018, 0.0034, -0.006, 1.0)));
        c = mix(c, face, in_(mr - 0.088) * night);
        c = mix(c, uLow * (0.75 + 0.35 * d.y), uCave);
        gl_FragColor = vec4(c, 1.0);
        #include <colorspace_fragment>
      }`,
  }));
  dome.frustumCulled = false;
  dome.renderOrder = -10;

  // Clouds ring the level far out, so none can ever come between the camera and the children.
  // They leave a gap at the back, where the sun and the moon show their faces.
  const rng = createRng(12), cloudMat = new THREE.MeshLambertMaterial({ fog: false }), puffs: { a: number; r: number; y: number; dx: number; dy: number; dz: number; w: number; h: number; d: number }[] = [];
  for (let i = 0; i < 22; i++) {
    const a = Math.PI + 0.5 + (i / 21) * (Math.PI * 2 - 1), r = 120 + rng() * 60, y = 4 + rng() * 52, size = 0.8 + rng() * 0.9, flip = rng() < 0.5 ? -1 : 1;
    // a row of round puffs on a common floor, the biggest near the middle
    for (const [dx, dy, w] of [[-8.5, 0, 6], [-4, 1.4, 9], [1.5, 2.6, 11.5], [6.5, 0.9, 8], [10.5, -0.2, 5]]) puffs.push({ a, r, y, dx: dx * size * flip, dy: dy * size, dz: (rng() - 0.5) * 2 * size, w: w * size, h: w * 0.86 * size, d: w * 0.9 * size });
  }
  const clouds = new THREE.InstancedMesh(new THREE.SphereGeometry(0.5, 16, 10), cloudMat, puffs.length);
  clouds.frustumCulled = false;
  object.add(light, light.target, fill, dome, clouds);
  scene.add(object);

  const center = new THREE.Vector3(), turn = new THREE.Quaternion(), m = new THREE.Matrix4(), size = new THREE.Vector3();
  let time = 0.42, cave = 0, radius = 20, mapSize = 2048;

  function apply(): void {
    const i = Math.max(1, DAYTIME.findIndex(([t]) => t >= time)), [t0, a] = DAYTIME[i - 1], [t1, b] = DAYTIME[i];
    blend(now, a, b, (time - t0) / (t1 - t0));
    blend(now, now, CAVE, cave);
    light.color.copy(now.key); light.intensity = now.power;
    fill.color.copy(now.above); fill.groundColor.copy(now.below); fill.intensity = now.fill;
    fog.color.copy(now.low);
    U.uLampGain.value = now.lamps;
    (dome.material as THREE.ShaderMaterial).uniforms.uStars.value = now.stars;
    uCave.value = cave;
    clouds.visible = cave < 0.5;
    cloudMat.emissive.copy(now.low).multiplyScalar(0.42);
    const angle = (time - 0.25) * Math.PI * 2;
    // a low arc, as in a picture book: our cameras look down and would never see a sun overhead
    sun.set(Math.cos(angle) * 0.5, Math.sin(angle) * 0.16 - 0.1, -1).normalize();
    moon.set(-Math.cos(angle) * 0.5, -Math.sin(angle) * 0.19 - 0.1, -1).normalize();
    // The shadows come from the same side as the sun or the moon, but always from the front and never too long.
    const day = time > 0.22 && time < 0.79, side = Math.cos(angle) * (day ? 1 : -1);
    toLight.set(side * 0.75 + 0.18, 0.62 + 0.42 * Math.abs(Math.sin(angle)), 0.85).normalize();
    aim();
  }
  /** The shadow map follows the action in whole texels, or its edges would crawl. */
  function aim(): void {
    const c = light.shadow.camera, texel = (radius * 2) / mapSize;
    basis.lookAt(toLight, ORIGIN, Y);
    right.setFromMatrixColumn(basis, 0); up.setFromMatrixColumn(basis, 1);
    at.copy(center);
    const r = at.dot(right), u = at.dot(up);
    at.addScaledVector(right, Math.round(r / texel) * texel - r).addScaledVector(up, Math.round(u / texel) * texel - u);
    light.target.position.copy(at);
    light.position.copy(at).addScaledVector(toLight, radius + 45);
    if (c.right !== radius) {
      c.left = c.bottom = -radius; c.right = c.top = radius; c.near = 1; c.far = radius * 2 + 90;
      c.updateProjectionMatrix();
    }
  }
  function drift(): void {
    puffs.forEach((p, i) => {
      const a = p.a + 0.08 * Math.sin(U.uTime.value * 0.03 + p.r), s = Math.sin(a), c = Math.cos(a);
      turn.setFromAxisAngle(Y, a);
      m.compose(at.set(center.x + s * p.r + c * p.dx + s * p.dz, p.y + p.dy, center.z + c * p.r - s * p.dx + c * p.dz), turn, size.set(p.w, p.h, p.d));
      clouds.setMatrixAt(i, m);
    });
    clouds.instanceMatrix.needsUpdate = true;
  }
  apply(); drift();
  return {
    object, center,
    setTime(t) { if (Number.isFinite(t) && t !== time) { time = ((t % 1) + 1) % 1; apply(); } },
    setCave(amount) { const c = Math.min(1, Math.max(0, amount || 0)); if (c !== cave) { cave = c; apply(); } },
    focus(x, y, z, r) {
      if (!Number.isFinite(x + y + z + r)) return;
      center.set(x, y, z);
      radius = Math.max(4, Math.ceil(r)); // whole units: a radius that breathes would shimmer
      aim();
    },
    update(dt) {
      if (Number.isFinite(dt)) U.uTime.value += dt;
      const d = camera.position.distanceTo(center);
      fog.near = Math.max(40, d * 1.4) * (1 - cave * 0.45); fog.far = fog.near + 130 - cave * 80;
      if (clouds.visible) drift();
    },
    shadows(on, fine) {
      light.castShadow = on;
      const want = fine ? 2048 : 1024;
      if (want === mapSize) return;
      mapSize = want;
      light.shadow.mapSize.set(want, want);
      light.shadow.map?.dispose(); light.shadow.map = null;
      aim();
    },
    dispose() { dome.geometry.dispose(); (dome.material as THREE.Material).dispose(); clouds.geometry.dispose(); cloudMat.dispose(); clouds.dispose(); light.dispose(); object.removeFromParent(); },
  };
}
