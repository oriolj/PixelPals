/**
 * The face, painted on the head like on a vinyl doll: eyes with lids, eyebrows, cheeks and a mouth, all one thin patch that
 * follows the head's surface, so that it is right from every side. A shader draws it, sharp at any size, and moves it.
 */
import * as THREE from 'three';

export interface PaintedFace {
  mesh: THREE.Mesh;
  /** For the head's own material: how far the jaw is down (see `JAW`). */
  jaw: { value: number };
  /** Closed eyes 0..1 (left on the TV first), mouth 0..1, smile and brows -1..1, and where the eyes look, in head radii. */
  set(left: number, right: number, mouth: number, smile: number, brows: number, gazeX: number, gazeY: number): void;
  /** 0..1: rolling eyes that grow, a tongue, at last spirals. `time` in seconds moves it. */ goCrazy(by: number, time: number): void;
}
export interface FaceColors { eye: THREE.Color; lips: THREE.Color; brow: THREE.Color; cheeks: THREE.Color }

/** Vertex shader: an open mouth takes the chin, and the beard on it, down. Before the `transformed` position is used. */
export const JAW = `#include <begin_vertex>
  transformed.y -= jaw * .13 * smoothstep(.42, .85, -position.y) * smoothstep(.0, .5, position.z);`;

/** `spot`: the head's surface at x, y seen from the front, in head radii. */
export function paintFace(spot: (x: number, y: number) => THREE.Vector3, colors: FaceColors, more: { /** 0 a small child .. 1 a grown-up. */ grown: number; plain?: boolean; beard?: boolean; mouthY: number; eyeX: number }): PaintedFace {
  const nu = 34, nv = 40, wide = 0.62, low = more.mouthY - 0.4, high = 0.62, spots: number[] = [], flat: number[] = [], index: number[] = [];
  for (let i = 0; i <= nv; i++) for (let j = 0; j <= nu; j++) {
    const x = lerp(-wide, wide, j / nu), y = lerp(low, high, i / nv), at = spot(x, y);
    spots.push(at.x, at.y, at.z);
    flat.push(x, y);
    if (i < nv && j < nu) { const n = i * (nu + 1) + j; index.push(n, n + 1, n + nu + 1, n + 1, n + nu + 2, n + nu + 1); }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(spots, 3));
  g.setAttribute('flat2', new THREE.Float32BufferAttribute(flat, 2));
  g.setIndex(index);
  g.computeVertexNormals();
  const p = g.attributes.position, n = g.attributes.normal;
  for (let i = 0; i < p.count; i++) p.setXYZ(i, p.getX(i) + n.getX(i) * 0.008, p.getY(i) + n.getY(i) * 0.008, p.getZ(i) + n.getZ(i) * 0.008);

  const jaw = { value: 0 }, uniforms = {
    jaw, crazy: { value: 0 }, time: { value: 0 }, lids: { value: new THREE.Vector2() }, mouth: { value: new THREE.Vector3(0, 0.3, 0) }, gaze: { value: new THREE.Vector2() },
    eyeColor: { value: colors.eye }, lipColor: { value: colors.lips }, browColor: { value: colors.brow }, cheekColor: { value: colors.cheeks },
    // where: eye x, mouth y, brow thickness (0: only eyes), cheeks
    where: { value: new THREE.Vector4(more.eyeX, more.mouthY, more.plain ? 0 : 0.034 + 0.018 * more.grown, more.plain || more.beard ? 0 : 1) },
    eyeSize: { value: new THREE.Vector2(0.142 - 0.017 * more.grown, 0.192 - 0.02 * more.grown) },
  };
  const material = new THREE.MeshStandardMaterial({ transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2, roughness: 0.5 });
  material.customProgramCacheKey = () => 'painted face';
  material.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, uniforms);
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nuniform float jaw; attribute vec2 flat2; varying vec2 f;').replace('#include <begin_vertex>', `${JAW}\n  f = flat2;`);
    s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>
      varying vec2 f; uniform vec2 lids, gaze, eyeSize; uniform vec3 mouth, eyeColor, lipColor, browColor, cheekColor; uniform vec4 where; uniform float crazy, time;
      float shiny = 0.;
      // paint over what is there
      void over(inout vec4 to, vec3 c, float by) { by = clamp(by, 0., 1.); float a = by + to.a * (1. - by); to.rgb = mix(to.rgb * to.a, c, by) / max(a, 1e-4); if (to.a <= 0.) to.rgb = c; to.a = a; }
      float fill(float d) { float e = max(fwidth(d), 1e-4); return smoothstep(-e * .6, e * .6, d); }
      void eye(inout vec4 to, float s, float shut) {
        vec2 q = (f - vec2(s * where.x, .02) - gaze) / eyeSize;
        float x2 = min(1., q.x * q.x), top = sqrt(1. - x2) * 1.02;
        float down = mix(-.42 + .42 * x2, .12 - .5 * x2, smoothstep(.35, .8, mouth.y)); // closed: resting, or laughing
        float lid = mix(top, down, shut), in1 = (1. - length(q)) * eyeSize.x;
        float open = fill(in1) * fill((lid - q.y) * eyeSize.y) * smoothstep(.98, .8, shut);
        // a broad smile lifts the cheeks a little over the eyes
        open *= fill((q.y + 1.02 - .17 * smoothstep(.6, 1., mouth.y) * (1. - .5 * x2)) * eyeSize.y);
        vec3 c = mix(eyeColor, eyeColor * 2.6 + vec3(.05, .025, .012), smoothstep(.95, .1, length((q - vec2(0., -.55)) * vec2(1., .9))) * .75);
        c = mix(c, vec3(1.), fill((.34 - length((q - vec2(.28, .4)) * vec2(1., 1.25))) * eyeSize.x));
        c = mix(c, vec3(1.), .85 * fill((.15 - length((q - vec2(-.3, -.42)) * vec2(1., 1.25))) * eyeSize.x));
        over(to, c, open);
        shiny = max(shiny, open);
        vec2 l = vec2(q.x, q.y - lid) * eyeSize;
        float ends = max(0., abs(q.x) - .96) * eyeSize.x, thick = mix(.011, .024, smoothstep(.2, .9, shut));
        float steep = mix(clamp(abs(q.x) / max(.25, sqrt(1. - x2)), 0., 2.5), .7 * abs(q.x), shut);
        over(to, eyeColor, fill(thick - length(vec2(ends, l.y / sqrt(1. + steep * steep)))));
      }
      // About to burst: white balls that grow and beat, pupils that shrink and roll against each other, at last spirals.
      void googly(inout vec4 to, float s) {
        float grow = smoothstep(.1, .55, crazy), dizzy = smoothstep(.72, .84, crazy), r = mix(eyeSize.x, .195 + .045 * s * sin(time * 5.) * crazy, grow) + .016 * crazy * sin(time * (9. + 14. * crazy) + s);
        vec2 q = f - vec2(s * (where.x + .035 * grow), .03);
        float d = length(q), roll = s * time * (4. + 9. * crazy) + s;
        vec2 p = q - vec2(cos(roll), sin(roll)) * r * .5 * smoothstep(.15, .5, crazy);
        float pupil = r * mix(.8, .27, grow);
        vec3 c = mix(vec3(1.), eyeColor, fill(pupil - length(p)) * (1. - dizzy));
        c = mix(c, vec3(1.), fill(pupil * .3 - length(p - pupil * vec2(.3, .35))));
        c = mix(c, vec3(.8, .06, .2), dizzy * smoothstep(-.25, .25, sin(2. * atan(q.y, q.x) + 13. * d / r - s * time * 14.)));
        over(to, eyeColor, fill(r + .017 - d));
        over(to, c, fill(r - d));
        shiny = max(shiny, fill(r - d));
      }
      vec4 painted() {
        vec4 to = vec4(0.);
        float s = f.x < 0. ? -1. : 1., ax = abs(f.x);
        if (where.w > 0.) { vec2 c = (f - vec2(s * (where.x + .13), -.27 + .03 * max(mouth.y, 0.))) / vec2(.2, .135); over(to, cheekColor, .5 * exp(-dot(c, c) * 1.6) * smoothstep(.61, .5, ax)); }
        if (crazy > .1) {
          over(to, vec3(.85, .08, .05), .42 * smoothstep(.3, 1., crazy) * smoothstep(.6, .3, length(f * vec2(1., .85))));
          googly(to, s);
        } else eye(to, s, s < 0. ? lids.x : lids.y);
        if (where.z > 0.) {
          float x = (ax - where.x - .01) / .185, thick = where.z * (1. - .35 * smoothstep(-.6, 1.1, x)), mad = mouth.z + crazy * 1.5 * s * sin(time * 7.), surprise = max(mad, 0.) + crazy * .6, cross = max(-mad, 0.);
          float y = .325 + .1 * surprise - .035 * cross - .055 * x * x * (1. + surprise) - x * .012 + cross * .07 * x;
          float bend = (-.11 * x + cross * .07) / .185;
          over(to, browColor, fill(thick - length(vec2(max(0., abs(x) - 1. + thick * 2.) * .185, (f.y - y) / sqrt(1. + bend * bend)))));

          float open = mouth.x, smile = mouth.y, w = .2 + .055 * smile + .02 * open - .05 * open * (1. - smoothstep(-.1, .5, smile)), u = f.x / w, u2 = min(1., u * u);
          float corner = smile * (.1 - .035 * open), upper = where.y + corner * (u2 - .55) + .055 * open;
          float deep = open * mix(.3, .27, smoothstep(0., 1., smile)), lower = upper - deep * pow(1. - u2, .62);
          float slope = 2. * corner * u / w, e = 1. / sqrt(1. + slope * slope), end = max(0., abs(f.x) - w);
          float in1 = min((upper - f.y) * e, (f.y - lower) * .8) , inside = fill(in1) * step(abs(u), 1.) * smoothstep(.03, .1, open);
          vec3 c = mix(vec3(.24, .02, .045), vec3(.12, .008, .02), smoothstep(0., .14, in1));
          vec2 t = (f - vec2(0., upper - deep * 1.02)) / vec2(w * .62, deep * .45);
          c = mix(c, vec3(.86, .2, .22), fill((1. - length(t)) * .1));
          float bite = min(.075, deep * .36);
          c = mix(c, vec3(.97, .96, .93), fill((f.y - upper + bite) * e) * fill((.86 - abs(u)) * w) * smoothstep(.12, .3, open));
          over(to, c, inside);
          shiny = max(shiny, inside * .6);
          float lick = smoothstep(.35, .6, crazy) * .2;
          if (lick > 0.) {
            vec2 k = f - vec2(0., upper - deep * .45);
            k.x -= sin(time * 12. + k.y * 9.) * .3 * max(0., -k.y);
            float d = length(vec2(k.x, k.y + clamp(-k.y, 0., lick)));
            over(to, vec3(.45, .03, .07), fill(.094 - d) * step(k.y, 0.));
            over(to, mix(vec3(.95, .25, .3), vec3(.7, .1, .16), fill(.007 - abs(k.x)) * step(-k.y, lick)), fill(.083 - d) * step(k.y, 0.));
          }
          float line = min(length(vec2(end, (f.y - upper) * e)), open > .03 ? length(vec2(end, (f.y - lower) * mix(1., .55, u2))) : 9.);
          over(to, lipColor, fill(mix(.0135, .011, open) + .004 * (1. - u2) - line));
        }
        return to;
      }`)
      .replace('#include <color_fragment>', '#include <color_fragment>\n  { vec4 c = painted(); if (c.a < .004) discard; diffuseColor = c; }')
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = mix(.6, .22, shiny);');
  };
  const mesh = new THREE.Mesh(g, material);
  mesh.renderOrder = 1;
  return {
    mesh, jaw,
    goCrazy(by, time) { uniforms.crazy.value = by; uniforms.time.value = time; },
    set(left, right, open, smile, brows, gazeX, gazeY) {
      uniforms.lids.value.set(left, right);
      uniforms.mouth.value.set(open, smile, brows);
      uniforms.gaze.value.set(gazeX, gazeY);
      jaw.value = open;
    },
  };
}
const { lerp } = THREE.MathUtils;
