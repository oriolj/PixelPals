/** Block scenery: the courtyard around the turntable and the three roads. Built once, drawn from the kit's chunks. */
import * as THREE from 'three';
import { kit, type Block, type BlockWorld } from '@shared/blocks/index.ts';
import { createRng, type Rng } from '@shared/rng.ts';
import { clamp } from './util.ts';

type Put = (x: number, y: number, z: number, b: Block) => void;
/** A world whose cells start at 0 and whose ground's top is y = 0. */
class Plot {
  readonly world: BlockWorld = kit.createWorld();
  readonly object = new THREE.Group();
  constructor(parent: THREE.Object3D, private ox: number, private oz: number) {
    this.world.object.position.set(-ox, -1, -oz);
    this.object.add(this.world.object);
    parent.add(this.object);
  }
  put: Put = (x, y, z, b) => this.world.set(x + this.ox, y + 1, z + this.oz, b);
  done(): void { this.world.update(0); }
}
const box = (put: Put, x0: number, y0: number, z0: number, x1: number, y1: number, z1: number, b: Block | ((x: number, y: number, z: number) => Block | null)) => {
  for (let x = x0; x <= x1; x++) for (let y = y0; y <= y1; y++) for (let z = z0; z <= z1; z++) { const k = typeof b === 'string' ? b : b(x, y, z); if (k) put(x, y, z, k); }
};

export type Mood = 0 | 1 | 2;
interface Look { ground: Block; patch: Block; road: Block; stripe: Block; kerb: [Block, Block]; fruit: Block[]; far: string }
const LOOKS: Record<Mood, Look> = {
  0: { ground: 'grass', patch: 'green', road: 'sand', stripe: 'planks', kerb: ['red', 'white'], fruit: ['red', 'yellow', 'pink'], far: '#72c550' },
  1: { ground: 'sand', patch: 'planks', road: 'brick', stripe: 'orange', kerb: ['purple', 'yellow'], fruit: ['pink', 'yellow'], far: '#ecd791' },
  2: { ground: 'snow', patch: 'ice', road: 'cobble', stripe: 'stone', kerb: ['blue', 'yellow'], fruit: ['red', 'gold'], far: '#eef6ff' },
};

function tree(put: Put, r: Rng, x: number, z: number, mood: Mood, tall = 3 + Math.floor(r() * 3)): void {
  const { fruit } = LOOKS[mood];
  if (mood === 1) { // cactus
    box(put, x, 0, z, x, tall + 1, z, 'green');
    box(put, x - 2, 2, z, x - 1, 2, z, 'green'); put(x - 2, 3, z, 'green'); put(x - 2, 4, z, fruit[0]);
    box(put, x + 1, 3, z, x + 2, 3, z, 'green'); put(x + 2, 4, z, 'green');
    put(x, tall + 2, z, fruit[Math.floor(r() * 2)]);
    return;
  }
  box(put, x, 0, z, x, tall, z, 'wood');
  if (mood === 2) { // fir with snow
    for (let k = 0; k < 4; k++) { const w = k === 3 ? 0 : 2 - (k >> 1); box(put, x - w, tall - 1 + k, z - w, x + w, tall - 1 + k, z + w, (a, _, c) => (Math.abs(a - x) + Math.abs(c - z) === w * 2 && w > 1 ? null : 'leaves')); }
    put(x, tall + 3, z, 'snow'); for (const [a, c] of [[2, 0], [-2, 0], [0, 2], [0, -2]]) put(x + a, tall + 1, z + c, 'snow');
    return;
  }
  const c = fruit[Math.floor(r() * fruit.length)];
  for (let a = -2; a <= 2; a++) for (let b = 0; b < 4; b++) for (let d = -2; d <= 2; d++) {
    const out = (Math.abs(a) === 2 ? 1 : 0) + (Math.abs(d) === 2 ? 1 : 0) + (b === 0 || b === 3 ? 1 : 0);
    if (out < 2) put(x + a, tall - 1 + b, z + d, out === 1 && r() < 0.1 ? c : 'leaves');
  }
}
function house(put: Put, r: Rng, x: number, z: number, mood: Mood, side: number): void {
  const wall: Block = (['yellow', 'white', 'pink'] as Block[])[Math.floor(r() * 3)], roof: Block = mood === 2 ? 'snow' : (['red', 'blue', 'purple'] as Block[])[Math.floor(r() * 3)];
  box(put, x - 3, 0, z - 3, x + 3, 4, z + 3, (a, y, c) => (Math.abs(a - x) === 3 || Math.abs(c - z) === 3 || y === 4 ? (Math.abs(a - x) === 3 && Math.abs(c - z) === 3 ? 'wood' : wall) : null));
  const front = x - side * 3; // the wall that looks at the road
  for (const c of [-2, 2]) put(front, 2, z + c, 'black');
  for (let y = 0; y < 3; y++) put(front, y, z, 'wood');
  for (const c of [-1, 1]) { put(x + c, 2, z + 3, 'black'); put(x + c, 2, z - 3, 'black'); }
  for (let k = 0; k < 4; k++) box(put, x - 4, 5 + k, z - 4 + k, x + 4, 5 + k, z + 4 - k, roof);
  box(put, x + 2, 6, z + 1, x + 2, 9, z + 1, 'brick');
}
function toy(put: Put, x: number, z: number, b: Block, nose: Block, side: number): void { // a block spectator facing the road
  box(put, x, 0, z, x + 1, 2, z + 1, b); box(put, x, 3, z, x + 1, 4, z + 1, b);
  const f = side > 0 ? x - 1 : x + 2;
  put(f, 3, z, nose); put(f, 3, z + 1, nose); put(x, 5, z, b); put(x, 5, z + 1, b);
}

export type Plane = THREE.Mesh<THREE.PlaneGeometry, THREE.MeshLambertMaterial>;
export function groundPlane(parent: THREE.Object3D): Plane {
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(700, 700), new THREE.MeshLambertMaterial());
  mesh.rotation.x = -Math.PI / 2; mesh.position.y = -0.12;
  parent.add(mesh);
  return mesh;
}

// ---- the workshop ---------------------------------------------------------------------------------------
export function createCourtyard(parent: THREE.Object3D): THREE.Object3D {
  const p = new Plot(parent, 32, 32), r = createRng(21), { put } = p;
  box(put, -32, -1, -32, 31, -1, 31, (x, _, z) => {
    const cx = x + 0.5, cz = z + 0.5, inX = Math.abs(cx);
    if (inX < 18 && cz > -14 && cz < 24) {
      const d = Math.hypot(cx, cz);
      if (d < 8.7) return 'stone';
      if (d < 10) return 'white';
      if (inX > 17 || cz < -13 || cz > 23) return 'wood';
      return (Math.floor(cx / 3) + Math.floor(cz / 3)) & 1 ? 'planks' : 'sand';
    }
    return r() < 0.06 ? 'green' : 'grass';
  });
  // a low wall with flower boxes behind and at the sides
  box(put, -19, 0, -15, 18, 1, -15, (x, y) => (y === 1 && (x + 40) % 5 === 0 ? 'white' : 'brick'));
  for (let x = -18; x < 18; x += 5) for (let k = 1; k < 4; k++) put(x + k, 2, -15, (['red', 'yellow', 'pink'] as Block[])[(k + x + 40) % 3]);
  for (const s of [-19, 18]) box(put, s, 0, -14, s, 1, 6, (_, y, z) => (y === 1 && (z + 40) % 5 === 0 ? 'white' : 'brick'));
  // workbench, crates and stacks of spare blocks at the right
  box(put, 12, 0, -13, 17, 2, -11, (x, y, z) => (y === 2 ? 'planks' : (x === 12 || x === 17) && z !== -12 ? 'wood' : null));
  put(13, 3, -12, 'red'); put(14, 3, -12, 'yellow'); put(13, 4, -12, 'blue'); put(16, 3, -13, 'lamp');
  const stack: Block[] = ['blue', 'yellow', 'red', 'green', 'pink', 'purple', 'orange', 'white'];
  stack.forEach((b, i) => { const x = 14 + (i % 3), z = -8 + Math.floor(i / 3), h = 1 + ((i * 5) % 3); box(put, x, 0, z, x, h - 1, z, b); });
  box(put, -17, 0, -4, -16, 1, -3, 'planks'); put(-17, 2, -4, 'gold'); put(-17, 0, 0, 'purple');
  for (const x of [-18, 17]) for (const z of [8, 19]) { box(put, x, 0, z, x, 3, z, 'wood'); put(x, 4, z, 'lamp'); }
  // hills and trees behind
  box(put, -32, 0, -32, 31, 3, -22, (x, y, z) => (y <= 1.6 + 1.7 * Math.sin(x * 0.21 + 1) + (-22 - z) * 0.18 ? 'grass' : null));
  for (const [x, z] of [[-27, -19], [-21, -20], [-13, -19], [-5, -20], [3, -19], [10, -20], [17, -19], [24, -20], [-26, -9], [25, -10], [-27, 1], [26, 1], [-26, 12], [27, 13]]) tree(put, r, x, z, 0);
  p.done();
  return p.object;
}

// ---- the road ---------------------------------------------------------------------------------------------
const LENGTH = 96, HALF = 32, STRETCHES = 3;
/** Three different stretches of road that leapfrog each other for ever. */
export class Road {
  private plots: Plot[] = [];
  private mood = -1;
  private crowd = false;
  constructor(private parent: THREE.Object3D, private plane: Plane) {}

  /** crowd: the parade, wider and lined with spectators. */
  show(mood: Mood, crowd: boolean): void {
    if (mood !== this.mood || crowd !== this.crowd) {
      for (const p of this.plots) { p.world.dispose(); p.object.removeFromParent(); }
      this.mood = mood; this.crowd = crowd;
      this.plots = Array.from({ length: STRETCHES }, (_, b) => this.build(mood, b, crowd));
    }
    for (const p of this.plots) p.object.visible = true;
    this.plane.material.color.set(LOOKS[mood].far);
  }
  hide(): void { for (const p of this.plots) p.object.visible = false; this.plane.material.color.set(LOOKS[0].far); }

  private build(mood: Mood, b: number, crowd: boolean): Plot {
    const p = new Plot(this.parent, HALF, 0), r = createRng(50 + mood * 7 + b), L = LOOKS[mood], { put } = p, wide = crowd ? 16 : 11;
    box(put, -HALF, -1, 0, HALF - 1, -1, LENGTH - 1, (x, _, z) => {
      const a = Math.abs(x + 0.5);
      if (a < wide - 1) return z % 8 < 4 ? L.road : L.stripe;
      return r() < 0.07 ? L.patch : L.ground;
    });
    box(put, -wide, -1, 0, wide - 1, 0, LENGTH - 1, (x, _, z) => (x === -wide || x === wide - 1 ? L.kerb[Math.floor(z / 3) & 1] : null));
    for (const side of [-1, 1]) {
      let z = 4 + Math.floor(r() * 5);
      while (z < LENGTH - 5) {
        const x = side * (wide + 5 + Math.floor(r() * 11)), k = r();
        if (k < 0.28 && z < LENGTH - 9 && Math.abs(x) > wide + 5) { house(put, r, clamp(x, -26, 26), z + 2, mood, side); z += 11; }
        else { tree(put, r, clamp(x, -29, 28), z, mood); z += 4 + Math.floor(r() * 5); }
      }
      for (let i = 0; i < 22; i++) { // flowers and stones
        const x = Math.floor(side * (wide + 2 + r() * (28 - wide))), at = Math.floor(r() * LENGTH);
        if (!p.world.get(x + HALF, 1, at)) put(x, 0, at, r() < 0.6 ? L.fruit[i % L.fruit.length] : 'stone');
      }
      if (crowd) for (let i = 0; i < 16; i++) toy(put, side > 0 ? wide + 2 + (i % 2) * 2 : -wide - 4 - (i % 2) * 2, i * 6 + 1, (['orange', 'pink', 'white', 'blue', 'yellow', 'green'] as Block[])[(i + b) % 6], (['yellow', 'white', 'black'] as Block[])[i % 3], side);
    }
    p.done();
    return p;
  }

  /** s = units travelled. The ride looks far ahead (-z) and drives there; the parade walks towards the camera (+z). */
  update(s: number): void {
    const all = LENGTH * STRETCHES;
    this.plots.forEach((p, b) => {
      const slot = (((s + b * LENGTH) % all) + all) % all;
      p.object.position.z = this.crowd ? 50 - slot : slot - 250;
    });
  }
}
