/** The bridges: blocks that pop into their holes, crooked rows, outlines of what comes next, the big spring. */
import type { BlockSwarm, BlockWorld } from '@shared/blocks/contract.ts';
import { SEAT_COLORS } from '@shared/blocks/index.ts';
import type { Cell, GameState, Row } from '../contract.ts';
import { drawSpring } from './islands.ts';
import { hash, pop, type Paint } from './paint.ts';

const POP = 0.32;
const AHEAD = 3; // rows of clear outlines; the rest of the way is only a faint promise

export class Bridges {
  private written = new Set<Cell>();
  private launched = -99;
  constructor(private world: BlockWorld) {}

  launch(time: number): void { this.launched = time; }

  draw(s: GameState, blocks: BlockSwarm, p: Paint, time: number): void {
    for (const bridge of s.layout.bridges) {
      if (Math.abs(bridge.leg - s.leg) > 1) continue; // written before, or not begun
      for (const route of bridge.routes) {
        let open = 0;
        for (const row of route.rows) {
          if (row.dragon) continue; // the dragon draws its own back
          let missing = false;
          for (const cell of row.cells) {
            if (cell.at < 0) missing = true; else if (!row.spring) this.block(cell, row, s.time, blocks);
          }
          if (!missing || bridge.leg !== s.leg) continue;
          open++;
          for (const cell of row.cells) if (cell.at < 0) ghost(cell, cell.top, open <= AHEAD ? 1 - (open - 1) * 0.28 : 0, s, p, time);
        }
      }
      if (bridge.kind === 'spring') this.spring(bridge.routes[0].rows, bridge.done, p, s.time);
    }
  }

  private block(cell: Cell, row: Row, now: number, blocks: BlockSwarm): void {
    if (this.written.has(cell)) return;
    const age = now - cell.at, k = age < POP ? pop(age / POP) : 1;
    if (!row.bump && age >= POP) {
      this.world.set(cell.x, cell.top - 1, cell.z, cell.block!);
      this.written.add(cell);
      return;
    }
    // Crooked: every block sits a little wrong, so the driver sees which row will make the cart hop.
    const n = row.bump ? hash(cell.x, cell.z) - 0.5 : 0, up = row.bump ? 0.12 + n * 0.22 : 0;
    blocks.add(cell.block!, cell.x + 0.5 + n * 0.12, cell.top - 0.5 + up, cell.z + 0.5, 0.98 * k, n * 0.5, n * 0.5, (hash(cell.z, cell.x) - 0.5) * 0.45, age < POP ? 0.5 * (1 - age / POP) : 0);
  }

  private spring(rows: Row[], ready: boolean, p: Paint, now: number): void {
    const pads = rows.filter((r) => r.spring);
    if (!pads.length) return;
    const a = pads[0], since = now - this.launched, kick = since < 1.5 ? Math.exp(-since * 3) * Math.cos(since * 18) * 2 : ready ? 0.12 * Math.sin(now * 5) : -0.3;
    const x = a.x + pads.length / 2, z = a.z0 + a.width / 2, w = pads.length;
    p.box.add('#7b86a3', x, a.top - 1.05, z, w, 0.3, a.width);
    drawSpring(p, x, a.top - 0.85, z, w * 0.98, kick, a.width * 0.98);
    // three chevrons that say "up"
    for (let i = 0; i < 3; i++) {
      const on = ready ? (now * 1.6 - i / 3) % 1 : 0, y = a.top + 0.9 + i * 0.75;
      if (!ready || since < 3) continue;
      for (const d of [-1, 1]) p.box.add('#ffe37a', x + d * 0.42, y, z - a.width / 2 - 0.2, 1.05, 0.26, 0.2, 0, 0, d * -0.7, 0.3 + 0.7 * (1 - on));
    }
  }
}

/** The outline of a missing block. strength 0 = only a faint tile. */
export function ghost(cell: Cell, top: number, strength: number, s: GameState, p: Paint, time: number): void {
  const x = cell.x + 0.5, z = cell.z + 0.5, y = top - 0.5;
  if (!strength) { p.glass.add('#ffffff', x, top - 0.1, z, 0.5, 0.08, 0.5, 0, 0, 0, 0.5, 0.22); return; }
  let color = '#ffffff';
  for (const i of [0, 1] as const) {
    const h = s.kids[i].present ? s.kids[i].hint : null;
    if (h?.act === 'place' && Math.abs(h.x - x) < 0.1 && Math.abs(h.z - z) < 0.1) color = SEAT_COLORS[i + 1];
  }
  const mine = color !== '#ffffff', beat = 0.5 + 0.5 * Math.sin(time * 5 - cell.x * 0.7);
  p.glass.add(color, x, y, z, 0.92, 0.92, 0.92, 0, 0, 0, 0.6, (cell.coming ? 0.55 : mine ? 0.42 : 0.16 + beat * 0.08) * strength);
  const t = mine ? 0.12 : 0.075, a = (mine ? 1 : 0.75) * strength, e = 0.47;
  for (const d of [-e, e]) {
    p.glass.add(color, x, top - 0.03, z + d, 1, t, t, 0, 0, 0, 0.8, a);
    p.glass.add(color, x + d, top - 0.03, z, t, t, 1, 0, 0, 0, 0.8, a);
    p.glass.add(color, x + d, y, z + e, t, 0.95, t, 0, 0, 0, 0.8, a * 0.8);
  }
}
