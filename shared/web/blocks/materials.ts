/** Materials every part shares: warm lamp light, textured blocks, actors, see-through silhouettes. */
import * as THREE from 'three';
import { tileTexture } from './textures.ts';

export const MAX_GLOWS = 4;
/** One set for the page: the sky writes it, every material reads it. */
export const U = {
  uTime: { value: 0 },
  uLampGain: { value: 0.3 },      // lamps are faint at noon, strong at night and underground
  uGlows: { value: Array.from({ length: MAX_GLOWS }, () => new THREE.Vector4(0, -999, 0, 0)) }, // carried lamps: xyz, strength
};

type Shader = Parameters<THREE.Material['onBeforeCompile']>[0];
interface Patch { key: string; uniforms?: Record<string, { value: unknown }>; vars: string; vertex: string; color?: string; light?: string; frag?: string; normal?: string }

/** Lambert plus lamp light. `vertex` runs after the position is final and must set vLamp and vGlow. */
function lit(mat: THREE.MeshLambertMaterial, p: Patch): THREE.MeshLambertMaterial {
  mat.onBeforeCompile = (sh: Shader) => {
    Object.assign(sh.uniforms, U, p.uniforms);
    const shared = `varying vec3 vWp; varying float vLamp; varying float vGlow; uniform float uTime;\n${p.vars}`;
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', `#include <common>\n${shared}`)
      .replace('#include <project_vertex>', `${p.vertex}
        #include <project_vertex>
        vec4 wp = vec4(transformed, 1.0);
        #ifdef USE_INSTANCING
          wp = instanceMatrix * wp;
        #endif
        vWp = (modelMatrix * wp).xyz;`)
      .replace(/^/, p.key.startsWith('swarm') ? 'attribute vec3 iTiles; attribute vec2 iLight; attribute float aFace;\n' : '');
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', `#include <common>\n${shared}\nuniform float uLampGain; uniform vec4 uGlows[${MAX_GLOWS}];\n${p.frag ?? ''}`)
      .replace('#include <map_fragment>', p.color ?? '')
      .replace('#include <normal_fragment_maps>', p.normal ?? '')
      .replace('#include <emissivemap_fragment>', /* glsl */`
        vec3 flatN = normalize(cross(dFdx(vWp), dFdy(vWp)));
        float lamp = vLamp * uLampGain;
        for (int i = 0; i < ${MAX_GLOWS}; i++) {
          vec3 to = uGlows[i].xyz - vWp; float d = length(to);
          float k = max(0.0, 1.0 - d / ${'9.0'});
          lamp += k * k * uGlows[i].w * uLampGain * (0.35 + 0.65 * max(0.0, dot(to / max(d, 0.01), flatN)));
        }
        totalEmissiveRadiance += diffuseColor.rgb * vec3(1.0, 0.72, 0.38) * min(lamp, 1.15);
        totalEmissiveRadiance += diffuseColor.rgb * vGlow;
        ${p.light ?? ''}`);
  };
  mat.customProgramCacheKey = () => `blocks-${p.key}`;
  return mat;
}

const TILE_VARS = 'varying vec2 vTuv; flat varying float vLayer; varying float vShade;';
const TILE_ATTR = 'attribute vec4 aTile;\n';
const SAMPLE = 'uniform mediump sampler2DArray uTiles;';
/**
 * The rounded edge of a wooden block, as light: near its rim a face leans outwards, so it catches the
 * sun on one side and falls into shade on the other. Softer on top, so a
 * meadow is a meadow and not a chessboard. It fades with distance, where it would only shimmer.
 */
const BEVEL = /* glsl */`
  vec3 px = dFdx(vViewPosition), py = dFdy(vViewPosition);
  vec2 ux = dFdx(vTuv), uy = dFdy(vTuv);
  float turn = ux.x * uy.y - ux.y * uy.x;
  if (abs(turn) > 1e-9) {
    vec3 side = -normalize((px * uy.y - py * ux.y) * sign(turn)), rise = -normalize((py * ux.x - px * uy.x) * sign(turn));
    vec2 lean = smoothstep(vec2(0.41), vec2(0.5), abs(vTuv - 0.5)) * sign(vTuv - 0.5);
    float clear = 1.0 - smoothstep(0.02, 0.09, max(length(ux), length(uy)));
    normal = normalize(normal + (side * lean.x + rise * lean.y) * mix(0.8, 0.38, saturate(inverseTransformDirection(normal, viewMatrix).y)) * clear);
  }`;

let solidMat: THREE.MeshLambertMaterial | null = null;
let clearMat: THREE.MeshLambertMaterial | null = null;
/** Terrain. Shared by every world, so it is never disposed. */
export function blockMaterials(): { solid: THREE.Material; clear: THREE.Material } {
  const uniforms = { uTiles: { value: tileTexture() } };
  const withTile = (m: THREE.MeshLambertMaterial) => {
    const inner = m.onBeforeCompile;
    m.onBeforeCompile = (sh, r) => { inner(sh, r); sh.vertexShader = TILE_ATTR + sh.vertexShader; };
    return m;
  };
  solidMat ??= withTile(lit(new THREE.MeshLambertMaterial(), {
    key: 'solid', uniforms, vars: TILE_VARS, frag: SAMPLE,
    vertex: 'vTuv = uv; vLayer = aTile.x; vShade = aTile.y / 255.0; vLamp = aTile.z / 255.0; vGlow = aTile.w / 255.0 * 0.85;',
    color: 'diffuseColor.rgb *= texture(uTiles, vec3(vTuv, vLayer)).rgb * vShade;', normal: BEVEL,
  }));
  clearMat ??= withTile(lit(new THREE.MeshLambertMaterial({ transparent: true, depthWrite: false }), {
    key: 'clear', uniforms: { uTiles: { value: tileTexture(true) } }, vars: `${TILE_VARS} varying float vWave;`, frag: SAMPLE,
    vertex: /* glsl */`
      vTuv = uv; vLayer = aTile.x; vShade = 1.0; vLamp = aTile.z / 255.0; vGlow = 0.0; vWave = aTile.w / 255.0;
      vec4 w0 = modelMatrix * vec4(transformed, 1.0);
      transformed.y += vWave * 0.045 * (sin(w0.x * 0.9 + uTime * 1.7) + sin(w0.z * 1.1 - uTime * 1.3));`,
    // the wavelets drift slowly over the surface
    color: 'vec4 tx = texture(uTiles, vec3(vTuv + step(0.01, vWave) * vec2(uTime * 0.09, 0.06 * sin(uTime * 0.8)), vLayer)); diffuseColor *= tx;',
  }));
  return { solid: solidMat, clear: clearMat };
}

/** Loose blocks: the instance says which tiles its top, sides and bottom show. */
export function swarmMaterial(): THREE.MeshLambertMaterial {
  return lit(new THREE.MeshLambertMaterial(), {
    key: 'swarm', uniforms: { uTiles: { value: tileTexture() } }, vars: TILE_VARS, frag: SAMPLE,
    vertex: 'vTuv = uv; vLayer = aFace < 0.5 ? iTiles.y : aFace < 1.5 ? iTiles.x : iTiles.z; vShade = 1.0; vLamp = iLight.x; vGlow = iLight.y;',
    color: 'diffuseColor.rgb *= texture(uTiles, vec3(vTuv, vLayer)).rgb;', normal: BEVEL,
  });
}

/** Crumbs and confetti: plain coloured cubes that are never lost in the dark. */
export function crumbMaterial(): THREE.MeshLambertMaterial {
  return lit(new THREE.MeshLambertMaterial(), { key: 'crumb', vars: '', vertex: 'vLamp = 0.4; vGlow = 0.22;' });
}

export interface ActorLook { material: THREE.MeshLambertMaterial; seat: { value: THREE.Color }; seatOn: { value: number }; lamp: { value: number } }
/** aFx: x = takes the seat's colour, y = glows by itself. */
export function actorMaterial(): ActorLook {
  const seat = { value: new THREE.Color('#ffffff') }, seatOn = { value: 0 }, lamp = { value: 0 };
  const material = lit(new THREE.MeshLambertMaterial({ vertexColors: true }), {
    key: 'actor', uniforms: { uSeat: seat, uSeatOn: seatOn, uActorLamp: lamp },
    vars: 'varying float vSeat; uniform vec3 uSeat; uniform float uSeatOn; uniform float uActorLamp;',
    vertex: 'vSeat = min(aFx.x, 1.0); vGlow = aFx.y; vLamp = uActorLamp;',
    // a soft rim lifts the toys off the ground they stand on
    light: 'totalEmissiveRadiance += (diffuseColor.rgb * 0.5 + 0.12) * pow(1.0 - saturate(dot(normalize(vViewPosition), normal)), 3.0) * 0.55;',
  });
  const inner = material.onBeforeCompile;
  material.onBeforeCompile = (sh, r) => {
    inner(sh, r);
    sh.vertexShader = `attribute vec2 aFx;\n${sh.vertexShader}`;
    sh.fragmentShader = sh.fragmentShader.replace('#include <color_fragment>', '#include <color_fragment>\ndiffuseColor.rgb = mix(diffuseColor.rgb, uSeat, vSeat * uSeatOn);');
  };
  return { material, seat, seatOn, lamp };
}

/**
 * Seat-coloured shape, only where the world hides an actor. The world draws first, then this, then
 * the actors. The depth is pulled a little closer, so the turf at the feet does not count as hiding.
 */
export function silhouetteMaterial(color: string, grow: number): THREE.MeshBasicMaterial {
  const mat = new THREE.MeshBasicMaterial({ color, fog: false, toneMapped: false, depthWrite: false, depthFunc: THREE.GreaterDepth });
  mat.onBeforeCompile = (sh) => {
    sh.vertexShader = `attribute vec2 aFx; attribute vec3 aOut;\n${sh.vertexShader}`
      .replace('#include <begin_vertex>', `vec3 transformed = position + aOut * ${grow.toFixed(3)};`)
      .replace('#include <project_vertex>', /* glsl */`#include <project_vertex>
        vec4 pulled = projectionMatrix * vec4(mvPosition.xyz * (1.0 - 0.4 / max(2.0, -mvPosition.z)), 1.0);
        gl_Position.z = pulled.z / pulled.w * gl_Position.w;
        if (aFx.x > 1.5) gl_Position = vec4(2.0, 2.0, 2.0, 1.0); // not the ring on the ground`);
  };
  mat.customProgramCacheKey = () => `blocks-silhouette${grow}`;
  return mat;
}
