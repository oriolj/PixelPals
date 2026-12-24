/** The mountain: strokes, what comes out of the rock, the children, their finds and the animals behind them. */
import {
  ANIMALS, BEDROCK, COLS, DEPTH_ROWS, FOSSILS, KIDS, lookOf, LAMP_RADIUS, LAMPS, OPEN, PIECES, STRIDE, TICK, TOUGHNESS, WATER,
  type Animal, type Cell, type Find, type GameState, type Gem, type KidIndex, type Seat, type SeatInput, type Who,
} from '../contract.ts';
import { T } from './tuning.ts';
import { light } from './blast.ts';
import { at, barrelAt, cellAt, cellOf, clamp, flood, free, pathTo, sign, solid, toward, type Dir, type Emit } from './util.ts';

/** What the simulation remembers and nobody else needs to see. */
export interface DigMemory {
  kids: [KidMemory, KidMemory];
  gemAge: Map<number, number>;
  joined: Set<number>;       // animals that caught up with their child
  sinceFind: number; sinceWork: number;
  moleTarget: Find | null; sinceMole: number;
  /** What a blast throws out: gems fly off with a speed before they turn to their child. */
  thrown: Map<number, { vx: number; vy: number }>;
  blast: { x: number; y: number } | null; // where it is going off, during strike()
  slowRest: number; sweep: number;
}
interface KidMemory { stroke: number; whack: number; wanted: number; clonk: number; fall: number; bank: number; carrying: number; trail: { x: number; y: number }[] }

export const createDigMemory = (): DigMemory => ({
  kids: KIDS.map(() => ({ stroke: 0, whack: 0, wanted: 0, clonk: 0, fall: 0, bank: 0, carrying: 0, trail: [] })) as unknown as DigMemory['kids'],
  gemAge: new Map(), joined: new Set(), sinceFind: 0, sinceWork: 0, moleTarget: null, sinceMole: 0,
  thrown: new Map(), blast: null, slowRest: 0, sweep: 0,
});

// ---- rock --------------------------------------------------------------------

/** Returns true when it broke. */
export function strike(s: GameState, m: DigMemory, c: number, r: number, power: number, who: Who, emit: Emit): boolean {
  const cell = cellAt(s, c, r) as Cell;
  if (free(cell) || cell === BEDROCK) return false;
  const i = at(c, r);
  const barrel = barrelAt(s, c, r);
  if (barrel) {
    if (s.phase === 'descend') barrel.state = 'gone'; // the lift goes straight through
    else {
      if (barrel.state === 'lit') emit({ type: 'hit', who, c, r, cell });
      else if (typeof who === 'number') light(barrel, who as Seat, T.blast.fuse, 0, emit);
      return false;
    }
  }
  if (who !== 'mole') m.sinceWork = 0;
  s.damage[i] = Math.min(TOUGHNESS[cell], s.damage[i] + power);
  if (s.damage[i] < TOUGHNESS[cell]) { emit({ type: 'hit', who, c, r, cell }); return false; }
  s.grid[i] = OPEN;
  s.damage[i] = 0;
  emit({ type: 'dig', who, c, r, cell });
  for (const f of s.finds) if (!f.out && f.c === c && f.r === r) uncover(s, m, f, emit);
  for (const cave of s.caves) {
    if (cave.found || c < cave.c - 1 || c > cave.c + cave.w || r < cave.r - 1 || r > cave.r + cave.h) continue;
    // Diagonal corners do not open it.
    if ((c < cave.c || c >= cave.c + cave.w) && (r < cave.r || r >= cave.r + cave.h)) continue;
    cave.found = true;
    cave.foundAt = s.time;
    emit({ type: 'cave', kind: cave.kind, x: cave.c + cave.w / 2, y: cave.r + cave.h / 2 });
  }
  return true;
}

function uncover(s: GameState, m: DigMemory, f: Find, emit: Emit): void {
  const x = f.c + 0.5, y = f.r + 0.5;
  f.out = f.lit = true;
  m.sinceFind = 0;
  if (f.kind === 'vein') {
    for (const kid of KIDS) {
      const gem: Gem = { id: f.id * 2 + kid, gem: f.gem, kid, depth: f.depth, extra: false, state: 'fly', x: x + (kid ? 0.2 : -0.2), y };
      s.gems.push(gem);
      if (m.blast) throwGem(m, gem, clamp((x - m.blast.x) * 2.4, -4, 4) + (kid ? 1 : -1), -4 + clamp((y - m.blast.y) * 1.5, -2, 2));
    }
    emit({ type: 'vein', gem: f.gem, x, y });
  } else if (f.kind === 'animal') {
    const animal = s.animals.find((a) => a.depth === f.depth && a.kid === f.kid)!;
    animal.awake = true;
    animal.wokeAt = s.time;
    emit({ type: 'wake', kid: f.kid, animal: animal.kind, x, y });
  } else {
    const found = s.bones[f.depth];
    found[f.piece] = true;
    const count = found.filter(Boolean).length;
    s.stars += count === PIECES ? 5 : 1;
    emit({ type: 'bone', depth: f.depth, piece: f.piece, bone: FOSSILS[f.depth].pieces[f.piece], count, x, y });
  }
}
export function throwGem(m: DigMemory, g: Gem, vx: number, vy: number): void { m.thrown.set(g.id, { vx, vy }); }

/** Animals wait in their cells until somebody digs them out. */
export const createAnimals = (finds: readonly Find[]): Animal[] => finds.filter((f) => f.kind === 'animal').map((f) => ({
  id: f.id, kind: ANIMALS[lookOf(f.depth)], kid: f.kid, depth: f.depth, awake: false, wokeAt: -1,
  x: f.c + 0.5, y: f.r + 1, facing: f.kid ? -1 : 1, speed: 0,
}));

// ---- the children --------------------------------------------------------------

export function stepKid(s: GameState, m: DigMemory, k: KidIndex, input: SeatInput, emit: Emit): void {
  const kid = s.kids[k], mem = m.kids[k], K = T.kid;
  kid.swing = toward(kid.swing, 0, TICK / 0.25);
  kid.whack = toward(kid.whack, 0, TICK / 0.45);
  mem.stroke -= TICK; mem.whack -= TICK; mem.wanted -= TICK; mem.clonk -= TICK;

  // Which way does the stick point, and is there rock there?
  const ax = Math.abs(input.x), ay = Math.abs(input.y);
  const hx: Dir | null = ax > 0.35 ? { x: sign(input.x), y: 0 } : null;
  const hy: Dir | null = ay > 0.35 ? { x: 0, y: sign(input.y) } : null;
  const [first, second] = ax >= ay ? [hx, hy] : [hy, hx];
  if (hx) kid.facing = hx.x as 1 | -1;
  const wanted = first && rockAt(s, kid, first) ? first : second && rockAt(s, kid, second) ? second : first;
  kid.dir = wanted ?? (rockAt(s, kid, kid.dir) ? kid.dir : { x: kid.facing, y: 0 });
  const target = rockAt(s, kid, kid.dir);

  if (input.aPressed) mem.wanted = K.buffer;
  if (mem.wanted > 0 && mem.whack <= 0) {
    mem.wanted = 0;
    mem.whack = K.whackCooldown;
    if (target) bigWhack(s, m, k, target, emit);
    else if (kid.onGround || kid.swimming) { kid.vy = -K.jump; kid.onGround = false; emit({ type: 'jump', kid: k }); }
    else { kid.vy = Math.min(kid.vy, -K.flap); mem.fall = 0; kid.balloon = Math.max(kid.balloon, 0.6); emit({ type: 'jump', kid: k }); }
  } else if (wanted && target && mem.stroke <= 0 && mem.whack <= 0.1) {
    mem.stroke = K.stroke;
    kid.swing = 1;
    if (cellAt(s, target.c, target.r) === BEDROCK) clonk(k, mem, target, emit);
    else strike(s, m, target.c, target.r, 1, (k + 1) as Who, emit);
  }
  move(s, kid, mem, k, hx, hy, input, emit);
  const last = mem.trail[mem.trail.length - 1];
  if (!last || Math.hypot(last.x - kid.x, last.y - kid.y) > 0.08) {
    mem.trail.push({ x: kid.x, y: kid.y });
    if (mem.trail.length > 90) mem.trail.shift();
  }
}

function clonk(kid: KidIndex, mem: KidMemory, p: { c: number; r: number }, emit: Emit): void {
  if (mem.clonk > 0) return;
  mem.clonk = 0.35;
  emit({ type: 'clonk', kid, ...p });
}

function bigWhack(s: GameState, m: DigMemory, k: KidIndex, p: { c: number; r: number }, emit: Emit): void {
  const kid = s.kids[k], { x, y } = kid.dir, who = (k + 1) as Who;
  kid.whack = kid.swing = 1;
  emit({ type: 'whack', kid: k, x: p.c + 0.5, y: p.r + 0.5 });
  if (cellAt(s, p.c, p.r) === BEDROCK) return clonk(k, m.kids[k], p, emit);
  strike(s, m, p.c, p.r, T.kid.whackPower, who, emit);
  strike(s, m, p.c + x, p.r + y, T.kid.whackPower - 1, who, emit);
  strike(s, m, p.c + y, p.r + x, 1, who, emit);
  strike(s, m, p.c - y, p.r - x, 1, who, emit);
}

/** The rock right in front of the body in a direction, if it touches it. */
function rockAt(s: GameState, kid: GameState['kids'][0], d: Dir): { c: number; r: number } | null {
  const K = T.kid;
  const c = d.x ? Math.floor(kid.x + d.x * (K.half + K.reach)) : Math.floor(kid.x);
  const r = d.y > 0 ? Math.floor(kid.y + K.reach) : d.y < 0 ? Math.floor(kid.y - K.height - K.reach) : Math.floor(kid.y - K.height / 2);
  return (d.x || d.y) && solid(s, c, r) ? { c, r } : null;
}

const hitsRock = (s: GameState, x: number, y: number): boolean => {
  const e = 1e-6, K = T.kid;
  for (const cx of [x - K.half + e, x + K.half - e]) for (const cy of [y - K.height + e, y - e]) if (solid(s, Math.floor(cx), Math.floor(cy))) return true;
  return false;
};

function move(s: GameState, kid: GameState['kids'][0], mem: KidMemory, k: KidIndex, hx: Dir | null, hy: Dir | null, input: SeatInput, emit: Emit): void {
  const K = T.kid;
  const c = Math.floor(kid.x), r = Math.floor(kid.y - K.height / 2);
  const wet = cellAt(s, c, r) === WATER;
  if (wet && !kid.swimming) emit({ type: 'splash', kid: k, x: kid.x, y: kid.y - 0.4 });
  kid.swimming = wet;
  const up = hy?.y === -1, down = hy?.y === 1;

  // Rolled over by a blast they fly a little way before the stick has its full say again.
  kid.vx = toward(kid.vx, input.x * (wet ? K.swim : K.speed * (input.pace ?? 1)), (kid.tumble > 0.45 ? K.accel * 0.4 : K.accel) * TICK);
  // Round the corners: a body half in a tunnel slides into line with it instead of catching on the rock.
  const nudge = K.align * TICK;
  let lined = false;
  if (hy && !hx && free(cellAt(s, c, r + hy.y))) {
    const x = toward(kid.x, clamp(kid.x, c + K.half, c + 1 - K.half), nudge);
    if (!hitsRock(s, x, kid.y)) kid.x = x;
  }
  if (hx && free(cellAt(s, c + hx.x, r)) && hitsRock(s, kid.x + hx.x * 0.1, kid.y)) {
    const y = toward(kid.y, clamp(kid.y, r + K.height + 0.02, r + 1), nudge);
    if (!hitsRock(s, kid.x, y)) { lined = kid.y !== y; kid.y = y; }
  }

  if (up && !lined) { // the balloon
    if (kid.balloon < 0.05) emit({ type: 'balloon', kid: k });
    kid.balloon = toward(kid.balloon, 1, TICK / 0.15);
    kid.vy = toward(kid.vy, -K.lift, 40 * TICK);
    mem.fall = 0;
  } else if (wet) {
    kid.balloon = toward(kid.balloon, 0, TICK / 0.2);
    const deep = cellAt(s, c, r - 1) === WATER;
    const surface = r + 0.62;
    kid.vy = toward(kid.vy, down ? 2.4 : deep ? -2 : clamp((surface - kid.y) * 6, -2, 2), 30 * TICK);
    mem.fall = 0;
  } else {
    kid.vy = lined ? 0 : kid.vy + K.gravity * TICK;
    mem.fall = kid.vy > 0 ? mem.fall + kid.vy * TICK : 0;
    const soft = mem.fall > K.longFall;
    if (soft && kid.balloon < 0.05) emit({ type: 'balloon', kid: k });
    kid.balloon = toward(kid.balloon, soft ? 1 : 0, TICK / 0.18);
    kid.vy = Math.min(kid.vy, soft ? Math.max(K.softFall, kid.vy - 50 * TICK) : 11);
  }

  const x = kid.x + kid.vx * TICK;
  if (hitsRock(s, x, kid.y)) {
    const side = sign(kid.vx);
    const wall = side > 0 ? Math.floor(x + K.half) - K.half : Math.floor(x - K.half) + 1 + K.half;
    if (side && Math.abs(wall - kid.x) < 0.2 && !hitsRock(s, wall, kid.y)) kid.x = wall;
    kid.vx = 0;
  } else kid.x = x;

  const y = kid.y + kid.vy * TICK;
  const was = kid.onGround;
  kid.onGround = false;
  if (hitsRock(s, kid.x, y)) {
    if (kid.vy > 0) {
      const floor = Math.floor(y);
      if (!hitsRock(s, kid.x, floor)) kid.y = floor;
      kid.onGround = true;
      if (!was && kid.vy > 3) emit({ type: 'land', kid: k, x: kid.x, y: kid.y });
      mem.fall = 0;
    } else {
      const roof = Math.floor(y - K.height) + 1 + K.height;
      if (!hitsRock(s, kid.x, roof)) kid.y = roof;
    }
    kid.vy = 0;
  } else kid.y = y;
}

// ---- finds -----------------------------------------------------------------------

export function stepGems(s: GameState, m: DigMemory, emit: Emit, hurry = false): void {
  const G = T.gem;
  const held: [number, number] = [0, 0];
  for (const g of s.gems) {
    if (g.state === 'banked') continue;
    const kid = s.kids[g.kid];
    const age = (m.gemAge.get(g.id) ?? 0) + TICK;
    m.gemAge.set(g.id, age);
    if (g.state === 'fly') {
      const v = m.thrown.get(g.id);
      if (v) {
        v.vy += 16 * TICK;
        g.x = clamp(g.x + v.vx * TICK, 0.3, COLS - 0.3);
        g.y = clamp(g.y + v.vy * TICK, g.depth * STRIDE - 0.3, g.depth * STRIDE + DEPTH_ROWS - 0.2);
        if (age > T.blast.fly) m.thrown.delete(g.id);
        continue;
      }
      if (age < G.popTime) { g.y -= (1 - age / G.popTime) * 4 * TICK; g.x += (g.kid ? 1.4 : -1.4) * TICK; continue; }
      if (glide(g, kid.x, kid.y - 1.1, (G.speed + age * 6) * TICK)) {
        g.state = 'carried';
        emit({ type: 'pickup', kid: g.kid, x: g.x, y: g.y });
      }
    } else if (g.state === 'carried') {
      const n = held[g.kid]++; // each one lags a little more: a wobbly tower
      const ease = 1 - Math.exp(-TICK * (28 - Math.min(16, n * 3)));
      g.x += (kid.x - g.x) * ease;
      g.y += (kid.y - 1.05 - n * 0.3 - g.y) * ease;
    } else if (glide(g, s.cart.x, s.cart.y - 0.6, (G.hop + age * 5) * TICK)) {
      g.state = 'banked';
      s.banked[g.kid]++;
      emit({ type: 'bank', kid: g.kid, gem: g.gem, x: g.x, y: g.y });
    }
  }
  for (const k of KIDS) {
    const kid = s.kids[k], mem = m.kids[k];
    kid.carried = held[k];
    mem.carrying = held[k] ? mem.carrying + TICK : 0;
    mem.bank -= TICK;
    const near = Math.hypot(kid.x - s.cart.x, kid.y - s.cart.y) < G.bankRange;
    if (held[k] && mem.bank <= 0 && (near || hurry || mem.carrying > G.patience)) {
      // From the top of the tower.
      const top = s.gems.findLast((g) => g.kid === k && g.state === 'carried')!;
      top.state = 'hop';
      m.gemAge.set(top.id, 0);
      mem.bank = G.bankGap;
    }
  }
}
function glide(g: Gem, x: number, y: number, step: number): boolean {
  const dx = x - g.x, dy = y - g.y, d = Math.hypot(dx, dy);
  if (d <= step) { g.x = x; g.y = y; return true; }
  g.x += (dx / d) * step; g.y += (dy / d) * step;
  return false;
}

/** Awake animals walk to their child, then trot along exactly where the child went. */
export function stepAnimals(s: GameState, m: DigMemory): void {
  const place = [0, 0];
  for (const a of s.animals) {
    if (!a.awake) continue;
    const kid = s.kids[a.kid], trail = m.kids[a.kid].trail;
    const gap = T.animal.gap * ++place[a.kid];
    const x0 = a.x;
    const joined = m.joined.has(a.id), to = joined ? trailPoint(trail, kid, gap) : kid;
    const d = Math.hypot(to.x - a.x, to.y - a.y);
    if (joined && (d < 0.35 || cellOf(a) === cellOf(to) || s.phase === 'descend')) {
      const step = Math.min(1, (T.animal.speed * 2 * TICK) / Math.max(d, 1e-6));
      a.x += (to.x - a.x) * step;
      a.y += (to.y - a.y) * step;
    } else if (cellOf(a) === cellOf(kid)) m.joined.add(a.id);
    else if (s.time - a.wokeAt > 0.9) {
      const { prev } = flood(cellOf(a), (cell) => (free(cell) ? 1 : Infinity), s.grid);
      const next = pathTo(prev, cellOf(to))[0];
      if (next !== undefined) {
        const step = T.animal.speed * (joined ? 1.6 : 1) * TICK;
        a.x = toward(a.x, (next % COLS) + 0.5, step);
        a.y = toward(a.y, Math.floor(next / COLS) + 1, step);
      } else a.y = Math.floor(a.y - 0.4) + 1; // no way yet: it waits until somebody digs one
    }
    a.speed = Math.abs(a.x - x0) / TICK;
    if (Math.abs(a.x - x0) > 0.004) a.facing = a.x > x0 ? 1 : -1;
  }
}
/** The point `gap` cells back along the trail. */
function trailPoint(trail: readonly { x: number; y: number }[], kid: { x: number; y: number }, gap: number): { x: number; y: number } {
  let left = gap, px = kid.x, py = kid.y;
  for (let i = trail.length - 1; i >= 0; i--) {
    const d = Math.hypot(trail[i].x - px, trail[i].y - py);
    if (d >= left) return { x: px + ((trail[i].x - px) * left) / d, y: py + ((trail[i].y - py) * left) / d };
    left -= d; px = trail[i].x; py = trail[i].y;
  }
  return { x: px, y: py };
}

// ---- light, help and the gate ------------------------------------------------------

export function stepLight(s: GameState, m: DigMemory, emit: Emit): void {
  const hidden = s.finds.filter((f) => f.depth === s.depth && !f.out && !f.lit);
  const near = (f: Find, b: { x: number; y: number }, radius: number): boolean => Math.hypot(f.c + 0.5 - b.x, f.r + 0.9 - b.y) < radius;
  const light = (f: Find): void => { f.lit = true; emit({ type: 'reveal', id: f.id, x: f.c + 0.5, y: f.r + 0.5 }); };
  for (const f of hidden) if (near(f, s.cart, LAMP_RADIUS) || s.kids.some((k) => near(f, k, T.kidLight))) light(f);
  // Nothing found for a while and nothing in sight: the closest one gives itself away.
  if (m.sinceFind > T.hintAfter && !s.finds.some((f) => f.depth === s.depth && f.lit && !f.out && f.kind !== 'bone')) {
    const shy = hidden.filter((f) => !f.lit && f.kind !== 'bone');
    if (shy.length) light(closest(s, shy));
  }
}
const closest = (s: GameState, finds: readonly Find[]): Find => {
  const d = (f: Find): number => Math.min(...s.kids.map((k) => Math.hypot(f.c + 0.5 - k.x, f.r + 0.9 - k.y)));
  return finds.reduce((a, b) => (d(b) < d(a) ? b : a));
};

export function stepMole(s: GameState, m: DigMemory, emit: Emit): void {
  const M = T.mole, mole = s.mole;
  m.sinceFind += TICK; m.sinceWork += TICK; m.sinceMole += TICK;
  if (!s.helper) return; // switched off: the clocks still run, the sparkle needs them
  if (mole.active) {
    mole.t += TICK;
    if (m.moleTarget && mole.t > M.dig) {
      strike(s, m, m.moleTarget.c, m.moleTarget.r, 99, 'mole', emit);
      m.moleTarget = null;
    }
    if (mole.t > M.stay) mole.active = false;
    return;
  }
  const hidden = s.finds.filter((f) => f.depth === s.depth && !f.out && f.kind !== 'bone');
  if (!hidden.length || m.sinceMole < M.every || m.sinceFind < M.every || (s.phaseTime < M.from && m.sinceWork < M.idle)) return;
  const f = closest(s, hidden);
  m.moleTarget = f;
  m.sinceMole = 0;
  Object.assign(mole, { active: true, x: f.c + 0.5, y: f.r + 1, t: 0 });
  emit({ type: 'mole', x: mole.x, y: mole.y });
}

/** One lamp per vein that is safe in the cart and per animal awake. */
export function countLamps(s: GameState): number {
  const banked = [0, 0];
  for (const g of s.gems) if (g.depth === s.depth && !g.extra && g.state === 'banked') banked[g.kid]++;
  return Math.min(LAMPS, Math.min(...banked) + s.animals.filter((a) => a.depth === s.depth && a.awake).length);
}
