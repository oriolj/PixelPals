/** The mountain cut open like a cake: rock, back wall, meadow on top, rails, and what grows in the hollows. */
import * as THREE from 'three';
import { kit, type Block, type BlockSwarm } from '@shared/blocks/index.ts';
import {
  BEDROCK, COLS, DEPTH_ROWS, DIRT, GATE_COLS, lookOf, OPEN, ROWS, STONE, STRIDE, TOUGHNESS, WATER, type Cave, type GameState,
} from '../contract.ts';
import { Boxes, clamp01, hash, type Halos } from './gfx.ts';

const BACK = 20;                       // block z = world z + BACK, so that everything is in one chunk deep
const SIDE = 14, BOTTOM = ROWS * 2 + 16; // blocks of mountain beside and below the diggable part
const W = COLS * 2;
/** The look (0..2) of a row. */
const depthOf = (r: number): number => lookOf(Math.floor(r / STRIDE));
const isGate = (c: number, r: number): boolean => r % STRIDE === DEPTH_ROWS && (c === GATE_COLS[0] || c === GATE_COLS[1]);

/** The look of a cell. */
export function material(cell: number, r: number): Block {
  const d = depthOf(r);
  if (cell === BEDROCK) return (['wood', 'black', 'black'] as const)[d];
  if (cell === STONE) return (['stone', 'cobble', 'purple'] as const)[d];
  return (['dirt', 'stone', 'cobble'] as const)[d];
}

const SHADE = /* glsl */`
  uniform highp sampler2D uCells; varying vec2 vCell;
  vec4 cellAt(ivec2 c){ return c.x < 0 || c.y < 0 || c.x >= ${COLS} || c.y >= ${ROWS} ? vec4(1.0, 0.0, 0.0, 0.0) : texelFetch(uCells, c, 0); }
  float wall(ivec2 c){ return cellAt(c).r; }
  vec3 mood(float y){ float d = y / ${STRIDE * 2}.0;
    vec3 a = vec3(0.10, 0.035, 0.012), b = vec3(0.004, 0.045, 0.06), c = vec3(0.06, 0.012, 0.16);
    return mix(mix(a, b, smoothstep(0.93, 1.03, d)), c, smoothstep(1.93, 2.03, d)); }`;
const VERTEX = 'varying vec2 vCell; void main(){ vec4 w = modelMatrix * vec4(position, 1.0); vCell = vec2(w.x, -w.y) * 0.5; gl_Position = projectionMatrix * viewMatrix * w; }';

export class Mine {
  readonly object = new THREE.Group();
  private world = kit.createWorld();
  private cells = new Uint8Array(COLS * ROWS).fill(255);
  private rails = new Uint8Array(COLS * ROWS);
  private data = new Uint8Array(COLS * ROWS * 4);
  private texture = new THREE.DataTexture(this.data, COLS, ROWS);
  private track = new Boxes(2600);
  private decor = new Boxes(1400);
  private blocks: BlockSwarm = kit.createSwarm(400);
  private decorKey = '';
  private railDepth = -1;
  private seed = NaN;

  constructor() {
    this.world.object.position.z = -BACK;
    this.texture.magFilter = this.texture.minFilter = THREE.NearestFilter;
    const uniforms = { uCells: { value: this.texture } };
    const plane = (z: number, fragment: string, order: number): THREE.Mesh => {
      const g = new THREE.PlaneGeometry(W + SIDE * 2, BOTTOM);
      const m = new THREE.Mesh(g, new THREE.ShaderMaterial({ uniforms, vertexShader: VERTEX, fragmentShader: SHADE + fragment, transparent: true, depthWrite: false, toneMapped: false, polygonOffset: true, polygonOffsetFactor: -1 }));
      m.position.set(W / 2, -BOTTOM / 2, z);
      m.renderOrder = order;
      return m;
    };
    // The back wall sinks into shade, most of all next to the rock that is still there.
    const back = plane(0.02, /* glsl */`
      void main(){
        ivec2 c = ivec2(floor(vCell)); vec2 f = fract(vCell);
        if (wall(c) > 0.5) discard;
        float l = wall(c + ivec2(-1, 0)) * (1.0 - f.x), r = wall(c + ivec2(1, 0)) * f.x, u = wall(c + ivec2(0, -1)) * (1.0 - f.y), d = wall(c + ivec2(0, 1)) * f.y;
        float edge = max(max(l, r), max(u * 1.15, d * 0.8));
        gl_FragColor = vec4(mood(vCell.y) * 0.55, 0.5 + 0.42 * edge * edge * edge);
        #include <colorspace_fragment>
      }`, 1);
    // The cut face: mood colour, a bright lip where it meets a hollow, cracks, and shade over undiscovered caves.
    const front = plane(2.03, /* glsl */`
      float h1(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
      void main(){
        ivec2 c = ivec2(floor(vCell)); vec4 me = cellAt(c);
        if (vCell.y > ${ROWS}.0 && c.x >= ${GATE_COLS[0]} && c.x <= ${GATE_COLS[1]}) discard; // the way out
        vec2 f = (floor(fract(vCell) * 32.0) + 0.5) / 32.0;
        vec3 m = mood(vCell.y); vec4 o;
        if (me.r < 0.5) { if (me.b < 0.01) discard; o = vec4(m * 0.4, me.b * 0.72); }
        else {
          float out1 = max(max(-vCell.x, vCell.x - ${COLS}.0), vCell.y - ${ROWS}.0);
          o = vec4(m, out1 > 0.0 ? 0.42 + 0.4 * clamp(out1 / 6.0, 0.0, 1.0) : 0.2 + 0.2 * smoothstep(1.93, 2.03, vCell.y / ${STRIDE * 2}.0));
          float up = (1.0 - wall(c + ivec2(0, -1))) * step(f.y, 0.07);
          float side = max((1.0 - wall(c + ivec2(-1, 0))) * step(f.x, 0.05), (1.0 - wall(c + ivec2(1, 0))) * step(0.95, f.x));
          float down = (1.0 - wall(c + ivec2(0, 1))) * step(0.94, f.y);
          vec3 lip = m * 2.0 + vec3(0.62, 0.5, 0.36);
          o = mix(o, vec4(lip, 0.75), up);
          o = mix(o, vec4(lip * 0.8, 0.5), side * (1.0 - up));
          o = mix(o, vec4(m * 0.2, 0.8), down);
          if (me.g > 0.0) {
            vec2 v = f - 0.38 - 0.24 * vec2(h1(vec2(c) + 3.0), h1(vec2(c) + 7.0)); float r = max(abs(v.x), abs(v.y)), a = atan(v.y, v.x) / 6.2832 + h1(vec2(c)) ;
            a += 0.06 * sin(floor(r * 9.0) * 2.4 + h1(vec2(c)) * 9.0);
            float ray = abs(fract(a * 3.0) - 0.5) / 3.0 * 6.2832 * r;
            if (r < 0.12 + me.g * 0.42 && ray < 0.02 + 0.02 * me.g * (0.55 - r)) o = vec4(m * 0.3, 0.72);
          }
        }
        gl_FragColor = o;
        #include <colorspace_fragment>
      }`, 1);
    this.object.add(this.world.object, back, front, this.track.object, this.decor.object, this.blocks.object);
    this.meadow();
  }

  /** Everything that never changes: the sides, the bottom and the meadow with its trees. */
  private meadow(): void {
    const w = this.world, put = (x: number, y: number, z: number, b: Block | null): void => w.set(x, y, z + BACK, b);
    for (let y = -1; y >= -BOTTOM; y--) {
      const r = Math.floor((-y - 1) / 2);
      for (let x = -SIDE; x < W + SIDE; x++) {
        const inside = x >= 0 && x < W && r < ROWS;
        const shaft = r >= ROWS && x >= GATE_COLS[0] * 2 && x < GATE_COLS[1] * 2 + 2;
        const b: Block = y === -1 ? 'grass' : material(hash(x >> 2, y >> 1) < 0.25 ? STONE : DIRT, Math.min(ROWS - 1, r));
        if (!inside && !shaft) {
          put(x, y, 1, b);
          if (x >= -2 && x < W + 2 || y > -3) put(x, y, 0, b);
        }
        if (x >= -1 && x <= W) put(x, y, -1, y === -1 ? 'grass' : material(DIRT, Math.min(ROWS - 1, r)));
      }
    }
    const hill = (x: number, z: number): number => {
      const far = clamp01((-z - 5) / 12), side = Math.abs(x - W / 2) / 30;
      return Math.max(-1, Math.round(far * (2 + 6 * side) + Math.sin(x * 0.21) * 1.4 * far + Math.sin(x * 0.09 + z * 0.3) * far - 1));
    };
    for (let x = -SIDE; x < W + SIDE; x++) for (let z = -2; z >= -18; z--) {
      const top = hill(x, z);
      put(x, top, z, 'grass');
      for (let y = top - 1; y >= Math.max(-2, top - 2); y--) put(x, y, z, 'dirt');
    }
    const tree = (x: number, z: number, tall: number): void => {
      const y = hill(x, z) + 1;
      for (let i = 0; i < tall; i++) put(x, y + i, z, 'wood');
      for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) for (let k = 0; k < 2; k++) if (k === 0 || (i === 0 || j === 0)) put(x + i, y + tall + k, z + j, 'leaves');
    };
    for (let i = 0; i < 14; i++) {
      const x = -15 + i * 4 + Math.floor(hash(i, 5) * 2);
      if (Math.abs(x - W / 2) > 7 || i % 2) tree(x, Math.abs(x - W / 2) > 7 ? -4 - Math.floor(hash(i, 9) * 9) : -14, 2 + Math.floor(hash(i, 2) * 3));
    }
    // the mine's wooden gantry over the way in
    for (const x of [W / 2 - 6, W / 2 + 5]) for (let y = 0; y < 6; y++) put(x, y, -3, 'wood');
    for (let x = W / 2 - 7; x <= W / 2 + 6; x++) put(x, 6, -3, 'planks');
    for (const x of [W / 2 - 1, W / 2]) put(x, 7, -3, 'yellow');
  }

  update(s: GameState, dt: number): void {
    let changed = false;
    if (s.seed !== this.seed) { this.seed = s.seed; this.decorKey = ''; }
    for (let i = 0; i < this.cells.length; i++) {
      const c = i % COLS, r = (i - c) / COLS;
      const cell = isGate(c, r) ? OPEN : s.grid[i];
      if (cell !== this.cells[i]) { this.cells[i] = cell; this.cell(c, r, cell); changed = true; }
      const solid = cell !== OPEN && cell !== WATER;
      const g = solid ? Math.min(255, Math.round((s.damage[i] / (TOUGHNESS[cell] ?? 3)) * 255)) : 0;
      if (this.data[i * 4] !== (solid ? 255 : 0) || this.data[i * 4 + 1] !== g) {
        this.data[i * 4] = solid ? 255 : 0; this.data[i * 4 + 1] = g;
        this.texture.needsUpdate = true;
      }
    }
    for (const cave of s.caves) {
      const veil = cave.found ? Math.round(255 * (1 - clamp01((s.time - cave.foundAt) / 0.8))) : 255;
      if (this.data[(cave.r * COLS + cave.c) * 4 + 2] === veil) continue;
      for (let y = 0; y < cave.h; y++) for (let x = 0; x < cave.w; x++) this.data[((cave.r + y) * COLS + cave.c + x) * 4 + 2] = veil;
      this.texture.needsUpdate = true;
    }
    this.world.update(dt);

    if (s.depth !== this.railDepth || s.rails.some((v, i) => v !== this.rails[i])) { this.railDepth = s.depth; this.rails.set(s.rails); this.layRails(s.depth); }
    const key = `${s.seed}|${s.depth}|${s.caves.map((c) => +c.found).join('')}`;
    if (changed || key !== this.decorKey) { this.decorKey = key; this.grow(s); }
  }

  private cell(c: number, r: number, cell: number): void {
    const x0 = c * 2, y0 = -(r + 1) * 2, d = depthOf(r);
    for (let dy = 0; dy < 2; dy++) for (let dx = 0; dx < 2; dx++) for (let z = 0; z < 2; z++) {
      let b: Block | null = null;
      if (cell === WATER) b = 'water';
      else if (cell !== OPEN) {
        b = r === 0 && dy === 1 ? 'grass' : material(cell, r);
        if (cell === BEDROCK && r % STRIDE === DEPTH_ROWS) b = dy === 1 ? (['planks', 'cobble', 'black'] as const)[d] : (['wood', 'black', 'black'] as const)[d];
      }
      this.world.set(x0 + dx, y0 + dy, z + BACK, b);
    }
  }

  private layRails(depth: number): void {
    const t = this.track;
    t.begin();
    for (let r = Math.max(0, depth * STRIDE - 5); r < Math.min(ROWS, (depth + 1) * STRIDE + 2); r++) for (let c = 0; c < COLS; c++) {
      const bits = this.rails[r * COLS + c];
      if (!bits) continue;
      const x = c * 2 + 1, y = -(r + 1) * 2;
      t.at(x, y, 0.85);
      for (const side of [-1, 1]) {
        if (!(bits & (side < 0 ? 1 : 2)) && bits & 12) continue;
        t.box(side * 0.5, 0.05, 0, 0.26, 0.1, 1.25, '#8a5a38');
        for (const z of [-0.42, 0.42]) t.box(side * 0.5, 0.15, z, 1, 0.1, 0.11, '#d9dfee');
      }
      for (const [bit, dy] of [[4, 1.5], [8, 0.5]] as const) {
        if (!(bits & bit)) continue;
        for (const dx of [-0.42, 0.42]) t.box(dx, dy, -0.7, 0.12, 1, 0.12, '#d9dfee');
        for (const e of [-0.25, 0.25]) t.box(0, dy + e, -0.74, 1.1, 0.16, 0.1, '#a8703f');
      }
    }
    t.end();
  }

  /** Little plants, roots and shards on the ledges, and the furniture of the caves. */
  private grow(s: GameState): void {
    const b = this.decor, k = this.blocks;
    b.begin(); k.begin();
    const from = Math.max(0, s.depth * STRIDE - 3), to = Math.min(ROWS, (s.depth + 1) * STRIDE + 2);
    const hollow = (c: number, r: number): boolean => c >= 0 && c < COLS && r >= 0 && r < ROWS && this.cells[r * COLS + c] === OPEN;
    const caveAt = (c: number, r: number): Cave | undefined => s.caves.find((v) => c >= v.c && c < v.c + v.w && r >= v.r && r < v.r + v.h);
    for (let r = from; r < to; r++) for (let c = 0; c < COLS; c++) {
      if (!hollow(c, r) || caveAt(c, r) || isGate(c, r)) continue;
      const d = depthOf(r), h = hash(c, r, 7), h2 = hash(c, r, 8), x = c * 2 + 0.4 + h2 * 1.2, floor = -(r + 1) * 2;
      if (!hollow(c, r + 1) && this.cells[(r + 1) * COLS + c] !== WATER && h < 0.5) {
        b.at(x, floor, 0.28, h2 * 3);
        if (d === 0) for (let i = 0; i < 3; i++) b.box((i - 1) * 0.13, 0.13 + i % 2 * 0.06, 0, 0.09, 0.26 + i % 2 * 0.12, 0.09, i % 2 ? '#8fdf62' : '#5cb548', 0, 0, (1 - i) * 0.3);
        else if (d === 1) { b.box(0, 0.13, 0, 0.12, 0.26, 0.12, '#f3ead6').box(0, 0.32, 0, 0.42, 0.16, 0.42, '#35e0c0').box(0, 0.43, 0, 0.26, 0.1, 0.26, '#8ffbe2'); } else b.box(0, 0.2, 0, 0.2, 0.5, 0.2, '#b77bff', 0.2, 0, 0.3).box(0.18, 0.12, 0, 0.14, 0.3, 0.14, '#7df6ff', 0, 0, -0.4);
      }
      if (r > 0 && !hollow(c, r - 1) && h2 < 0.45) {
        b.at(x, -r * 2, 0.3, h * 2);
        const l = 0.3 + h * 0.6;
        if (d === 0) b.box(0, -l / 2, 0, 0.09, l, 0.09, '#d9b48a', 0, 0, 0.15).box(0.16, -l * 0.3, 0, 0.07, l * 0.6, 0.07, '#c99b6d', 0, 0, -0.25);
        else b.box(0, -l * 0.25, 0, 0.34, l * 0.5, 0.34, d === 1 ? '#7c8aa0' : '#5a4a86').box(0, -l * 0.65, 0, 0.18, l * 0.5, 0.18, d === 1 ? '#93a3b8' : '#7a63b8');
      }
    }
    for (const cave of s.caves) if (cave.r + cave.h > from && cave.r < to) this.furnish(cave);
    b.end(); k.end();
  }

  private furnish(v: Cave): void {
    const b = this.decor, k = this.blocks, x0 = v.c * 2, w = v.w * 2, top = -v.r * 2, floor = -(v.r + v.h) * 2, g = v.found ? 0.7 : 0.12;
    const crystal = (x: number, y: number, h: number, c: string, lean: number, up = 1): void => {
      b.at(x, y, 0.45, lean * 2, 1, 0, lean * -up);
      b.box(0, up * h * 0.4, 0, h * 0.3, h * 0.8, h * 0.3, c).box(0, up * h * 0.86, 0, h * 0.18, h * 0.2, h * 0.18, '#ffffff');
    };
    switch (v.kind) {
      case 'burrow':
        for (let i = 0; i < 9; i++) b.at(x0 + 1.2 + i * 0.32, floor + 0.12 + (i % 3) * 0.1, 0.5, i).box(0, 0, 0, 0.9, 0.12, 0.14, i % 2 ? '#f3cf6b' : '#d9a83f', 0, 0, 0.12 * (i % 3 - 1));
        for (let i = 0; i < 6; i++) { const l = 0.5 + hash(i, v.c) * 0.9; b.at(x0 + 0.7 + i * (w - 1.4) / 5, top, 0.4).box(0, -l / 2, 0, 0.12, l, 0.12, '#cf9f6e', 0, 0, (i % 2 - 0.5) * 0.4); }
        k.add('lamp', x0 + w - 1.6, top - 0.75, 0.6, 0.5, 0, 0.3, 0, g); b.at(x0 + w - 1.6, top, 0.6).box(0, -0.25, 0, 0.06, 0.5, 0.06, '#5f4035');
        b.at(x0 + w - 2.4, floor, 0.5).box(0, 0.35, 0, 0.7, 0.7, 0.6, '#a8703f').box(0, 0.75, 0, 0.8, 0.12, 0.7, '#7d543e'); // a snack chest
        k.add('red', x0 + w - 2.55, floor + 0.95, 0.5, 0.28); k.add('orange', x0 + w - 2.2, floor + 0.93, 0.55, 0.24);
        break;
      case 'mushrooms':
        for (let i = 0; i < 6; i++) {
          const h = 1.1 + hash(i, v.r, v.c) * 2.4, x = x0 + 0.9 + i * (w - 1.8) / 5, cap = (['pink', 'purple', 'red'] as const)[i % 3], z = 0.45;
          b.at(x, floor, z).box(0, h / 2, 0, 0.34, h, 0.34, '#fbeedd');
          const e = 0.5 + h * 0.13;
          for (const dx of [-1, 0, 1]) k.add(cap, x + dx * e, floor + h + e * 0.4, z, e, 0, 0, 0, g);
          k.add(cap, x, floor + h + e * 1.3, z, e * 0.98, 0, 0, 0, g);
          b.box(-e * 0.8, h + e * 0.55, e * 0.52, e * 0.4, e * 0.4, 0.05, '#ffffff').box(e * 0.5, h + e * 0.4, e * 0.52, e * 0.3, e * 0.3, 0.05, '#ffffff').box(e * 0.1, h + e * 1.4, e * 0.52, e * 0.35, e * 0.35, 0.05, '#ffffff');
        }
        break;
      case 'lake':
        for (let i = 0; i < 4; i++) crystal(x0 + 1 + i * (w - 2) / 3, top, 0.8 + hash(i, v.c) * 0.7, i % 2 ? '#8fe9ff' : '#58b9ff', (i % 2 - 0.5) * 0.5, -1);
        for (let i = 0; i < 3; i++) b.at(x0 + 1.6 + i * (w - 3) / 2, top - 2 - 0.12, 0.9 + i % 2 * 0.4, i).box(0, 0, 0, 0.9, 0.06, 0.8, '#4fce6a').box(0.1, 0.12, 0, 0.26, 0.2, 0.26, '#ff9fd0').box(0.1, 0.24, 0, 0.12, 0.08, 0.12, '#ffe27a');
        break;
      case 'crystals':
        for (let i = 0; i < 9; i++) crystal(x0 + 0.6 + i * (w - 1.2) / 8, floor, 0.8 + hash(i, v.c, 4) * 1.6, ['#7df6ff', '#c58bff', '#ff8fd0'][i % 3], (hash(i, 3) - 0.5) * 0.9);
        for (let i = 0; i < 5; i++) crystal(x0 + 1 + i * (w - 2) / 4, top, 0.6 + hash(i, v.c, 5) * 0.8, ['#c58bff', '#7df6ff'][i % 2], (hash(i, 6) - 0.5) * 0.7, -1);
        break;
      case 'kingdom':
        for (let i = 0; i < 6; i++) {
          const x = x0 + 1 + i * (w - 2) / 5, h = 1.1 + hash(i, v.c, 9) * 1.5, wide = 1.2, wall = ['#ffe9c7', '#ffc9a8', '#cfe6ff', '#ffe08f'][i % 4], roof = ['#ff6b5e', '#4fa8ff', '#ffb12e', '#8f6bff'][(i + 1) % 4];
          b.at(x, floor, 0.4).box(0, h / 2, 0, wide, h, 0.7, wall);
          for (let n = 0; n < 3; n++) b.box(0, h + 0.13 + n * 0.24, 0, wide * (1.15 - n * 0.38), 0.25, 0.85 - n * 0.2, roof);
          b.box(0, 0.24, 0.36, 0.3, 0.48, 0.04, '#7d4a2f').box(0, h + 0.9, 0, 0.05, 0.5, 0.05, '#fff').box(0.14, h + 1.06, 0, 0.26, 0.16, 0.03, roof);
        }
        for (let i = 0; i < 12; i++) b.at(x0 + 0.5 + i * (w - 1) / 11, top - 0.35 - 0.3 * Math.sin(i * Math.PI / 11 * 3) ** 2, 0.7).box(0, 0, 0, 0.2, 0.24, 0.04, ['#ff6b8a', '#ffd84a', '#5fd08a', '#5fb0ff'][i % 4]);
        break;
    }
  }

  /** Living light in the caves, drawn every frame. */
  shine(s: GameState, h: Halos, bright: Boxes, t: number): void {
    for (const v of s.caves) {
      if (Math.abs(v.depth - s.depth) > 1) continue;
      const x0 = v.c * 2, w = v.w * 2, top = -v.r * 2, floor = -(v.r + v.h) * 2, on = v.found ? clamp01((s.time - v.foundAt) / 0.8) : 0, g = 0.12 + 0.5 * on;
      const tint = { burrow: '#ffb45a', mushrooms: '#ff7ad0', lake: '#4fc8ff', crystals: '#b98bff', kingdom: '#ffd27a' }[v.kind];
      h.add(x0 + w / 2, (top + floor) / 2, 0.6, w * 0.55, tint, g * 0.55);
      if (v.kind === 'kingdom') {
        for (let i = 0; i < 6; i++) {
          const x = x0 + 1 + i * (w - 2) / 5, hh = 1.1 + hash(i, v.c, 9) * 1.5, lit = v.found && s.time - v.foundAt > 0.25 + i * 0.16;
          for (const dx of [-0.32, 0.32]) bright.at(x + dx, floor + hh - 0.3, 0.77).box(0, 0, 0, 0.26, 0.3, 0.03, lit ? '#ffe27a' : '#6b4a3a');
          if (lit) h.add(x, floor + hh - 0.3, 0.9, 0.8, '#ffb84a', 0.3);
          if (i < 5) this.citizen(bright, x + (w - 2) / 10 + (on ? Math.sin(t * 0.9 + i * 2) * 0.25 : 0), floor + (on ? Math.abs(Math.sin(t * 6 + i)) * 0.22 : 0), 1.05, i, t, on);
        }
        continue;
      }
      for (let i = 0; i < 7; i++) { // fireflies, spores, drops of light
        const x = x0 + w * ((hash(i, v.c, 1) + 0.04 * Math.sin(t * 0.7 + i)) % 1), y = floor + (top - floor) * (0.15 + 0.7 * ((hash(i, v.r, 2) + t * 0.05) % 1));
        h.add(x, y, 1, 0.32, tint, (0.25 + 0.9 * on) * (0.6 + 0.4 * Math.sin(t * 3 + i * 1.7)));
      }
      if (v.kind === 'crystals' && on) for (let i = 0; i < 5; i++) h.star(x0 + 0.6 + (i * 2) * (w - 1.2) / 8, floor + 1.1 + hash(i, 4), 1, 0.7, '#ffffff', Math.max(0, Math.sin(t * 2.2 + i * 1.9)) ** 6 * on);
      if (v.kind === 'lake') for (let i = 0; i < 2; i++) { // two shy glowing fish
        const a = t * (0.5 + i * 0.13) + i * 3, x = x0 + w / 2 + Math.sin(a) * w * 0.36, y = floor + 0.9 + i * 1.1 + Math.sin(a * 2.3) * 0.25, dir = Math.cos(a) > 0 ? 1 : -1;
        bright.at(x, y, 1.2, 0, 0.8).box(0, 0, 0, 0.5, 0.28, 0.16, i ? '#ffc04a' : '#ff7fa8').box(-dir * 0.33, 0, 0, 0.18, 0.34, 0.08, i ? '#ff9a2e' : '#ff5a8a').box(dir * 0.16, 0.05, 0.09, 0.07, 0.07, 0.03, '#2a1f45');
        h.add(x, y, 1.3, 0.7, i ? '#ffb03a' : '#ff6a9a', 0.35);
      }
    }
  }
  /** The pebble folk: a round-cornered body, two eyes, a sprout on the head. */
  private citizen(b: Boxes, x: number, y: number, z: number, i: number, t: number, on: number): void {
    const c = ['#7fd6a0', '#ff9f7a', '#8fc0ff', '#ffd36b', '#d79bff'][i % 5], up = on ? 2.3 + Math.sin(t * 11 + i) * 0.5 : 0.3;
    b.at(x, y, z, on ? 0 : 0.6, 0.95);
    b.box(0, 0.3, 0, 0.44, 0.46, 0.34, c).box(-0.12, 0.05, 0, 0.13, 0.1, 0.2, '#5a4a6a').box(0.12, 0.05, 0, 0.13, 0.1, 0.2, '#5a4a6a');
    b.box(-0.1, 0.37, 0.18, 0.07, 0.11, 0.03, '#2a1f45').box(0.1, 0.37, 0.18, 0.07, 0.11, 0.03, '#2a1f45').box(0, 0.24, 0.18, 0.14, 0.05, 0.03, '#a83a4a');
    b.box(0, 0.6, 0, 0.05, 0.16, 0.05, '#4fae4a').box(0.08, 0.69, 0, 0.16, 0.07, 0.1, '#8fe35a');
    for (const s of [-1, 1]) b.box(s * (0.25 + 0.08 * on), 0.3 + 0.16 * on, 0, 0.09, 0.28, 0.1, c, 0, 0, s * -(Math.PI - up) * (on ? 0.35 : 0.1));
  }
}
