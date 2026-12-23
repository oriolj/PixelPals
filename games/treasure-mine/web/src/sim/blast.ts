/**
 * Fizz barrels: any stroke lights one, it blinks, and it opens a wide hole. A blast digs like a pick does (through
 * strike()), so finds only ever jump out of it; bedrock, water, rails and the gate stay as they are. Whoever stands near
 * is rolled over, sooty, and keeps playing. Every barrel goes off once, so chains always end.
 */
import {
  BEDROCK, BLAST, COLS, KIDS, STRIDE, TICK, type Barrel, type GameState, type KidIndex, type Seat,
} from '../contract.ts';
import { strike, throwGem, type DigMemory } from './dig.ts';
import { T } from './tuning.ts';
import { barrelAt, cellAt, clamp, free, toward, type Emit } from './util.ts';

export function light(b: Barrel, by: Seat, seconds: number, chain: number, emit: Emit): void {
  if (b.state === 'gone' || (b.state === 'lit' && b.fuse <= seconds)) return;
  Object.assign(b, { state: 'lit', fuse: seconds, span: seconds, by, chain });
  emit({ type: 'fuse', id: b.id, by, x: b.c + 0.5, y: b.r + 0.5, seconds, chain });
}

export const anyLit = (s: GameState): boolean => s.barrels.some((b) => b.state === 'lit');

export function stepBarrels(s: GameState, m: DigMemory, emit: Emit): void {
  m.slowRest -= TICK;
  for (const b of s.barrels) {
    if (b.state !== 'lit') continue;
    b.fuse = Math.max(0, b.fuse - TICK);
    if (b.fuse === 0) boom(s, m, b, emit);
  }
}

function boom(s: GameState, m: DigMemory, b: Barrel, emit: Emit): void {
  const x = b.c + 0.5, y = b.r + 0.5, by = b.by ?? 0, reach = Math.ceil(BLAST.radius);
  b.state = 'gone';
  const cells: { c: number; r: number }[] = [];
  for (let r = b.r - reach; r <= b.r + reach; r++) for (let c = b.c - reach; c <= b.c + reach; c++) {
    const cell = cellAt(s, c, r);
    if (Math.hypot(c - b.c, r - b.r) <= BLAST.radius && !free(cell) && cell !== BEDROCK && !barrelAt(s, c, r)) cells.push({ c, r });
  }
  emit({ type: 'boom', id: b.id, by, x, y, chain: b.chain, broken: cells.length });
  m.blast = { x, y };
  for (const { c, r } of cells) strike(s, m, c, r, 99, 'blast', emit);
  // Its own treasure: every pair has one gem for each child.
  b.gems.forEach((gem, i) => {
    for (const kid of KIDS) {
      const g = { id: 1000 + b.id * 4 + i * 2 + kid, gem, kid, depth: b.depth, extra: true, state: 'fly' as const, x, y };
      s.gems.push(g);
      throwGem(m, g, (kid ? 1 : -1) * (1.6 + i * 2.2), -5.5 - i);
    }
  });
  m.blast = null;
  let next = 0;
  for (const other of s.barrels) {
    if (other.depth !== b.depth || other.state === 'gone' || Math.hypot(other.c - b.c, other.r - b.r) > BLAST.chain) continue;
    light(other, by, T.blast.chainFuse + 0.14 * next++, b.chain + 1, emit);
  }
  for (const k of KIDS) roll(s, m, k, x, y, emit);
  if (Math.hypot(s.cart.x - x, s.cart.y - 0.4 - y) < BLAST.body) {
    s.cart.tumble = s.cart.soot = 1;
    emit({ type: 'tumble', seat: 0, x: s.cart.x, y: s.cart.y });
  }
  if (m.slowRest <= 0) { s.slow = T.blast.slow; m.slowRest = T.blast.slowEvery; } // once for a whole chain
}

function roll(s: GameState, m: DigMemory, k: KidIndex, x: number, y: number, emit: Emit): void {
  const kid = s.kids[k], dx = kid.x - x, dy = kid.y - 0.4 - y, d = Math.hypot(dx, dy);
  if (d >= BLAST.body) return;
  const push = T.blast.push * (1 - d / (BLAST.body * 1.6));
  kid.vx = (Math.abs(dx) < 0.05 ? (k ? 1 : -1) : dx / Math.max(d, 0.4)) * push;
  kid.vy = Math.min(kid.vy, -T.blast.toss + clamp(dy, -1, 1) * 1.5);
  kid.onGround = false;
  kid.tumble = kid.soot = 1;
  m.kids[k].fall = 0;
  emit({ type: 'tumble', seat: (k + 1) as Seat, x: kid.x, y: kid.y });
}

/** The soot wears off everybody. */
export function stepSoot(s: GameState): void {
  for (const b of [s.cart, ...s.kids]) {
    b.tumble = toward(b.tumble, 0, TICK / T.blast.tumble);
    b.soot = toward(b.soot, 0, TICK / T.blast.soot);
  }
}

/**
 * The gate is opening: what is still hidden on this floor jumps out by itself, one after another, so nothing is ever
 * left behind. Returns true when there is nothing left to wait for.
 */
export function stepSweep(s: GameState, m: DigMemory, emit: Emit): boolean {
  m.sweep -= TICK;
  const f = s.finds.find((q) => q.depth === s.depth && !q.out);
  if (f && m.sweep <= 0) {
    m.sweep = T.sweep;
    m.blast = { x: COLS / 2, y: (s.depth + 1) * STRIDE };
    strike(s, m, f.c, f.r, 99, 'mole', emit);
    m.blast = null;
  }
  return !f && !anyLit(s);
}
