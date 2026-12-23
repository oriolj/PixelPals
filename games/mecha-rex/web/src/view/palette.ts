/** Colours of the city and the material every block shares: rounded-toy edges, lit windows, neon. */
import * as THREE from 'three';
import { MAT } from '../contract.ts';

const HEX: Record<keyof typeof MAT, string> = {
  air: '#000000', white: '#f4f0e6', cream: '#ffe3ab', pink: '#ff9fc0', sky: '#7cc8f5', mint: '#8fe3c2', brick: '#d8705a',
  stone: '#a9a4c4', dark: '#4a4766', red: '#ea4a47', wood: '#a86a42', roof: '#2f7f86', leaves: '#5fc46a', blossom: '#ffb3d1',
  window: '#3f5f94', neonPink: '#ff3fae', neonBlue: '#33d6ff', neonGreen: '#6dff8f', gold: '#ffca3a', core: '#c9b6a8', yellow: '#ffd83d',
  orange: '#ff8c34', purple: '#a98be8', asphalt: '#6a6684', tank: '#dddddd',
};
export const COLORS: THREE.Color[] = [];
for (const [name, id] of Object.entries(MAT)) COLORS[id] = new THREE.Color(HEX[name as keyof typeof MAT]);
// the buildings are calmer than the mecha, the targets and the landmarks
for (const [ids, sat, light] of [
  [[MAT.cream, MAT.pink, MAT.sky, MAT.mint, MAT.brick, MAT.purple, MAT.roof, MAT.leaves, MAT.blossom, MAT.wood], 0.42, 0.9],
  [[MAT.orange, MAT.red], 0.66, 0.9], [[MAT.neonPink, MAT.neonBlue, MAT.neonGreen], 0.65, 0.92],
] as const) for (const id of ids) {
  const hsl = COLORS[id].getHSL({ h: 0, s: 0, l: 0 });
  COLORS[id].setHSL(hsl.h, hsl.s * sat, hsl.l * light);
}

export const isNeon = (m: number): boolean => m >= MAT.neonPink && m <= MAT.neonGreen;
/** How a voxel lights up: [warm window light, own glow]. About two windows in three are on. */
export function litOf(m: number, hash: number): [number, number] {
  if (m === MAT.window) return [hash % 10 < 6 ? 1 : 0, 0];
  return [0, isNeon(m) ? 1 : 0];
}

export const LIGHT = { night: { value: 0 }, neon: { value: 0.3 }, out: { value: new THREE.Vector3() }, // out = x, z, radius of the blackout
  see: { value: new THREE.Vector3(0, 0, 0) } };                        // see = the mecha's x, z, on

/** Lambert plus window and neon light. `edges` darkens the rim of every face, from its uv. */
export function cityMaterial(mains = true): THREE.MeshLambertMaterial {
  const mat = new THREE.MeshLambertMaterial();
  mat.onBeforeCompile = (sh) => {
    sh.uniforms.uNight = LIGHT.night;
    sh.uniforms.uNeon = LIGHT.neon;
    sh.uniforms.uSee = mains ? LIGHT.see : { value: new THREE.Vector3() };
    sh.uniforms.uOut = mains ? LIGHT.out : { value: new THREE.Vector3() };
    sh.vertexShader = `attribute vec2 aLit; uniform vec3 uOut; varying vec3 vWhere; varying vec2 vLit; varying vec2 vFace;\n${sh.vertexShader}`
      .replace('#include <begin_vertex>', `#include <begin_vertex>
        vec4 where = vec4(transformed, 1.0);
        #ifdef USE_INSTANCING
          where = instanceMatrix * where;
        #endif
        vWhere = (modelMatrix * where).xyz;
        vLit = aLit * step(uOut.z, distance(vWhere.xz, uOut.xy)); vFace = uv;`);
    sh.fragmentShader = `uniform float uNight; uniform float uNeon; uniform vec3 uSee; varying vec3 vWhere; varying vec2 vLit; varying vec2 vFace;\n${sh.fragmentShader}`
      .replace('#include <color_fragment>', `#include <color_fragment>
        // whatever stands between us and the mecha turns see-through, so it is never hidden
        if (uSee.z > 0.5 && vWhere.y > 3.0 && vWhere.z > uSee.y + 5.0 && abs(vWhere.x - uSee.x) < 13.0
            && mod(floor(gl_FragCoord.x * 0.5) + 2.0 * floor(gl_FragCoord.y * 0.5), 4.0) > 0.5) discard;
        vec2 rim = smoothstep(vec2(0.38), vec2(0.5), abs(vFace - 0.5));
        float edge = max(rim.x, rim.y);
        diffuseColor.rgb *= 1.0 - 0.2 * edge + 0.14 * rim.y * step(0.5, vFace.y);`)
      .replace('#include <emissivemap_fragment>', `
        totalEmissiveRadiance += vec3(1.0, 0.72, 0.3) * vLit.x * uNight * (1.1 - 0.4 * edge);
        totalEmissiveRadiance += diffuseColor.rgb * vLit.y * uNeon;`);
  };
  mat.customProgramCacheKey = () => 'mecha-rex-city';
  return mat;
}
