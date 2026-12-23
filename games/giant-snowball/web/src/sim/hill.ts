import { HALF_WIDTH, ITEM_KINDS, KIDS, ROUND_LENGTH, type ItemKind, type Thing } from '../contract.ts';
import { createRng, shuffled, type Rng } from '@shared/rng.ts';
import { HILL, TURBO } from './tuning.ts';
import { clamp, sideOf, smooth } from './util.ts';

type Feature = 'wall' | 'gate' | 'twin' | 'single';
type DistributiveOmit<T, K extends PropertyKey> = T extends unknown ? Omit<T, K> : never;
type Line = (s: number) => number;
type NewThing = DistributiveOmit<Thing, 'id'>;

/** Where the set pieces go. Round 0 teaches, 1 adds ramps, 2 is the liveliest. */
const SCRIPT: [Feature, number][][] = [
  [['wall', 260], ['gate', 440]],
  [['twin', 125], ['wall', 225], ['gate', 330], ['single', 430], ['twin', 535]],
  [['twin', 95], ['wall', 175], ['gate', 260], ['twin', 345], ['wall', 420], ['single', 490], ['gate', 575]],
];
/** Trees and rocks tried per round, and the share that are rocks. */
const CLUTTER = [{ tries: 70, flanks: 0.4 }, { tries: 280, flanks: 0.6 }, { tries: 520, flanks: 0.7 }];

/** The good line for the ball: always free of trees, so the hill is always solvable. */
function ballLine(round: number, rng: Rng): Line {
  const wide = [3, 3.8, 4.2][round], fine = [0.8, 1.5, 1.8][round];
  const p1 = rng() * Math.PI * 2, p2 = rng() * Math.PI * 2;
  return (s) => {
    const fade = smooth((s - 20) / 50) * smooth((ROUND_LENGTH - s) / 40);
    return fade * (wide * Math.sin((s * Math.PI * 2) / 135 + p1) + fine * Math.sin((s * Math.PI * 2) / 72 + p2));
  };
}

/** The blue kid's line; the orange kid has its mirror image, so both cross the hill. */
function kidLine(round: number, rng: Rng): Line {
  const length = [300, 250, 210][round];
  const wobble = rng() * Math.PI * 2;
  return (s) => -6.6 * Math.cos(((s - 40) * Math.PI * 2) / length) + 1.4 * Math.sin((s * Math.PI * 2) / 60 + wobble);
}

export function buildHill(seed: number, round: number): Thing[] {
  const rng = createRng(Math.imul(seed ^ 0x51f15e, 31) + round * 7919);
  const things: NewThing[] = [];
  const line = ballLine(round, rng), blueLine = kidLine(round, rng);
  const deck: ItemKind[] = [];
  const nextKind = () => {
    if (!deck.length) deck.push(...shuffled(ITEM_KINDS, rng));
    return deck.pop()!;
  };
  /** Blue at x, orange mirrored (`later` metres further): same thing, same number. */
  const pair = (s: number, x: number, h: number, later = 0) => {
    const kind = nextKind();
    things.push({ type: 'item', s, x, h, kind, kid: 0, taken: false }, { type: 'item', s: s + later, x: -x, h, kind, kid: 1, taken: false });
  };
  const rampPair = (s: number, x: number, orangeLater: number) => {
    const length = 5;
    for (const kid of KIDS) things.push({ type: 'ramp', s: s + kid * orangeLater, x: kid === 0 ? x : -x, halfWidth: 2, length, kid });
    // The arc of a ramp jump at about 11 m/s, one pair at a time.
    for (const [past, h] of [[6, 3.2], [10, 3.7], [14, 2.6]]) pair(s + length + past, x, h, orangeLater);
  };

  const zones: { from: number; to: number }[] = []; // no loose items
  const calm: { from: number; to: number }[] = [];  // no trees or rocks: room to look and breathe
  for (const [feature, at] of SCRIPT[round]) {
    const near = at + (rng() - 0.5) * 18;
    const s = feature === 'wall' ? widest(blueLine, near) : near;
    const side = sideOf(blueLine(s), -1);
    if (feature === 'wall') {
      const x = clamp(line(s), -1.5, 1.5);
      things.push({ type: 'wall', s, x, halfWidth: 3.4 + rng() * 0.8, broken: false });
      for (const dx of [-1.8, 0, 1.8]) things.push({ type: 'snow', s: s + 7 + Math.abs(dx), x: x + dx, r: 0.9, taken: false });
      zones.push({ from: s - 4, to: s + 4 });
      calm.push({ from: s - 14, to: s + 24 });
    } else if (feature === 'gate') {
      const bell = side * (6 + rng() * 1.5);
      things.push({ type: 'gate', s, rung: [false, false], bellX: [bell, -bell], open: 0 });
      pair(s - 16, bell, 0.5); // leads each kid to the right bell
      zones.push({ from: s - 24, to: s + 6 });
      calm.push({ from: s - 22, to: s + 26 });
    } else {
      const x = side * (5.8 + rng() * 1.4), later = feature === 'single' ? 18 : 0;
      pair(s - 12, x, 0.5);
      rampPair(s, x, later);
      zones.push({ from: s - 20, to: s + 26 + later });
      calm.push({ from: s - 14, to: s + 30 + later });
    }
  }
  const inside = (s: number, list: { from: number; to: number }[]) => list.some((z) => s > z.from && s < z.to);

  // Turbo pads, mirrored like everything of the kids', never inside a set piece.
  for (let at = TURBO.every; at < ROUND_LENGTH - HILL.clearEnd; at += TURBO.every) {
    let s = at;
    while (inside(s, zones) && s < at + 40) s += 5;
    if (inside(s, zones) || s >= ROUND_LENGTH - HILL.clearEnd) continue;
    const x = blueLine(s);
    for (const side of Math.abs(x) < 2.5 ? [0] : [x, -x]) things.push({ type: 'turbo', s, x: side });
  }

  // Loose items in little groups along the kids' lines; now and then one hangs a hop above the snow.
  const last = ROUND_LENGTH - HILL.clearEnd;
  for (let s = HILL.clearStart + 4, n = 0; s < last; n++) {
    const x = blueLine(s);
    if (!inside(s, zones) && Math.abs(x) > 1.2) pair(s, x, n % 5 === 4 ? 1.9 : 0.5);
    s += HILL.itemEvery * (n % 3 === 2 ? 1.7 : 0.65) + rng() * 2;
  }

  // Fresh snow along the good line, plus a few heaps off it for a greedy detour.
  for (let s = HILL.clearStart; s < last; s += HILL.snowEvery + (rng() - 0.5) * 2) {
    if (nearWall(things, s)) continue;
    things.push({ type: 'snow', s, x: line(s) + (rng() - 0.5) * 0.8, r: 0.65 + rng() * 0.45, taken: false });
    if (rng() < 0.22) things.push({ type: 'snow', s: s + 3, x: clamp(-line(s) + (rng() - 0.5) * 4, -8, 8), r: 0.7 + rng() * 0.5, taken: false });
  }

  addClutter(things, round, rng, line, blueLine, (s) => inside(s, calm));
  return things.sort((a, b) => a.s - b.s).map((t, i) => ({ ...t, id: round * 1000 + i }) as Thing);
}

/** The spot around `near` where the kids are furthest out: the wall is left for the ball. */
function widest(blueLine: Line, near: number): number {
  let best = near;
  for (let s = near - 30; s <= near + 30; s += 3) if (Math.abs(blueLine(s)) > Math.abs(blueLine(best)) + 0.1) best = s;
  return best;
}

function nearWall(things: NewThing[], s: number): boolean {
  return things.some((t) => t.type === 'wall' && s > t.s - 3 && s < t.s + 12);
}

function addClutter(things: NewThing[], round: number, rng: Rng, line: Line, blueLine: Line, isCalm: (s: number) => boolean): void {
  const { tries, flanks } = CLUTTER[round];
  const from = HILL.clearStart + 6, span = ROUND_LENGTH - HILL.clearEnd - from;
  for (let i = 0; i < tries; i++) {
    const s = from + rng() * span;
    const rock = rng() < 0.4;
    const r = rock ? 0.7 + rng() * 0.4 : 0.55 + rng() * 0.3;
    // A flank stands right beside the good line, and that is what makes it a slalom.
    const x = rng() < flanks
      ? line(s) + (rng() < 0.5 ? -1 : 1) * (HILL.pathClear + r + rng() * 0.8)
      : (rng() * 2 - 1) * HILL.obstacleMaxX;
    if (isCalm(s) || Math.abs(x) > Math.min(HILL.obstacleMaxX, HALF_WIDTH)) continue;
    const free = clearOfLine(line, s, x, HILL.pathClear + r) && clearOfLine(blueLine, s, x, HILL.kidClear + r)
      && clearOfLine(blueLine, s, -x, HILL.kidClear + r);
    if (!free || things.some((t) => blocks(t, s, x, r))) continue;
    things.push({ type: rock ? 'rock' : 'tree', s, x, r, hit: -1 });
  }
}

function clearOfLine(line: Line, s: number, x: number, gap: number): boolean {
  for (let ds = -4; ds <= 4; ds++) {
    if (Math.hypot(ds, x - line(s + ds)) < gap) return false;
  }
  return true;
}

function blocks(t: NewThing, s: number, x: number, r: number): boolean {
  if (t.type === 'tree' || t.type === 'rock') return Math.hypot(t.s - s, t.x - x) < HILL.obstacleGap + t.r + r;
  if (t.type === 'item') return Math.hypot(t.s - s, t.x - x) < 1.6 + r;
  if (t.type === 'snow') return Math.hypot(t.s - s, t.x - x) < t.r + r;
  if (t.type === 'turbo') return Math.abs(t.s - s) < TURBO.halfLength + 3 && Math.abs(t.x - x) < TURBO.halfWidth + r;
  return false; // walls, ramps and gates have calm zones
}
