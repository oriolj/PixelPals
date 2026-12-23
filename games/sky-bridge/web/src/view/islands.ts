/** The islands: rock and turf in the block world, scenery and toys around them, water that pours off the rim. */
import type { Block, BlockSwarm, BlockWorld } from '@shared/blocks/contract.ts';
import type { GameState, Island, Prop, Theme, Toy } from '../contract.ts';
import { castleBlocks } from './castle.ts';
import { clamp, hash, type Paint } from './paint.ts';

interface Ground { top: Block; road: Block; under: Block; rock: Block; gems: readonly Block[] }
const GROUND: Record<Theme, Ground> = {
  meadow: { top: 'grass', road: 'sand', under: 'dirt', rock: 'stone', gems: ['coal', 'gold'] },
  sheep: { top: 'grass', road: 'dirt', under: 'dirt', rock: 'stone', gems: ['ruby', 'coal'] },
  waterfall: { top: 'grass', road: 'cobble', under: 'stone', rock: 'stone', gems: ['diamond', 'emerald'] },
  snow: { top: 'snow', road: 'cobble', under: 'snow', rock: 'ice', gems: ['diamond', 'blue'] },
  grove: { top: 'grass', road: 'planks', under: 'dirt', rock: 'dirt', gems: ['purple', 'lamp'] },
  cloud: { top: 'cloud', road: 'white', under: 'cloud', rock: 'cloud', gems: ['pink'] },
  castle: { top: 'grass', road: 'red', under: 'cobble', rock: 'stone', gems: ['gold', 'lamp'] },
  party: { top: 'cloud', road: 'cloud', under: 'cloud', rock: 'cloud', gems: ['pink', 'yellow'] },
};

/** The stream of the waterfall island: two columns wide, from the grass over the front rim. */
export interface Falls { x: number; z: number; top: number }

export function fillIslands(world: BlockWorld, islands: readonly Island[]): Falls | null {
  let falls: Falls | null = null;
  for (const isle of islands) {
    const g = GROUND[isle.theme], soft = g.rock === 'cloud';
    const stream = isle.theme === 'waterfall' ? isle.x0 + 15 : -1;
    if (stream >= 0) falls = { x: stream, z: Math.max(...isle.columns.filter((c) => c.x === stream || c.x === stream + 1).map((c) => c.z)) + 1, top: isle.top };
    for (const c of isle.columns) {
      const road = Math.abs(c.z + 0.5 - isle.cz), n = hash(c.x, c.z);
      const depth = Math.round(soft ? 1 + c.edge * 2.6 + n : 1.6 + c.edge ** 0.8 * 7 + n * 2);
      let top: Block = g.top;
      if (isle.theme === 'castle') top = road < 1.6 ? 'red' : road < 2.6 ? 'gold' : 'grass';
      else if (road < 1.6) top = g.road;
      if (stream >= 0 && (c.x === stream || c.x === stream + 1) && (c.z >= 3 || c.z <= -4)) top = 'water';
      for (let d = 0; d < depth; d++) {
        const ore = d > 1 && hash(c.x, c.z, d) > 0.965;
        const block: Block = d === 0 ? top : ore ? g.gems[Math.floor(n * g.gems.length)] : d === 1 ? g.under : g.rock;
        world.set(c.x, isle.top - 1 - d, c.z, block);
      }
    }
    if (isle.theme === 'castle') world.fill(castleBlocks(isle));
  }
  return falls;
}

/** Scenery that never moves: written once per run. */
export function drawProps(islands: readonly Island[], blocks: BlockSwarm, p: Paint): void {
  for (const isle of islands) for (const prop of isle.props) drawProp(prop, isle, blocks, p);
}

const PETALS = ['#ff6fa5', '#ffd84a', '#ffffff', '#b48bff', '#ff8f5a'];
function drawProp(q: Prop, isle: Island, b: BlockSwarm, p: Paint): void {
  const { x, z, size: s } = q, y = isle.top, n = hash(x, z), turn = n * 6.28;
  switch (q.kind) {
    case 'tree': {
      const leaf: Block = n > 0.8 ? 'pink' : 'leaves';
      for (let i = 0; i < 3; i++) b.add('wood', x, y + (0.3 + i * 0.6) * s, z, 0.6 * s, 0, 0.1, 0);
      b.add(leaf, x, y + 2.5 * s, z, 1.9 * s, 0, turn, 0);
      b.add(leaf, x + 0.7 * s, y + 2.2 * s, z + 0.35 * s, 1.2 * s, 0, turn + 0.5, 0);
      b.add(leaf, x - 0.75 * s, y + 2.35 * s, z - 0.2 * s, 1.15 * s, 0, turn + 1, 0);
      b.add(leaf, x, y + 3.5 * s, z, 1.2 * s, 0, turn + 0.8, 0);
      return;
    }
    case 'pine': {
      b.add('wood', x, y + 0.35 * s, z, 0.6 * s);
      for (let i = 0; i < 4; i++) {
        const w = (2 - i * 0.45) * s;
        p.box.add('#27a18c', x, y + (1 + i * 0.75) * s, z, w, 0.6 * s, w, 0, turn + i * 0.4, 0);
        p.box.add('#f4faff', x, y + (1.36 + i * 0.75) * s, z, w * 0.86, 0.16 * s, w * 0.86, 0, turn + i * 0.4, 0);
      }
      return;
    }
    case 'bush':
      b.add('leaves', x, y + 0.42 * s, z, 0.95 * s, 0, turn, 0);
      b.add('leaves', x + 0.6 * s, y + 0.3 * s, z + 0.15, 0.65 * s, 0, turn + 1, 0);
      for (let i = 0; i < 4; i++) p.ball.add('#ff5a6e', x + Math.cos(turn + i * 1.7) * 0.5 * s, y + (0.4 + (i % 2) * 0.35) * s, z + Math.sin(turn + i * 1.7) * 0.5 * s, 0.17 * s);
      return;
    case 'rock':
      b.add(isle.theme === 'snow' ? 'ice' : 'stone', x, y + 0.4 * s, z, 1.05 * s, 0.1, turn, 0.12);
      b.add('cobble', x + 0.6 * s, y + 0.2 * s, z + 0.3, 0.55 * s, 0, turn + 1, 0.2);
      return;
    case 'flower':
      for (let i = 0; i < 3; i++) {
        const fx = x + (hash(x, i) - 0.5) * 1.1, fz = z + (hash(z, i) - 0.5) * 1.1, h = (0.4 + 0.25 * hash(i, x)) * s, c = PETALS[Math.floor(hash(x, z, i) * 5)];
        p.box.add('#3f9a4a', fx, y + h / 2, fz, 0.07, h, 0.07);
        p.box.add(c, fx, y + h, fz, 0.38 * s, 0.1, 0.14 * s, 0, turn);
        p.box.add(c, fx, y + h, fz, 0.14 * s, 0.1, 0.38 * s, 0, turn);
        p.box.add('#ffe37a', fx, y + h + 0.05, fz, 0.13 * s, 0.1, 0.13 * s, 0, turn, 0, 0.3);
      }
      return;
    case 'lamp':
      p.box.add('#5a4433', x, y + 0.95 * s, z, 0.2, 1.9 * s, 0.2);
      p.box.add('#5a4433', x, y + 0.1, z, 0.5, 0.2, 0.5);
      b.add('lamp', x, y + 2.15 * s, z, 0.62 * s);
      p.box.add('#7a4a8c', x, y + 2.55 * s, z, 0.85 * s, 0.16, 0.85 * s);
      return;
    case 'mushroom':
      p.box.add('#fff0d8', x, y + 0.75 * s, z, 0.55 * s, 1.5 * s, 0.55 * s, 0, turn);
      mushroomCap(p, x, y + 1.6 * s, z, 1.9 * s, turn, n > 0.5 ? '#b45ae0' : '#ff6b5a', 1, 0.12);
      return;
    case 'puff':
      for (let i = 0; i < 4; i++) p.ball.add(i % 2 ? '#ffffff' : '#ffeaf5', x + Math.cos(turn + i * 1.9) * 0.55 * s, y + 0.3 * s + (i % 2) * 0.25, z + Math.sin(turn + i * 1.9) * 0.4 * s, (1.25 - i * 0.12) * s, (0.95 - i * 0.1) * s, (1.1 - i * 0.1) * s, 0, 0, 0, 0.12);
      return;
    case 'fence':
      for (const dx of [-0.8, 0, 0.8]) p.box.add('#c98f55', x + dx, y + 0.4, z, 0.18, 0.8, 0.18);
      for (const dy of [0.3, 0.62]) p.box.add('#e0ab6d', x, y + dy, z, 2, 0.13, 0.1);
      return;
  }
}
function mushroomCap(p: Paint, x: number, y: number, z: number, w: number, turn: number, color: string, squash: number, glow: number): void {
  p.box.add(color, x, y, z, w, 0.42 * squash, w, 0, turn, 0, glow);
  p.box.add(color, x, y + 0.36 * squash, z, w * 0.66, 0.34 * squash, w * 0.66, 0, turn, 0, glow);
  for (let i = 0; i < 4; i++) p.box.add('#fff6e4', x + Math.cos(turn + 0.8 + i * 1.57) * w * 0.42, y + 0.2 * squash, z + Math.sin(turn + 0.8 + i * 1.57) * w * 0.42, w * 0.17, 0.08, w * 0.17, 0, turn, 0, 0.2);
}

const near = (isle: Island, x: number): boolean => isle.x1 > x - 30 && isle.x0 < x + 40;

/** Heaps, toys and running water: everything on the islands that answers or moves. */
export function drawIslands(s: GameState, falls: Falls | null, blocks: BlockSwarm, p: Paint, time: number): void {
  for (const isle of s.layout.islands) {
    if (!near(isle, s.cart.x)) continue;
    for (const h of isle.heaps) {
      const since = s.time - h.hit, wob = since < 0.6 ? Math.sin(since * 34) * (1 - since / 0.6) : 0, sq = 1 - Math.abs(wob) * 0.12;
      for (let i = 0; i < 9; i++) {
        const layer = i < 4 ? 0 : i < 8 ? 1 : 2, a = i * 1.571 + layer * 0.75 + 0.4, r = layer === 0 ? 0.72 : layer === 1 ? 0.5 : 0;
        const lean = wob * 0.1 * (layer + 1);
        blocks.add(h.blocks[i % h.blocks.length], h.x + Math.cos(a) * r + lean, h.top + (0.46 + layer * 0.72) * sq, h.z + Math.sin(a) * r, (0.94 - layer * 0.1) * (1 + Math.abs(wob) * 0.1), wob * 0.12, a + hash(h.id, i) * 0.5, lean * 1.4);
      }
    }
    for (const t of isle.toys) drawToy(t, s.time - t.hit, p, time);
  }
  if (falls && Math.abs(falls.x - s.cart.x) < 45) drawFalls(falls, p, time);
}

function drawToy(t: Toy, since: number, p: Paint, time: number): void {
  const { x, z, top: y } = t, spring = since < 1.2 ? Math.exp(-since * 4) * Math.cos(since * 22) : 0;
  switch (t.kind) {
    case 'spring': return drawSpring(p, x, y, z, 1.3, spring);
    case 'mushroom':
      p.box.add('#fff0d8', x, y + 0.2, z, 0.7, 0.45, 0.7);
      return mushroomCap(p, x, y + 0.5 - spring * 0.22, z, 1.7 + spring * 0.3, 0.3, '#ff4f6d', 1 - spring * 0.4, 0.15);
    case 'geyser': {
      for (let i = 0; i < 6; i++) p.box.add(i % 2 ? '#8391cc' : '#c6d0f5', x + Math.cos(i * 1.05) * 0.75, y + 0.12, z + Math.sin(i * 1.05) * 0.75, 0.5, 0.35, 0.4, 0, -i * 1.05);
      p.box.add('#6fd0ff', x, y + 0.08, z, 1.1, 0.1, 1.1, 0, 0.5, 0, 0.25);
      const power = since < 1.1 ? Math.sin((since / 1.1) * Math.PI) : 0.1 + 0.06 * Math.sin(time * 5 + x);
      for (let i = 0; i < 12; i++) {
        const u = (time * 1.6 + i / 12) % 1, h = u * 4.6 * power, a = i * 2.4;
        p.bubble.add('#dff5ff', x + Math.cos(a) * 0.28 * (0.4 + u), y + 0.2 + h, z + Math.sin(a) * 0.28 * (0.4 + u), 0.25 + 0.45 * u * (0.4 + power), undefined, undefined, 0, 0, 0, 0.3, 0.75 * (1 - u * 0.7));
      }
      return;
    }
    case 'bell': {
      for (const d of [-0.7, 0.7]) p.box.add('#a9713f', x + d, y + 1, z, 0.2, 2, 0.2);
      p.box.add('#8a5a30', x, y + 2.05, z, 1.9, 0.22, 0.3);
      const a = since < 2.5 ? Math.sin(since * 11) * Math.exp(-since * 1.5) * 0.7 : 0, sx = Math.sin(a), cy = Math.cos(a);
      const part = (c: string, d: number, w: number, h: number): void => p.box.add(c, x + sx * d, y + 1.95 - cy * d, z, w, h, w, 0, 0, a, 0.25);
      part('#ffd24a', 0.35, 0.45, 0.35); part('#ffd24a', 0.65, 0.68, 0.35); part('#ffb52e', 0.86, 0.85, 0.12); part('#a8662a', 0.98, 0.2, 0.2);
      return;
    }
    case 'snowman': {
      const hop = since < 0.9 ? Math.abs(Math.sin(since * 7)) * 0.5 * (1 - since / 0.9) : 0, spin = since < 0.9 ? (since / 0.9) * 6.283 : 0;
      const cs = Math.cos(spin), sn = Math.sin(spin), Y = y + hop;
      const on = (c: string, dx: number, dy: number, dz: number, w: number, h = w, d = w): void => p.box.add(c, x + dx * cs + dz * sn, Y + dy, z - dx * sn + dz * cs, w, h, d, 0, spin);
      p.ball.add('#f6fbff', x, Y + 0.5, z, 1.2); p.ball.add('#f6fbff', x, Y + 1.25, z, 0.85); p.ball.add('#ffffff', x, Y + 1.85, z, 0.65);
      on('#ff8f3a', 0, 1.85, 0.42, 0.11, 0.11, 0.35);
      for (const d of [-0.13, 0.13]) on('#26304a', d, 1.98, 0.29, 0.09);
      on('#7a55c8', 0, 1.55, 0.03, 0.66, 0.16, 0.66); on('#2fa39a', 0, 2.18, 0, 0.6, 0.1, 0.6); on('#2fa39a', 0, 2.38, 0, 0.38, 0.36, 0.38);
      for (const d of [-1, 1]) on('#7a5636', d * 0.62, 1.35 + (since < 0.9 ? 0.25 : 0), 0, 0.55, 0.08, 0.08);
    }
  }
}

/** Coils and a striped plate; `kick` 1 = just thrown somebody. */
export function drawSpring(p: Paint, x: number, y: number, z: number, w: number, kick: number, depth = w): void {
  const h = 0.5 + kick * 0.35;
  for (let i = 0; i < 4; i++) p.box.add(i % 2 ? '#e8edf5' : '#aab6cc', x, y + 0.08 + (h * i) / 4, z, w * 0.6, 0.09, depth * 0.6, 0, i * 0.5, 0.1);
  p.box.add('#ff4f6d', x, y + h + 0.08, z, w, 0.16, depth, 0, 0, 0, 0.12);
  p.box.add('#ffe37a', x, y + h + 0.15, z, w * 0.6, 0.08, depth * 0.6, 0, 0, 0, 0.2);
}

function drawFalls(f: Falls, p: Paint, time: number): void {
  const H = 15, x = f.x + 1;
  p.glass.add('#4fb4f5', x, f.top - H / 2 - 0.1, f.z + 0.12, 1.96, H, 0.2, 0, 0, 0, 0.35, 0.75);
  p.glass.add('#bfeaff', x, f.top - 0.08, f.z + 0.1, 2, 0.16, 0.3, 0, 0, 0, 0.4, 0.9);
  for (let i = 0; i < 22; i++) {
    const u = (time * (0.55 + hash(i) * 0.2) + hash(i, 1)) % 1;
    p.glass.add('#ffffff', f.x + 0.15 + hash(i, 2) * 1.7, f.top - 0.4 - u * u * (H - 1), f.z + 0.27, 0.13 + hash(i, 3) * 0.12, 0.7 + u * 1.6, 0.08, 0, 0, 0, 0.5, 0.8 * (1 - u * 0.5));
  }
  for (let i = 0; i < 12; i++) {
    const u = (time * 0.4 + i / 12) % 1;
    p.bubble.add('#f2fbff', x + Math.sin(i * 2.4) * (0.5 + u * 1.6), f.top - H + Math.sin(u * 3.14) * 0.6, f.z + 0.3 + Math.cos(i * 2.4) * u, 0.8 + u * 1.7, undefined, undefined, 0, 0, 0, 0.35, 0.5 * clamp((1 - u) * 1.5));
  }
}
