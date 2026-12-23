/** The mountain itself: snow, tracks, sky, peaks, clouds, falling flakes, light. */
import * as THREE from 'three';
import { cloudGeometry } from './models.ts';
import { createMaterials, TRAIL_N, TRAIL_STEP, U, type Materials } from './materials.ts';
import { MoodMixer, setSRGB } from './moods.ts';

const ROW = 1.6;
const ROWS = 156;

/** Three tracks (ball, two sleds) in a ring buffer texture, read by the snow shader. */
class Trails {
  private data = new Float32Array(TRAIL_N * 3 * 4).fill(-9999);
  readonly tex = new THREE.DataTexture(this.data, TRAIL_N, 3, THREE.RGBAFormat, THREE.FloatType);
  private last = [NaN, NaN, NaN];
  constructor() { this.tex.needsUpdate = true; }

  clear() { this.data.fill(-9999); this.last.fill(NaN); this.tex.needsUpdate = true; }

  write(row: number, s: number, x: number, half: number, depth: number) {
    const at = Math.floor(s / TRAIL_STEP);
    let from = Math.floor(this.last[row] / TRAIL_STEP) + 1;
    if (!(from <= at) || at - from > 60) from = at;
    // also one ahead, so the interpolated pair under the contact point exists
    for (let i = from; i <= at + 1; i++) {
      const k = (row * TRAIL_N + (((i % TRAIL_N) + TRAIL_N) % TRAIL_N)) * 4;
      this.data[k] = x; this.data[k + 1] = half; this.data[k + 2] = i > at ? 0 : depth; this.data[k + 3] = i;
    }
    this.last[row] = s;
    this.tex.needsUpdate = true;
  }
}

const SKY_FRAG = /* glsl */`
varying vec3 vDir;
uniform vec3 uTop, uMid, uFog, uGlow, uSunDir; uniform float uStars, uAurora, uDisc, uTime;
float h31(vec3 p){ p = fract(p * 0.1031); p += dot(p, p.zyx + 31.32); return fract((p.x + p.y) * p.z); }
void main(){
  vec3 d = normalize(vDir);
  float h = max(d.y, 0.0);
  float sd = max(dot(d, uSunDir), 0.0);
  vec3 col = mix(uFog, uMid, smoothstep(0.0, 0.17, h));
  col = mix(col, uTop, smoothstep(0.08, 0.62, h));
  col = mix(col, uGlow, pow(sd, 5.0) * 0.75 * (1.0 - smoothstep(0.0, 0.4, h)));
  col = mix(col, vec3(1.0, 0.97, 0.88), uDisc * (0.45 * pow(sd, 90.0) + smoothstep(0.9981, 0.9984, sd)) * step(0.0, d.y + 0.02));
  if (uStars > 0.01) {
    vec3 g = d * 95.0; vec3 i = floor(g); float r = h31(i);
    if (r > 0.988) { float tw = 0.6 + 0.4 * sin(uTime * 2.0 + r * 4000.0); col += uStars * tw * smoothstep(0.45, 0.05, length(fract(g) - 0.5)) * smoothstep(0.05, 0.25, h) * vec3(0.95, 0.95, 1.0); }
  }
  if (uAurora > 0.01) {
    float a = atan(d.x, -d.z);
    float w = 0.0;
    for (int k = 0; k < 2; k++) {
      float f = float(k);
      float base = 0.17 + 0.09 * f + 0.055 * sin(a * (2.3 + f) + uTime * 0.13 + f * 2.0) + 0.02 * sin(a * 7.0 - uTime * 0.2);
      float up = (h - base) / (0.24 + 0.05 * f);
      float ray = 0.72 + 0.28 * sin(a * 34.0 + 5.0 * sin(a * 6.0 + uTime * 0.25));
      w += smoothstep(-0.05, 0.06, up) * pow(max(0.0, 1.0 - max(up, 0.0)), 2.2) * ray * (0.75 - 0.25 * f);
    }
    vec3 au = mix(vec3(0.25, 0.95, 0.65), vec3(0.65, 0.4, 0.95), smoothstep(0.2, 0.42, h));
    col += au * w * uAurora * 0.55;
  }
  gl_FragColor = vec4(col, 1.0);
}`;

function peaksGeometry(): THREE.BufferGeometry {
  const pos: number[] = [], info: number[] = [], nor: number[] = [], idx: number[] = [];
  const noise = (a: number, k: number) =>
    (1 - Math.abs(Math.sin(a * 4.3 + k * 2.3))) * 0.55 + (1 - Math.abs(Math.sin(a * 11.7 + k * 5.1))) * 0.3 + (1 - Math.abs(Math.sin(a * 27.3 + k))) * 0.15;
  const layers = [ // distance, foot, low, high, haze
    [880, -90, 8, 104, 0.36], [620, -90, -14, 52, 0.2], [420, -80, -46, 4, 0.1],
  ];
  const a0 = new THREE.Vector3(), b0 = new THREE.Vector3(), n = new THREE.Vector3();
  layers.forEach(([dist, foot, low, high, haze], k) => {
    const cols = 190, rows = 5;
    const grid: THREE.Vector3[][] = [];
    for (let r = 0; r <= rows; r++) {
      const line: THREE.Vector3[] = [];
      for (let c = 0; c <= cols; c++) {
        const a = -2.1 + (c / cols) * 4.2 + (r % 2 ? 0.5 / cols * 4.2 : 0);
        const top = low + (high - low) * noise(a, k + 1);
        const t = r / rows;
        const wob = Math.sin(c * 12.9 + r * 78.2 + k) * 0.5 + Math.sin(c * 4.7 + r * 2.1) * 0.5;
        const y = foot + (top - foot) * (t + (r > 0 && r < rows ? wob * 0.06 : 0));
        const R = dist + (t - 1) * dist * 0.2 + (r > 0 && r < rows ? wob * dist * 0.045 : 0);
        line.push(new THREE.Vector3(Math.sin(a) * R, y, -Math.cos(a) * R));
      }
      grid.push(line);
    }
    const tri = (p: THREE.Vector3, q: THREE.Vector3, r: THREE.Vector3) => {
      n.crossVectors(a0.subVectors(q, p), b0.subVectors(r, p)).normalize();
      for (const v of [p, q, r]) {
        idx.push(pos.length / 3);
        pos.push(v.x, v.y, v.z); nor.push(n.x, n.y, n.z);
        info.push(haze, k);
      }
    };
    for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) {
      const p = grid[r][c], q = grid[r][c + 1], s = grid[r + 1][c], t = grid[r + 1][c + 1];
      if ((r + c) % 2) { tri(p, q, t); tri(p, t, s); } else { tri(p, q, s); tri(q, t, s); }
    }
  });
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  g.setAttribute('info', new THREE.Float32BufferAttribute(info, 2));
  g.setIndex(idx);
  return g;
}

const right = new THREE.Vector3();
const up = new THREE.Vector3();

export class Stage {
  readonly scene = new THREE.Scene();
  readonly mats: Materials;
  readonly mood = new MoodMixer();
  readonly trails = new Trails();
  readonly sun = new THREE.DirectionalLight(0xffffff, 2);
  private hemi = new THREE.HemisphereLight(0xffffff, 0xffffff, 1);
  private rowS = { value: 0 };
  private skyMat: THREE.ShaderMaterial;
  private far = new THREE.Group();
  private flakeMat: THREE.ShaderMaterial;
  private fog = new THREE.Fog(0xffffff, 50, 220);
  /** extra light from fireworks, decays */
  flash = 0;
  private own: { dispose(): void }[] = [];

  constructor() {
    this.scene.fog = this.fog;
    this.mats = createMaterials(this.trails.tex, this.rowS);

    // ---- snow
    const xs: number[] = [];
    for (let x = 0; x < 14; x += 1) xs.push(x);
    for (let x = 14, d = 1.3; x < 112; x += d, d *= 1.17) xs.push(x);
    const all = [...xs.slice(1).reverse().map((x) => -x), ...xs];
    const W = all.length;
    const pos = new Float32Array(W * (ROWS + 1) * 3);
    const nor = new Float32Array(W * (ROWS + 1) * 3);
    const idx: number[] = [];
    for (let r = 0; r <= ROWS; r++) for (let c = 0; c < W; c++) {
      const i = r * W + c;
      pos[i * 3] = all[c]; pos[i * 3 + 2] = r * ROW; nor[i * 3 + 1] = 1;
      if (r < ROWS && c < W - 1) idx.push(i, i + 1, i + W, i + 1, i + W + 1, i + W);
    }
    const sg = new THREE.BufferGeometry();
    sg.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    sg.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
    sg.setIndex(idx);
    const snow = new THREE.Mesh(sg, this.mats.snow);
    snow.frustumCulled = false;
    snow.receiveShadow = true;
    this.scene.add(snow);

    // ---- sky, drawn after everything solid at the far plane
    const m = this.mood.now;
    this.skyMat = new THREE.ShaderMaterial({
      side: THREE.BackSide, depthWrite: false, toneMapped: false,
      uniforms: {
        uTop: { value: m.top }, uMid: { value: m.mid }, uFog: { value: m.fog }, uGlow: { value: m.glow }, uSunDir: { value: m.discDir },
        uStars: { value: 0 }, uAurora: { value: 0 }, uDisc: { value: 1 }, uTime: U.uTime,
      },
      vertexShader: 'varying vec3 vDir; void main(){ vDir = position; vec4 p = projectionMatrix * mat4(mat3(viewMatrix)) * vec4(position, 1.0); gl_Position = p.xyww; }',
      fragmentShader: SKY_FRAG,
    });
    const sky = new THREE.Mesh(new THREE.IcosahedronGeometry(10, 3), this.skyMat);
    sky.frustumCulled = false;
    sky.renderOrder = 20;
    this.scene.add(sky);

    // ---- peaks and clouds travel with the camera
    const peakMat = new THREE.ShaderMaterial({
      toneMapped: false,
      uniforms: { uLit: { value: m.peakLit }, uShade: { value: m.peakShade }, uFog: { value: m.fog }, uGlow: { value: m.glow }, uSunDir: { value: m.sunDir }, uDiscDir: { value: m.discDir } },
      vertexShader: /* glsl */`
        attribute vec2 info; varying vec3 vN; varying float vY; varying vec2 vI; varying vec3 vDir;
        void main(){ vN = normal; vY = position.y; vI = info; vDir = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
      fragmentShader: /* glsl */`
        varying vec3 vN; varying float vY; varying vec2 vI; varying vec3 vDir;
        uniform vec3 uLit, uShade, uFog, uGlow, uSunDir, uDiscDir;
        void main(){
          float l = smoothstep(-0.15, 0.75, dot(normalize(vN), uSunDir));
          vec3 c = mix(uShade, uLit, l);
          if (vI.y > 1.5) c = mix(c, uShade * vec3(0.72, 0.86, 0.95), 0.55); // the closest ridge is forest
          float sd = pow(max(dot(normalize(vDir), uDiscDir), 0.0), 5.0);
          vec3 f = mix(uFog, uGlow, sd * 0.75);
          float mist = 1.0 - smoothstep(-60.0, 14.0 + 60.0 * vI.x, vY);
          gl_FragColor = vec4(mix(c, f, clamp(max(vI.x, mist), 0.0, 1.0)), 1.0);
        }`,
    });
    const peaks = new THREE.Mesh(peaksGeometry(), peakMat);
    peaks.frustumCulled = false;
    const cloudMat = new THREE.ShaderMaterial({
      toneMapped: false,
      uniforms: { uA: { value: m.cloud }, uB: { value: m.cloudShade }, uFog: { value: m.fog } },
      vertexShader: 'attribute vec3 color; varying float vT; varying vec3 vN; void main(){ vT = color.r; vN = normal; gl_Position = projectionMatrix * modelViewMatrix * instanceMatrix * vec4(position, 1.0); }',
      fragmentShader: 'varying float vT; varying vec3 vN; uniform vec3 uA, uB, uFog; void main(){ float t = smoothstep(0.1, 0.9, vT * 0.6 + 0.4 * (vN.y * 0.5 + 0.5)); gl_FragColor = vec4(mix(mix(uB, uA, t), uFog, 0.18), 1.0); }',
    });
    const clouds = new THREE.InstancedMesh(cloudGeometry(), cloudMat, 12);
    clouds.frustumCulled = false;
    const cm = new THREE.Matrix4();
    for (let i = 0; i < 12; i++) {
      const a = -1.5 + ((i * 0.27) % 3.0), R = 700 + (i % 3) * 40, s = 17 + ((i * 7) % 5) * 5;
      cm.makeScale(s * 1.5, s, s).setPosition(Math.sin(a) * R, 74 + ((i * 37) % 7) * 27, -Math.cos(a) * R);
      clouds.setMatrixAt(i, cm);
    }
    this.far.add(peaks, clouds);
    this.scene.add(this.far);

    // ---- flakes
    const fp = new Float32Array(420 * 3);
    for (let i = 0; i < fp.length; i++) fp[i] = Math.random();
    const fg = new THREE.BufferGeometry();
    fg.setAttribute('position', new THREE.BufferAttribute(fp, 3));
    this.flakeMat = new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, toneMapped: false,
      uniforms: { uTime: U.uTime, uEye: { value: new THREE.Vector3() }, uPx: { value: 1000 } },
      vertexShader: /* glsl */`
        uniform float uTime, uPx; uniform vec3 uEye; varying float vA;
        void main(){
          vec3 box = vec3(46.0, 22.0, 52.0);
          vec3 p = position * box;
          p.y -= uTime * (1.2 + position.x * 1.1);
          p.x += sin(uTime * 0.7 + position.z * 40.0) * 1.2 + uTime * 0.5;
          vec3 c = uEye + vec3(0.0, -2.0, -26.0);
          p = mod(p - c, box) - box * 0.5 + c;
          vec4 mv = viewMatrix * vec4(p, 1.0);
          vA = smoothstep(2.0, 6.0, -mv.z) * (1.0 - smoothstep(30.0, 50.0, -mv.z));
          gl_PointSize = uPx * (0.05 + 0.05 * position.y) / max(1.0, -mv.z);
          gl_Position = projectionMatrix * mv;
        }`,
      fragmentShader: 'varying float vA; void main(){ float r = length(gl_PointCoord - 0.5); float a = smoothstep(0.5, 0.2, r) * vA * 0.85; if (a < 0.01) discard; gl_FragColor = vec4(1.0, 1.0, 1.0, a); }',
    });
    const flakes = new THREE.Points(fg, this.flakeMat);
    flakes.frustumCulled = false;
    flakes.renderOrder = 6;
    this.scene.add(flakes);

    // ---- light
    this.sun.castShadow = true;
    this.sun.shadow.mapSize.set(2048, 2048);
    this.sun.shadow.bias = -0.0006;
    this.sun.shadow.normalBias = 0.06;
    this.sun.shadow.radius = 2.4;
    this.sun.shadow.camera.near = 1;
    this.sun.shadow.camera.far = 190;
    this.scene.add(this.sun, this.sun.target, this.hemi);
    this.own.push(sg, sky.geometry, this.skyMat, peaks.geometry, peakMat, clouds.geometry, cloudMat, fg, this.flakeMat, this.trails.tex, clouds, this.sun, ...this.mats.all);
    this.setMood(0, 1);
  }

  setMood(i: number, k: number) {
    this.mood.to(i, k);
    const m = this.mood.now;
    setSRGB(this.fog.color, m.fog);
    this.fog.near = m.near; this.fog.far = m.far;
    setSRGB(this.sun.color, m.sun);
    this.sun.intensity = m.sunInt;
    setSRGB(this.hemi.color, m.hemiSky);
    setSRGB(this.hemi.groundColor, m.hemiGround);
    setSRGB(U.uRim.value, m.rim);
    U.uGlow.value.copy(m.glow);
    U.uLantern.value = m.lantern;
    setSRGB(U.uFill.value, m.fill).multiplyScalar(m.fillInt);
    this.skyMat.uniforms.uStars.value = m.stars;
    this.skyMat.uniforms.uAurora.value = m.aurora;
    this.skyMat.uniforms.uDisc.value = m.disc;
  }

  /** After the camera moved. `focus` is what the shadow box (half size `box`) is centred on. */
  update(camera: THREE.PerspectiveCamera, camS: number, focus: THREE.Vector3, box: number, dt: number, height: number) {
    this.rowS.value = Math.floor((camS - 4) / ROW) * ROW;
    this.far.position.copy(camera.position);
    this.far.position.y -= 12;
    this.flakeMat.uniforms.uEye.value.copy(camera.position);
    this.flakeMat.uniforms.uPx.value = height;
    const d = this.mood.now.sunDir;
    U.uSunView.value.copy(this.mood.now.discDir).transformDirection(camera.matrixWorldInverse);
    this.flash = Math.max(0, this.flash - dt * 2.5);
    this.hemi.intensity = this.mood.now.hemiInt + this.flash * 0.5;

    // snapped to its own texels so shadow edges do not crawl
    const c = this.sun.shadow.camera;
    if (Math.abs(c.right - box) > 0.5) {
      c.left = -box; c.right = box; c.top = box; c.bottom = -box;
      c.updateProjectionMatrix();
    }
    right.set(-d.z, 0, d.x).normalize();
    up.crossVectors(d, right).normalize();
    const texel = (2 * box) / this.sun.shadow.mapSize.x;
    const r = Math.round(focus.dot(right) / texel) * texel, u = Math.round(focus.dot(up) / texel) * texel;
    this.sun.target.position.set(0, 0, 0).addScaledVector(right, r).addScaledVector(up, u).addScaledVector(d, focus.dot(d));
    this.sun.position.copy(this.sun.target.position).addScaledVector(d, 95);
  }

  dispose() { for (const o of this.own) o.dispose(); }
}
