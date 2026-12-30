/** The lagoon: sky, sea, islands far away, and one island per player. Only to look at; nothing here is a rule. */
import * as THREE from 'three';
import { bake } from '../../../bake.ts';
import { LANE_COLORS } from '../../../picture.ts';
import { createRng } from '../../../../rng.ts';
import { laneX } from './sim.ts';

const SEA = -0.62, HAZE = '#d3ecf7';
const NOISE = `float hash(vec2 p) { return fract(sin(dot(p, vec2(41.3, 289.1))) * 43758.5); }
  float noise(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3. - 2. * f);
    return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y); }`;

/** Everything of a thing that stands still becomes one mesh. */
function solid(group: THREE.Object3D, shadow = false): THREE.Group {
  const m = bake(group, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.85, side: THREE.DoubleSide }));
  m.castShadow = m.receiveShadow = shadow;
  return new THREE.Group().add(m) as THREE.Group;
}
const mat = (color: THREE.ColorRepresentation, roughness = 0.9) => new THREE.MeshStandardMaterial({ color, roughness });

/** A mound with a wavy outline: grass on top, sand below. The top is flat in the middle, where the player stands. */
function mound(radius: number, rng: () => number, grass: string, tall = 0): THREE.Mesh {
  const rings = 22, around = 72, spot: number[] = [], paint: number[] = [], index: number[] = [];
  const waves = [rng() * 7, rng() * 7, rng() * 7], c = new THREE.Color(), green = new THREE.Color(grass), sand = new THREE.Color('#f6e2ae'), wet = new THREE.Color('#d9bd84');
  for (let i = 0; i <= rings; i++) for (let j = 0; j <= around; j++) {
    const u = i / rings, turn = (j / around) * Math.PI * 2;
    const wobble = 1 + (0.05 * Math.sin(turn * 3 + waves[0]) + 0.035 * Math.sin(turn * 5 + waves[1])) * u;
    const r = u * radius * 1.32 * wobble, edge = r / radius;
    const lawn = edge < 0.9 ? 0 : -0.1 * THREE.MathUtils.smoothstep(edge, 0.9, 1);
    const y = lawn - 0.95 * THREE.MathUtils.smoothstep(edge, 1.0, 1.4) + tall * Math.cos(Math.min(1, edge) * Math.PI / 2) ** 1.5;
    spot.push(Math.cos(turn) * r, y, Math.sin(turn) * r);
    const patch = 0.03 * Math.sin(r * 7 + turn * 2 + waves[2]) + 0.025 * Math.sin(turn * 9 + r * 4);
    c.copy(green).offsetHSL(0, 0, patch).lerp(sand, THREE.MathUtils.smoothstep(edge + 0.03 * Math.sin(turn * 14 + waves[1]), 0.97, 1.02)).lerp(wet, THREE.MathUtils.smoothstep(-y, 0.42, 0.62) * (tall ? 0 : 1));
    paint.push(c.r, c.g, c.b);
    if (i < rings && j < around) { const n = i * (around + 1) + j; index.push(n, n + 1, n + around + 1, n + 1, n + around + 2, n + around + 1); }
  }
  const out = new THREE.BufferGeometry();
  out.setAttribute('position', new THREE.Float32BufferAttribute(spot, 3));
  out.setAttribute('color', new THREE.Float32BufferAttribute(paint, 3));
  out.setIndex(index);
  out.computeVertexNormals();
  const m = new THREE.Mesh(out, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.95 }));
  m.receiveShadow = true;
  return m;
}

function palm(rng: () => number): THREE.Group {
  const tree = new THREE.Group(), lean = (rng() - 0.5) * 1.4, bark = mat('#a67c52'), leaf = mat('#3f9f5a'), high = 2.6 + rng();
  const bend = new THREE.QuadraticBezierCurve3(new THREE.Vector3(), new THREE.Vector3(0, high * 0.6, 0), new THREE.Vector3(lean, high, 0));
  tree.add(new THREE.Mesh(new THREE.TubeGeometry(bend, 10, 0.11, 7), bark));
  leaf.side = THREE.DoubleSide;
  for (let i = 0; i < 8; i++) {
    const g = new THREE.PlaneGeometry(1.9, 0.55, 8, 2), p = g.attributes.position;
    for (let k = 0; k < p.count; k++) {
      const u = (p.getX(k) + 0.95) / 1.9, side = p.getY(k) / 0.275;
      p.setXYZ(k, u * 1.8, 0.45 * Math.sin(u * 2.2) - u * u * 1.05 - Math.abs(side) * 0.12, side * 0.3 * Math.sin(Math.min(1, u * 1.1 + 0.12) * Math.PI));
    }
    g.computeVertexNormals();
    const l = new THREE.Mesh(g, leaf);
    l.position.set(lean, high, 0);
    l.rotation.y = (i / 8) * Math.PI * 2 + rng() * 0.4;
    tree.add(l);
  }
  return solid(tree);
}

export function createScene(scene: THREE.Scene, renderer: THREE.WebGLRenderer) {
  const rng = createRng(11), between = (a: number, b: number) => a + (b - a) * rng(), time = { value: 0 };
  scene.fog = new THREE.Fog(HAZE, 26, 95);

  const sun = new THREE.DirectionalLight('#ffeccb', 2.9);
  sun.position.set(-6, 11, 9);
  sun.castShadow = true;
  sun.shadow.mapSize.set(1024, 1024);
  sun.shadow.bias = -0.0006;
  sun.shadow.normalBias = 0.03;
  sun.shadow.radius = 5;
  Object.assign(sun.shadow.camera, { left: -10, right: 10, top: 8, bottom: -3, near: 2, far: 30 });
  const back = new THREE.DirectionalLight('#ffd1e8', 0.9);
  back.position.set(6, 5, -8);
  scene.add(sun, back, new THREE.HemisphereLight('#d9f1ff', '#e6d6bd', 1.5));

  // Painted once into a picture all round: the trackers need the GPU more than the clouds do.
  // Sky: blue above, warm at the horizon, a glow round the sun, and soft clouds painted by noise.
  const sky = new THREE.Mesh(new THREE.SphereGeometry(140, 32, 20), new THREE.ShaderMaterial({
    side: THREE.BackSide, depthWrite: false, fog: false,
    vertexShader: 'varying vec3 d; void main() { d = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }',
    fragmentShader: `varying vec3 d; ${NOISE}
      void main() { vec3 n = normalize(d); float h = max(n.y, 0.);
        vec3 c = mix(vec3(.80, .93, .97), vec3(.33, .70, .95), smoothstep(0., .26, h)); c = mix(c, vec3(.13, .42, .85), smoothstep(.2, .75, h));
        float glow = max(dot(n, normalize(vec3(-.42, .30, -1.))), 0.);
        c += vec3(1., .82, .5) * (pow(glow, 90.) * .3 + pow(glow, 14.) * .1);
        c = mix(c, vec3(1., .98, .9), smoothstep(.9985, .9989, glow));
        vec2 p = n.xz / (h + .16) * 1.3;
        float f = noise(p) * .55 + noise(p * 2.3) * .28 + noise(p * 5.1) * .17;
        c = mix(c, vec3(1.), smoothstep(.56, .8, f) * .75 * smoothstep(.02, .14, h));
        gl_FragColor = vec4(c, 1.);
        #include <colorspace_fragment>
      }`,
  }));
  const all = new THREE.WebGLCubeRenderTarget(1024, { type: THREE.HalfFloatType });
  const painter = new THREE.CubeCamera(1, 200, all), alone = new THREE.Scene().add(sky);
  painter.update(renderer, alone as THREE.Scene);
  sky.geometry.dispose();
  sky.material.dispose();
  scene.background = all.texture;

  // Sea: turquoise by the islands, blue further out, with foam that breathes round each beach.
  const beaches = { value: Array.from({ length: 4 }, () => new THREE.Vector3(0, 0, 0)) };
  const sea = new THREE.Mesh(new THREE.PlaneGeometry(280, 160), new THREE.ShaderMaterial({
    uniforms: { time, beaches, haze: { value: new THREE.Color(HAZE) } },
    vertexShader: 'varying vec3 w; void main() { vec4 p = modelMatrix * vec4(position, 1.); w = p.xyz; gl_Position = projectionMatrix * viewMatrix * p; }',
    fragmentShader: `varying vec3 w; uniform float time; uniform vec3 beaches[4]; uniform vec3 haze; ${NOISE}
      void main() { vec2 p = w.xz; float near = 99.;
        for (int i = 0; i < 4; i++) if (beaches[i].z > 0.) near = min(near, length(p - beaches[i].xy) - beaches[i].z);
        near += .1 * sin(p.x * 2.1 + time * .5) * sin(p.y * 2.7 - time * .4);
        vec3 c = mix(vec3(.42, .90, .83), vec3(.10, .62, .80), smoothstep(0., 3.5, near)); c = mix(c, vec3(.07, .42, .72), smoothstep(5., 34., near));
        float far = length(p - vec2(0., 14.)), fine = 1. - smoothstep(16., 46., far);
        vec2 q = p * vec2(.9, 1.7);
        float ripple = abs(noise(q + vec2(time * .25, time * .1)) - noise(q * 1.13 + vec2(-time * .2, time * .16) + 7.));
        c += vec3(.75, 1., .95) * (1. - smoothstep(.0, .055, ripple)) * .3 * fine;
        float wave = .16 + .13 * sin(time * 1.1);
        c = mix(c, vec3(1.), (1. - smoothstep(.03, .11, abs(near - wave))) * .85 + (1. - smoothstep(-.05, .1, near)) * .35);
        c = mix(c, haze, smoothstep(30., 88., far));
        gl_FragColor = vec4(c, 1.);
        #include <colorspace_fragment>
      }`,
  }));
  sea.rotation.x = -Math.PI / 2;
  sea.position.set(0, SEA, -40);
  scene.add(sea);

  // Far islands, paler the further they are.
  for (const [x, z, r, tall, palms] of [[-17, -26, 5, 3.4, 3], [15, -21, 3.6, 1.5, 3], [31, -44, 9, 7, 0], [-36, -52, 11, 8, 0], [3, -58, 8, 4.5, 0], [-6, -31, 2.4, 0.6, 2]] as const) {
    const hill = mound(r, rng, z < -40 ? '#6fb58a' : '#63b85f', tall);
    hill.position.set(x, SEA + 0.35, z);
    hill.receiveShadow = false;
    scene.add(hill);
    for (let i = 0; i < palms; i++) {
      const t = palm(rng), turn = between(0.2, 2.9), out = r * between(0.55, 0.9);
      t.position.set(x + Math.cos(turn) * out, SEA + 0.35 + tall * Math.cos((out / r) * Math.PI / 2) ** 1.5 - 0.1, z + Math.sin(turn) * out);
      t.scale.setScalar(between(1, 1.5));
      scene.add(t);
    }
  }
  const tower = new THREE.Group(), stone = mat('#fff7ea'), red = mat('#e4574c');
  for (let i = 0; i < 5; i++) { const m = new THREE.Mesh(new THREE.CylinderGeometry(0.62 - i * 0.06, 0.68 - i * 0.06, 0.9, 20), i % 2 ? red : stone); m.position.y = 0.45 + i * 0.9; tower.add(m); }
  const lamp = new THREE.Mesh(new THREE.CylinderGeometry(0.3, 0.3, 0.55, 14), mat('#ffe89a')), roof = new THREE.Mesh(new THREE.ConeGeometry(0.52, 0.6, 20), red);
  lamp.position.y = 4.75;
  roof.position.y = 5.3;
  tower.add(lamp, roof);
  const lighthouse = solid(tower);
  lighthouse.position.set(15.4, SEA + 1.6, -21.5);
  scene.add(lighthouse);

  const boats = [[-9, -17, '#ff8b6b'], [8, -33, '#ffd84a']].map(([x, z, c]) => {
    const parts = new THREE.Group(), hull = new THREE.Mesh(new THREE.SphereGeometry(1, 20, 10, 0, Math.PI * 2, Math.PI / 2, Math.PI / 2), mat('#8a5a3c'));
    hull.scale.set(1.15, 0.45, 0.45);
    const sail = new THREE.Shape([new THREE.Vector2(0.06, 0.25), new THREE.Vector2(1, 0.35), new THREE.Vector2(0.06, 2.3)]), cloth = mat(c as string);
    cloth.side = THREE.DoubleSide;
    const jib = new THREE.Shape([new THREE.Vector2(-0.06, 0.3), new THREE.Vector2(-0.75, 0.35), new THREE.Vector2(-0.06, 1.8)]), white = mat('#fffdf6');
    white.side = THREE.DoubleSide;
    const mast = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.035, 2.4), mat('#6b4630'));
    mast.position.y = 1.2;
    parts.add(hull, mast, new THREE.Mesh(new THREE.ShapeGeometry(sail), cloth), new THREE.Mesh(new THREE.ShapeGeometry(jib), white));
    const boat = solid(parts);
    boat.position.set(x as number, SEA + 0.3, z as number);
    scene.add(boat);
    return boat;
  });
  const balloons = [[-13, 9.5, -36, 0], [12, 11.5, -44, 2], [23, 8.6, -60, 1]].map(([x, y, z, c]) => {
    const parts = new THREE.Group(), g = new THREE.SphereGeometry(2, 32, 20), p = g.attributes.position, paint: number[] = [], one = new THREE.Color(LANE_COLORS[c]), two = new THREE.Color('#fff6e6');
    for (let i = 0; i < p.count; i++) {
      const k = Math.floor(((Math.atan2(p.getZ(i), p.getX(i)) / Math.PI + 1) * 6) + 0.01) % 2 ? one : two, y0 = p.getY(i);
      paint.push(k.r, k.g, k.b);
      if (y0 < 0) p.setXYZ(i, p.getX(i) * (1 - 0.22 * (y0 / 2) ** 2), y0 * 1.3, p.getZ(i) * (1 - 0.22 * (y0 / 2) ** 2));
    }
    g.setAttribute('color', new THREE.Float32BufferAttribute(paint, 3));
    g.computeVertexNormals();
    const basket = new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.34, 0.55, 12), mat('#a9743f'));
    basket.position.y = -3.5;
    parts.add(new THREE.Mesh(g, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.7 })), basket);
    for (const s of [-1, 1]) { const rope = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, 1.1), mat('#7a5a3a')); rope.position.set(s * 0.38, -2.75, 0); parts.add(rope); }
    const balloon = solid(parts);
    balloon.position.set(x, y, z);
    scene.add(balloon);
    return balloon;
  });

  // One island per player.
  const home = new THREE.Group();
  scene.add(home);
  const blade = new THREE.ConeGeometry(0.028, 0.2, 4, 1).translate(0, 0.1, 0);
  let flags: THREE.Mesh[] = [];
  function setLanes(lanes: number) {
    home.traverse((o) => { if (o instanceof THREE.Mesh && o.geometry !== blade) o.geometry.dispose(); });
    home.clear();
    flags = [];
    const rng = createRng(5), between = (a: number, b: number) => a + (b - a) * rng(), spin = new THREE.Object3D(), c = new THREE.Color();
    beaches.value.forEach((b, i) => (i < lanes ? b.set(laneX(i, lanes), 0, 2.13) : b.set(0, 0, 0)));
    for (let lane = 0; lane < lanes; lane++) {
      const isle = new THREE.Group(), garden = new THREE.Group(), color = LANE_COLORS[lane];
      isle.position.x = laneX(lane, lanes);
      isle.add(mound(1.72, rng, '#7ccb57'));
      // Where to stand: a painted ring in the lane's colour, and stones of it round the lawn.
      const ring = new THREE.Mesh(new THREE.RingGeometry(0.86, 1.02, 56), new THREE.MeshStandardMaterial({ color, roughness: 0.8, transparent: true, opacity: 0.9 }));
      ring.rotation.x = -Math.PI / 2;
      ring.position.y = 0.008;
      ring.receiveShadow = true;
      isle.add(ring);
      const pebbles = new THREE.InstancedMesh(new THREE.DodecahedronGeometry(0.13, 1), mat('#ffffff', 0.7), 22);
      for (let i = 0; i < 22; i++) {
        const turn = (i / 22) * Math.PI * 2 + between(-0.05, 0.05);
        spin.position.set(Math.cos(turn) * 1.68, -0.05, Math.sin(turn) * 1.68);
        spin.rotation.set(rng() * 6, rng() * 6, 0);
        spin.scale.set(between(0.8, 1.2), between(0.6, 0.85), between(0.8, 1.2));
        spin.updateMatrix();
        pebbles.setMatrixAt(i, spin.matrix);
        pebbles.setColorAt(i, i % 2 ? c.set(color) : c.set('#fff8ea'));
      }
      pebbles.castShadow = pebbles.receiveShadow = true;
      isle.add(pebbles);
      const grass = new THREE.InstancedMesh(blade, mat('#5fb548'), 240);
      for (let i = 0; i < 240; i++) {
        const turn = rng() * Math.PI * 2, r = between(1.08, 1.56);
        spin.position.set(Math.cos(turn) * r, -0.02, Math.sin(turn) * r);
        spin.rotation.set(between(-0.35, 0.35), rng() * 6, between(-0.35, 0.35));
        spin.scale.setScalar(between(0.6, 1.25));
        spin.updateMatrix();
        grass.setMatrixAt(i, spin.matrix);
        grass.setColorAt(i, c.set('#ffffff').offsetHSL(0, 0, -rng() * 0.25));
      }
      isle.add(grass);
      for (let i = 0; i < 11; i++) { // flowers, most of them at the back
        const turn = i < 7 ? between(3.4, 6) : between(0.3, 2.8), r = between(1.2, 1.52), flower = new THREE.Group(), petal = mat(['#ff7d9c', '#ffffff', '#ffd34d', '#b58cff'][i % 4], 0.6);
        for (let k = 0; k < 5; k++) { const p = new THREE.Mesh(new THREE.SphereGeometry(0.045, 8, 6), petal); p.position.set(Math.cos(k * 1.257) * 0.055, Math.sin(k * 1.257) * 0.055, 0); flower.add(p); }
        const eye = new THREE.Mesh(new THREE.SphereGeometry(0.038, 8, 6), mat('#ffb52e')), stem = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.012, 0.26, 5), mat('#4c9a3d'));
        eye.position.z = 0.03;
        stem.position.y = -0.14;
        flower.add(eye, stem);
        flower.position.set(Math.cos(turn) * r, 0.25, Math.sin(turn) * r);
        flower.scale.setScalar(between(0.85, 1.35));
        flower.rotation.set(-0.25, between(-0.4, 0.4), 0);
        garden.add(flower);
      }
      for (const [x, z, s] of [[-1.15, -0.85, 0.36], [-0.85, -1.12, 0.27], [1.22, -0.72, 0.3]]) {
        const bush = new THREE.Mesh(new THREE.IcosahedronGeometry(s, 2), mat('#4da552'));
        bush.position.set(x, s * 0.55, z);
        bush.scale.y = 0.85;
        bush.castShadow = true;
        garden.add(bush);
      }
      const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.035, 1.7, 10), mat('#fffaf0'));
      pole.position.set(-1.28, 0.8, -0.5);
      pole.castShadow = true;
      const flag = new THREE.Mesh(new THREE.PlaneGeometry(0.62, 0.38, 12, 1).translate(0.31, 0, 0), mat(color, 0.8));
      (flag.material as THREE.Material).side = THREE.DoubleSide;
      flag.position.set(-1.26, 1.44, -0.5);
      flags.push(flag);
      garden.add(pole);
      isle.add(flag, solid(garden, true));
      home.add(isle);
    }
  }

  return {
    setLanes, sun,
    update(dt: number) {
      const t = (time.value += dt);
      flags.forEach((f, lane) => {
        const p = f.geometry.attributes.position;
        for (let i = 0; i < p.count; i++) p.setZ(i, Math.sin(p.getX(i) * 9 - t * 6 + lane) * 0.12 * p.getX(i));
        p.needsUpdate = true;
      });
      boats.forEach((b, i) => { b.rotation.z = Math.sin(t * 0.9 + i * 2) * 0.06; b.position.x += dt * (i ? -0.12 : 0.15); if (Math.abs(b.position.x) > 34) b.position.x *= -0.98; });
      balloons.forEach((b, i) => { b.position.y += Math.sin(t * 0.4 + i * 2) * dt * 0.12; b.rotation.y += dt * 0.08; });
    },
  };
}
