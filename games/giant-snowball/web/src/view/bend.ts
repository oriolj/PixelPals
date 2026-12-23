/**
 * The unrolled hill (s, x, h) -> world. Every point is C(s) + (x, h + ground(s, x), 0):
 * a sheared offset, so distant banks never fold over in curves.
 * The GLSL twin below must stay identical to the JS functions.
 */
import type { Vector3 } from 'three';
import { HALF_WIDTH, ROUND_LENGTH } from '../contract.ts';

export const SLOPE = 0.18;
export const JOIN_S = -34;
export const CLEAR_S = ROUND_LENGTH + 25;
export const EDGE = HALF_WIDTH + 0.7;
export const LANTERN_STEP = 24;

const A = -14;
const B = ROUND_LENGTH + 0;
const W = 6;
const softplus = (t: number) => (t > 25 * W ? t : W * Math.log(1 + Math.exp(t / W)));
const sstep = (a: number, b: number, v: number) => {
  const t = Math.min(1, Math.max(0, (v - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

export const curveX = (s: number) => 13 * Math.sin(s * 0.0125) + 5 * Math.sin(s * 0.027 + 1);
export const curveDX = (s: number) => 0.1625 * Math.cos(s * 0.0125) + 0.135 * Math.cos(s * 0.027 + 1);
const base = (s: number) => -SLOPE * (softplus(s - A) - softplus(s - B));
export const curveY = (s: number) => base(s) + 0.55 * Math.sin(s * 0.055);
export const curveDY = (s: number) => (curveY(s + 0.5) - curveY(s - 0.5));

/** Half-width of the flat part: the piste, wider at the hilltop and in the village clearing. */
export const edgeAt = (s: number) =>
  EDGE + 15 * sstep(ROUND_LENGTH - 6, ROUND_LENGTH + 12, s) + 9 * (1 - sstep(-26, -8, s));

export function ground(s: number, x: number): number {
  const e = edgeAt(s);
  const ax = Math.abs(x);
  const side = sstep(e, e + 15, ax);
  const sg = x < 0 ? -1.7 : 1.7;
  return 0.16 * Math.sin(s * 0.17 + x * 0.25) * Math.sin(x * 0.31 + 1.3)
    + 0.35 * sstep(e - 1.2, e + 1.5, ax)
    + side * (3.6 + 1.8 * Math.sin(s * 0.045 + sg) + 0.7 * Math.sin(s * 0.4 + x * 0.2) * Math.sin(x * 0.5 - s * 0.13))
    + sstep(e + 14, 100, ax) * 20;
}

export const worldY = (s: number, x: number) => curveY(s) + ground(s, x);

export function place(out: Vector3, s: number, x: number, h: number): Vector3 {
  return out.set(curveX(s) + x, worldY(s, x) + h, -s);
}
/** Rotation about Y that points local -z downhill. */
export const yawAt = (s: number) => -Math.atan(curveDX(s));
export const pitchAt = (s: number) => Math.atan(curveDY(s));

export const BEND_GLSL = /* glsl */`
float bSoft(float t){ return t > ${(25 * W).toFixed(1)} ? t : ${W.toFixed(1)} * log(1.0 + exp(t / ${W.toFixed(1)})); }
float curveX(float s){ return 13.0 * sin(s * 0.0125) + 5.0 * sin(s * 0.027 + 1.0); }
float curveY(float s){ return -${SLOPE.toFixed(4)} * (bSoft(s - (${A.toFixed(1)})) - bSoft(s - ${B.toFixed(1)})) + 0.55 * sin(s * 0.055); }
float edgeAt(float s){ return ${EDGE.toFixed(2)} + 15.0 * smoothstep(${(ROUND_LENGTH - 6).toFixed(1)}, ${(ROUND_LENGTH + 12).toFixed(1)}, s) + 9.0 * (1.0 - smoothstep(-26.0, -8.0, s)); }
float ground(float s, float x){
  float e = edgeAt(s); float ax = abs(x);
  float side = smoothstep(e, e + 15.0, ax);
  float sg = x < 0.0 ? -1.7 : 1.7;
  return 0.16 * sin(s * 0.17 + x * 0.25) * sin(x * 0.31 + 1.3)
    + 0.35 * smoothstep(e - 1.2, e + 1.5, ax)
    + side * (3.6 + 1.8 * sin(s * 0.045 + sg) + 0.7 * sin(s * 0.4 + x * 0.2) * sin(x * 0.5 - s * 0.13))
    + smoothstep(e + 14.0, 100.0, ax) * 20.0;
}
vec3 hill(float s, float x){ return vec3(curveX(s) + x, curveY(s) + ground(s, x), -s); }
`;

/** Cheap deterministic hash, 0..1. */
export function hash(a: number, b = 0): number {
  const v = Math.sin(a * 127.1 + b * 311.7) * 43758.5453;
  return v - Math.floor(v);
}
