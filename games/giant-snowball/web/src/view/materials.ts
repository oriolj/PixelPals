/** Shared uniforms and the handful of materials everything uses. */
import * as THREE from 'three';
import { BEND_GLSL, CLEAR_S, LANTERN_STEP } from './bend.ts';

export const U = {
  uTime: { value: 0 },
  uSunView: { value: new THREE.Vector3(0, 0, -1) },
  uSunDir: { value: new THREE.Vector3(0, 1, 0) },
  uGlow: { value: new THREE.Vector3(1, 1, 1) },
  uRim: { value: new THREE.Color() },
  uLantern: { value: 0 },
  /** soft light from behind the camera, on everything but the snow field: faces and colours stay readable */
  uFill: { value: new THREE.Color() },
};

/** Fog that warms up towards the sun; identical to the sky's horizon glow. */
const FOG = /* glsl */`
#ifdef USE_FOG
  float fogFactor = smoothstep(fogNear, fogFar, vFogDepth);
  float sunAmount = pow(max(dot(normalize(-vViewPosition), uSunView), 0.0), 5.0);
  gl_FragColor.rgb = mix(gl_FragColor.rgb, mix(fogColor, uGlow, sunAmount * 0.75), fogFactor);
#endif
`;

type Shader = { uniforms: Record<string, unknown>; vertexShader: string; fragmentShader: string };

function common(sh: Shader, rim: number, fill = 1) {
  sh.uniforms.uSunView = U.uSunView;
  sh.uniforms.uGlow = U.uGlow;
  sh.uniforms.uRim = U.uRim;
  sh.uniforms.uFill = U.uFill;
  sh.fragmentShader = sh.fragmentShader
    .replace('#include <common>', '#include <common>\nuniform vec3 uSunView; uniform vec3 uGlow; uniform vec3 uRim; uniform vec3 uFill;')
    .replace('#include <fog_fragment>', FOG);
  if (rim > 0) {
    sh.fragmentShader = sh.fragmentShader.replace('#include <opaque_fragment>', /* glsl */`
      float rimF = pow(1.0 - max(dot(normal, normalize(vViewPosition)), 0.0), 3.0);
      outgoingLight += uRim * rimF * ${rim.toFixed(2)} * (0.35 + 0.65 * max(dot(normal, (viewMatrix * vec4(0.0, 1.0, 0.0, 0.0)).xyz), 0.0));
      outgoingLight += diffuseColor.rgb * uFill * ${fill.toFixed(2)} * (0.4 + 0.6 * max(dot(normal, normalize(vViewPosition)), 0.0));
      #include <opaque_fragment>`);
  }
}

function solid(rim: number, opts: THREE.MeshLambertMaterialParameters = {}) {
  const mat = new THREE.MeshLambertMaterial({ vertexColors: true, ...opts });
  mat.onBeforeCompile = (sh) => common(sh as unknown as Shader, rim);
  mat.customProgramCacheKey = () => `solid${rim}`;
  return mat;
}

/** Unlit colours: lamps, rings, stars, sparks. */
function glowing(opts: THREE.MeshBasicMaterialParameters = {}) {
  const mat = new THREE.MeshBasicMaterial({ vertexColors: true, toneMapped: false, ...opts });
  mat.onBeforeCompile = (sh) => {
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vViewPosition;')
      .replace('#include <fog_vertex>', '#include <fog_vertex>\nvViewPosition = -mvPosition.xyz;');
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vViewPosition;');
    common(sh as unknown as Shader, 0);
  };
  mat.customProgramCacheKey = () => 'glowing';
  return mat;
}

/**
 * Flat colour, drawn only where something hides the mesh. Must run after the world (order 0) and
 * before the kids themselves (order 2). The depth is pulled 1.5 m closer, so the snow under the
 * runners or a treasure in the kid's lap does not count as hiding.
 */
export function silhouette(color: string, grow: number): THREE.MeshBasicMaterial {
  const mat = new THREE.MeshBasicMaterial({ color, fog: false, toneMapped: false, depthWrite: false, depthFunc: THREE.GreaterDepth });
  mat.onBeforeCompile = (sh) => {
    sh.vertexShader = sh.vertexShader
      .replace('#include <begin_vertex>', `vec3 transformed = position + normal * ${grow.toFixed(3)};`)
      .replace('#include <project_vertex>', /* glsl */`#include <project_vertex>
        vec4 pulled = projectionMatrix * vec4(mvPosition.xyz * (1.0 - 1.5 / max(2.0, -mvPosition.z)), 1.0);
        gl_Position.z = pulled.z / pulled.w * gl_Position.w;`);
  };
  mat.customProgramCacheKey = () => `silhouette${grow}`;
  return mat;
}

export const TRAIL_N = 1024;
export const TRAIL_STEP = 0.25;

export interface Materials {
  solid: THREE.MeshLambertMaterial;
  soft: THREE.MeshLambertMaterial;    // snow things: weak rim
  ice: THREE.MeshLambertMaterial;
  ghost: THREE.MeshLambertMaterial;
  glow: THREE.MeshBasicMaterial;
  snow: THREE.MeshLambertMaterial;
  all: THREE.Material[];
}

export function createMaterials(trail: THREE.DataTexture, rowS: { value: number }): Materials {
  const snow = new THREE.MeshLambertMaterial({ color: 0xffffff });
  snow.onBeforeCompile = (shader) => {
    const sh = shader as unknown as Shader;
    sh.uniforms.uRowS = rowS;
    sh.uniforms.uTrail = { value: trail };
    sh.uniforms.uTime = U.uTime;
    sh.uniforms.uLantern = U.uLantern;
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', `#include <common>\nuniform float uRowS; varying vec2 vSX; varying vec3 vNW;\n${BEND_GLSL}`)
      .replace('#include <beginnormal_vertex>', /* glsl */`
        float hs = uRowS + position.z; float hx = position.x;
        vec3 hp = hill(hs, hx);
        vec3 ha = hill(hs + 0.4, hx) - hp;
        vec3 hb = hill(hs, hx + 0.4) - hp;
        vec3 objectNormal = normalize(cross(hb, ha));
        vSX = vec2(hs, hx); vNW = objectNormal;`)
      .replace('#include <begin_vertex>', 'vec3 transformed = hp;');
    common(sh, 0.12, 0);
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', /* glsl */`#include <common>
        varying vec2 vSX; varying vec3 vNW;
        uniform highp sampler2D uTrail; uniform float uTime; uniform float uLantern;
        ${BEND_GLSL}
        float h21(vec2 p){ vec3 q = fract(vec3(p.xyx) * 0.1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
        float vnoise(vec2 p){ vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
          return mix(mix(h21(i), h21(i + vec2(1, 0)), f.x), mix(h21(i + vec2(0, 1)), h21(i + vec2(1, 1)), f.x), f.y); }
        // x centre, half width, depth of one track at s (0 depth when that texel belongs to another lap)
        vec3 track(float s, int row){
          float t = s / ${TRAIL_STEP.toFixed(3)}; float i = floor(t); float f = t - i;
          vec4 a = texelFetch(uTrail, ivec2(int(mod(i, ${TRAIL_N.toFixed(1)})), row), 0);
          vec4 b = texelFetch(uTrail, ivec2(int(mod(i + 1.0, ${TRAIL_N.toFixed(1)})), row), 0);
          if (abs(a.w - i) > 0.5 || abs(b.w - i - 1.0) > 0.5) return vec3(0.0);
          return mix(a.xyz, b.xyz, f);
        }`)
      .replace('#include <normal_fragment_begin>', /* glsl */`
        #include <normal_fragment_begin>
        float sw = 0.0;
        {
          float near1 = 1.0 - smoothstep(12.0, 55.0, vViewPosition.z);
          float e = edgeAt(vSX.x);
          float inside = 1.0 - smoothstep(e - 1.6, e - 0.4, abs(vSX.y));
          vec3 alb = mix(vec3(0.80, 0.865, 0.985), vec3(0.90, 0.925, 0.98), inside);
          float big = vnoise(vSX * vec2(0.09, 0.13));
          alb *= 0.93 + 0.10 * big;
          vec2 slope = vec2(0.0); // dh/ds, dh/dx
          // soft wind-blown lumps outside, groomed corduroy inside
          vec2 q = vSX * vec2(0.55, 0.75);
          float n0 = vnoise(q), ns = vnoise(q + vec2(0.12, 0.0)), nx = vnoise(q + vec2(0.0, 0.12));
          slope += vec2(ns - n0, nx - n0) * mix(1.9, 0.65, inside) * (0.35 + 0.65 * near1);
          float cord = sin(vSX.y * 13.0);
          float cf = inside * (1.0 - smoothstep(0.7, 1.6, fwidth(vSX.y * 13.0))) * smoothstep(-24.0, -16.0, vSX.x) * (1.0 - smoothstep(${(CLEAR_S - 24).toFixed(1)}, ${(CLEAR_S - 15).toFixed(1)}, vSX.x));
          slope.y += cos(vSX.y * 13.0) * 0.16 * cf;
          alb *= 1.0 + 0.018 * cord * cf;
          // tracks
          if (abs(vSX.y) < 30.0) {
            vec3 t = track(vSX.x, 0);
            if (t.z > 0.0) {
              float d = (vSX.y - t.x) / max(t.y, 0.05);
              float a = abs(d);
              float bowl = 1.0 - smoothstep(0.75, 1.0, a);
              float lip = smoothstep(0.85, 1.05, a) * (1.0 - smoothstep(1.05, 1.45, a));
              slope.y += t.z * sign(d) * (1.35 * smoothstep(0.35, 0.95, a) * (1.0 - smoothstep(0.95, 1.05, a)) - 0.9 * smoothstep(1.1, 1.2, a) * (1.0 - smoothstep(1.2, 1.5, a)));
              float dent = vnoise(vSX * vec2(2.6, 2.6) + 7.0);
              slope.x += t.z * bowl * (vnoise(vSX * 2.6 + vec2(7.25, 7.0)) - dent) * 2.4;
              alb = mix(alb, alb * vec3(0.70, 0.80, 0.965), bowl * t.z * (0.75 + 0.35 * dent));
              alb = mix(alb, vec3(0.985), lip * t.z * 0.8);
              sw = bowl;
            }
            for (int k = 1; k < 3; k++) {
              vec3 r = track(vSX.x, k);
              if (r.z > 0.0) {
                float d = abs(vSX.y - r.x) - 0.42;
                float line = 1.0 - smoothstep(0.09, 0.17, abs(d));
                slope.y += r.z * line * sign(d) * -0.5;
                alb = mix(alb, alb * vec3(0.66, 0.77, 0.95), line * r.z * 0.8);
              }
            }
          }
          diffuseColor.rgb = alb;
          vec3 nw = normalize(normalize(vNW) + vec3(-slope.y, 0.0, slope.x));
          normal = normalize((viewMatrix * vec4(nw, 0.0)).xyz);
        }`)
      .replace('#include <opaque_fragment>', /* glsl */`
        {
          // glitter
          vec2 g = vSX * 5.0; vec2 gi = floor(g);
          float hh = h21(gi);
          if (hh > 0.955) {
            vec2 gf = fract(g) - 0.5;
            float tw = pow(max(0.0, sin(hh * 900.0 + vViewPosition.x * 1.3 + vViewPosition.z * 0.9 + uTime * 1.6)), 10.0);
            float keep = 1.0 - smoothstep(14.0, 46.0, vViewPosition.z);
            outgoingLight += vec3(1.0, 0.98, 0.92) * tw * keep * smoothstep(0.24, 0.0, length(gf)) * 0.9;
          }
          // pools of lantern light
          if (uLantern > 0.01) {
            float side = vSX.y < 0.0 ? 0.0 : ${(LANTERN_STEP / 2).toFixed(1)};
            float ls = mod(vSX.x + side + ${(LANTERN_STEP / 2).toFixed(1)}, ${LANTERN_STEP.toFixed(1)}) - ${(LANTERN_STEP / 2).toFixed(1)};
            float d = length(vec2(ls, abs(vSX.y) - edgeAt(vSX.x) - 0.3));
            float pool = exp(-d * d * 0.045) * smoothstep(-26.0, -18.0, vSX.x);
            outgoingLight += diffuseColor.rgb * vec3(1.0, 0.55, 0.18) * pool * uLantern * 0.8;
            float home = length(vSX - vec2(${(CLEAR_S + 2).toFixed(1)}, 0.0));
            outgoingLight += diffuseColor.rgb * vec3(1.0, 0.6, 0.28) * exp(-home * home * 0.008) * uLantern * 0.42;
          }
        }
      #include <opaque_fragment>`);
  };
  snow.customProgramCacheKey = () => 'snow';

  const out = {
    solid: solid(0.55),
    soft: solid(0.22),
    ice: solid(0.9, { emissive: 0x2a6fa8, emissiveIntensity: 0.35 }),
    ghost: solid(0.5, { transparent: true, opacity: 0.88, emissive: 0xffffff, emissiveIntensity: 0.06 }),
    glow: glowing(),
    snow,
  };
  return { ...out, all: Object.values(out) };
}
