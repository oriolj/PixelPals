/** What lies in the yard: nodes to mine, loose blocks, cushions, and the soft arrows that say where to go. */
import { SEAT_COLORS, type BlockSwarm } from '@shared/blocks/contract.ts';
import type { GameState, MineNode } from '../contract.ts';
import { arc, clamp, hash, type Draw } from './draw.ts';

export const KID_COLORS = [SEAT_COLORS[1], SEAT_COLORS[2]] as const;
const kidColors = (kid: 0 | 1 | 2): readonly string[] => (kid === 2 ? KID_COLORS : [KID_COLORS[kid]]);

/** [x, y, z, size, what]: bottom first, so hits take away from the top. 'core' is the block that pops out. */
type Lump = readonly [number, number, number, number, 'wood' | 'leaves' | 'stone' | 'planks' | 'core'];
const SHAPES: Record<MineNode['kind'], readonly Lump[]> = {
  tree: [
    [0, 0.35, 0, 0.7, 'wood'], [0, 1.05, 0, 0.7, 'wood'], [0, 1.95, 0, 1.3, 'leaves'], [-0.72, 1.85, 0.2, 0.85, 'leaves'], [0.72, 1.8, -0.1, 0.9, 'leaves'],
    [0.15, 1.75, 0.72, 0.8, 'leaves'], [0.45, 2.05, 0.62, 0.42, 'core'], [-0.62, 2.0, 0.62, 0.42, 'core'], [0, 2.8, 0, 0.85, 'leaves'], [0.1, 3.3, 0, 0.42, 'core'],
  ],
  rock: [
    [0, 0.45, 0, 1.15, 'stone'], [-0.72, 0.3, 0.2, 0.7, 'stone'], [0.72, 0.32, 0.12, 0.75, 'core'], [0.1, 0.3, 0.7, 0.7, 'core'],
    [-0.2, 1.2, 0, 0.72, 'core'], [0.4, 1.1, 0.1, 0.5, 'stone'],
  ],
  crate: [[0, 0.62, 0, 1.24, 'planks'], [-0.3, 1.36, 0.1, 0.56, 'core'], [0.32, 1.38, -0.12, 0.56, 'core'], [0.05, 1.75, 0, 0.5, 'core']],
  boulder: [
    [0, 0.8, 0, 1.8, 'stone'], [-1.15, 0.5, 0.15, 1.1, 'stone'], [1.15, 0.55, 0.1, 1.15, 'stone'], [0.2, 0.4, 1.0, 0.95, 'core'], [-0.75, 0.4, 0.95, 0.75, 'core'],
    [0.95, 1.25, 0.1, 0.7, 'core'], [-0.85, 1.35, 0, 0.8, 'core'], [-0.1, 2.0, 0.05, 1.05, 'core'], [0.6, 1.95, 0.1, 0.6, 'stone'], [-0.1, 2.75, 0, 0.6, 'core'],
  ],
};

function drawNode(n: MineNode, swarm: BlockSwarm, draw: Draw, time: number): void {
  const shape = SHAPES[n.kind], harm = clamp(n.hits / n.need);
  const wob = n.shake * Math.sin(time * 55 + n.id), size = 1 - harm * 0.14 + n.shake * 0.08;
  // The first lump always stays until the burst.
  const left = Math.max(1, Math.ceil(shape.length * (1 - harm * 0.6)));
  const spin = (hash(n.id, 5) - 0.5) * 0.5;
  for (let i = 0; i < left; i++) {
    const [lx, ly, lz, s, what] = shape[i];
    const lean = ly * wob * 0.09;
    const x = n.x + lx * size + lean, y = ly * size, z = n.z + lz * size;
    const twinkle = what === 'core' && n.kind === 'boulder' ? 0.25 + 0.25 * Math.sin(time * 4 + i) : what === 'core' ? 0.12 : 0;
    swarm.add(what === 'core' ? n.block : what, x, y, z, s * size, 0, i ? spin * (i % 3) : 0, wob * 0.08, twinkle);
    if (harm > 0 && what !== 'leaves' && s > (harm > 0.5 ? 0.65 : 1)) draw.crack.add('#fff', x, y, z, s * size * 1.015, undefined, undefined, 0, i ? spin * (i % 3) : 0, wob * 0.08);
  }
  // Whose is it? A ribbon round it, a ring on the ground.
  const mine = kidColors(n.kid), r = n.r + 0.45;
  draw.round.add(mine[0], n.x, 0.02, n.z, r);
  draw.ring.add(mine[0], n.x, 0.03, n.z, r * (1 + n.shake * 0.12));
  if (mine[1]) draw.ring.add(mine[1], n.x, 0.035, n.z, r * 1.16);
  if (n.kind === 'tree') draw.solid.add(mine[0], n.x + wob * 0.06, 0.95 * size, n.z, 0.8 * size, 0.3, 0.8 * size);
  else if (n.kind === 'crate') {
    draw.solid.add(mine[0], n.x, 0.62 * size, n.z, 1.3 * size, 0.24, 1.3 * size, 0, 0, wob * 0.08);
    draw.solid.add(mine[0], n.x, 0.62 * size, n.z, 0.24, 1.28 * size, 1.3 * size, 0, 0, wob * 0.08);
  } else {
    // A little flag on a stick, beside the rock.
    const flags = n.kind === 'boulder' ? mine : [mine[0]];
    flags.forEach((c, i) => {
      const fx = n.x + (i ? 1 : -1) * (n.r + 0.2);
      draw.solid.add('#f4f0e6', fx, 0.75, n.z + 0.35, 0.1, 1.5, 0.1);
      draw.solid.add(c, fx + 0.3, 1.32, n.z + 0.35 + Math.sin(time * 4 + n.id) * 0.03, 0.58, 0.4, 0.07, 0, Math.sin(time * 4 + n.id) * 0.25, 0);
    });
  }
  if (n.kind === 'boulder') {
    for (let i = 0; i < 6; i++) {
      const k = (time * 0.7 + hash(n.id, i)) % 1, a = hash(i, 9) * 6.28 + time * 0.3;
      draw.bright.add(i % 2 ? '#fff6c0' : '#ffffff', n.x + Math.cos(a) * 1.5, 0.6 + hash(i, 4) * 2.2, n.z + Math.sin(a) * 1.3 + 0.3, 0.17 * arc(k), undefined, undefined, 0, time * 2, Math.PI / 4);
    }
  }
}

export function drawYard(s: GameState, swarm: BlockSwarm, rocks: BlockSwarm, draw: Draw): void {
  for (const n of s.nodes) if (!n.gone) drawNode(n, rocks, draw, s.time);
  for (const b of s.loose) {
    const pop = clamp(b.age / 0.15), rest = b.y < 0.05 ? 1 : 0;
    const bob = rest * (0.18 + Math.sin(s.time * 4 + b.id) * 0.1);
    swarm.add(b.block, b.x, b.y + 0.32 + bob, b.z, 0.55 * pop, rest ? 0 : b.age * 7, b.age * 1.6 + b.id, 0, 0.15);
    draw.ring.add(KID_COLORS[b.kid], b.x, 0.03, b.z, 0.62 + Math.sin(s.time * 5 + b.id) * 0.05);
  }
  for (const c of s.cushions) {
    const q = 1 - c.squash * 0.55, w = 1 + c.squash * 0.25, tint = KID_COLORS[c.kid];
    // They only lie about at night: a glow of their own keeps the colour of the child.
    draw.bright.add(tint, c.x, 0.28 * q, c.z, 1.5 * w, 0.5 * q, 1.5 * w, 0, 0, 0, 0.75);
    draw.solid.add('#fff4e0', c.x, 0.3 * q, c.z, 1.62 * w, 0.14 * q, 1.62 * w);
    draw.solid.add('#fff4e0', c.x, 0.55 * q, c.z, 0.24, 0.1, 0.24);
    draw.ring.add(tint, c.x, 0.03, c.z, 1.25);
  }
  for (const i of [0, 1] as const) {
    const k = s.kids[i];
    if (!k.present || !k.hint || k.action === 'cheer' || (s.phase !== 'day' && s.phase !== 'build' && s.phase !== 'night')) continue;
    const { x, z } = k.hint;
    const n = s.nodes.find((m) => !m.gone && Math.hypot(m.x - x, m.z - z) < 0.2);
    const y = n ? { tree: 3.9, rock: 1.9, crate: 2.3, boulder: 3.4 }[n.kind] : s.phase === 'night' ? 2.5 : 1.3;
    // Both children may want the same thing: side by side then.
    const other = s.kids[1 - i].hint;
    const aside = s.kids[1 - i].present && other && Math.hypot(other.x - x, other.z - z) < 0.6 ? (i ? 0.7 : -0.7) : 0;
    draw.arrow.add(KID_COLORS[i], x + aside, y + Math.abs(Math.sin(s.time * 4)) * 0.45, z, 0.75);
  }
}
