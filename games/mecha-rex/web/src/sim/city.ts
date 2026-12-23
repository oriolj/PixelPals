/** The city, dealt from the seed: lots between streets, a river with bridges, an elevated railway, a port. */
import type { Rng } from '@shared/rng.ts';
import { D, DAM, H, MAT, RIVER, W, type Deck, type Landmark, type Special, type Structure, type StructureKind } from '../contract.ts';
import { idx, inside } from './grid.ts';

/** What the collapse rules need and the view does not. */
export interface StructureInfo {
  neck: number;                 // a layer with less than this share left gives way
  layerTotal: Uint16Array; layerAlive: Uint16Array;
  /** Decks only: stretches between two supports, along the deck's axis. */
  spans: { from: number; to: number; piers: number[]; gone: boolean }[];
  deck: Deck | null;
}
export interface City { vox: Uint8Array; owner: Uint16Array; structures: Structure[]; info: StructureInfo[]; decks: Deck[]; landmarks: Landmark[]; total: number }

export const LOTS_X = Array.from({ length: 17 }, (_, i) => 4 + 13 * i);
export const BRIDGES = [41, 106, 171];
export const RAIL_Z = 154;

export function buildCity(rng: Rng): City {
  const vox = new Uint8Array(W * H * D), owner = new Uint16Array(W * H * D);
  const structures: Structure[] = [], info: StructureInfo[] = [], decks: Deck[] = [];
  let current = -1;

  function begin(kind: StructureKind, neck = 0.4): number {
    structures.push({ kind, x0: W, y0: H, z0: D, x1: 0, y1: 0, z1: 0, alive: 0, total: 0 });
    info.push({ neck, layerTotal: new Uint16Array(H), layerAlive: new Uint16Array(H), spans: [], deck: null });
    return (current = structures.length - 1);
  }
  function put(x: number, y: number, z: number, m: number): void {
    x = Math.round(x); y = Math.round(y); z = Math.round(z);
    if (!inside(x, y, z)) return;
    const i = idx(x, y, z);
    if (vox[i]) { if (owner[i] === current + 1) vox[i] = m; return; }
    vox[i] = m; owner[i] = current + 1;
    const s = structures[current], f = info[current];
    s.total++; s.alive++; f.layerTotal[y]++; f.layerAlive[y]++;
    s.x0 = Math.min(s.x0, x); s.x1 = Math.max(s.x1, x); s.y0 = Math.min(s.y0, y); s.y1 = Math.max(s.y1, y); s.z0 = Math.min(s.z0, z); s.z1 = Math.max(s.z1, z);
  }
  const box = (x: number, y: number, z: number, w: number, h: number, d: number, m: number) => {
    for (let j = 0; j < h; j++) for (let k = 0; k < d; k++) for (let i = 0; i < w; i++) put(x + i, y + j, z + k, m);
  };
  const int = (a: number, b: number) => a + Math.floor(rng() * (b - a + 1));
  const pick = <T>(list: readonly T[]) => list[Math.floor(rng() * list.length)];
  const WALLS = [MAT.white, MAT.cream, MAT.pink, MAT.sky, MAT.mint, MAT.brick, MAT.stone, MAT.purple, MAT.orange];
  const NEON = [MAT.neonPink, MAT.neonBlue, MAT.neonGreen];

  /** A solid block with rows of windows and an inner core that shows where it breaks. */
  function walls(x: number, y: number, z: number, w: number, h: number, d: number, m: number): void {
    for (let j = 0; j < h; j++) for (let k = 0; k < d; k++) for (let i = 0; i < w; i++) {
      const ex = i === 0 || i === w - 1, ez = k === 0 || k === d - 1;
      const window = j % 3 === 1 && ex !== ez && (ex ? k : i) % 2 === 1;
      put(x + i, y + j, z + k, window ? MAT.window : ex || ez ? m : MAT.core);
    }
  }
  function tower(x: number, z: number, tall: number): void {
    begin('block', 0.28);
    const w = int(5, 8), d = int(5, 8), m = pick(WALLS), x0 = x + Math.floor((9 - w) / 2), z0 = z + Math.floor((9 - d) / 2);
    walls(x0, 0, z0, w, tall, d, m);
    box(x0, tall, z0, w, 1, d, pick([MAT.dark, MAT.roof, MAT.red, MAT.stone]));
    if (rng() < 0.6) box(x0 + 1, tall + 1, z0 + 1, int(2, 3), int(1, 3), int(2, 3), pick([MAT.stone, MAT.dark, MAT.red]));
    else box(x0 + (w >> 1), tall + 1, z0 + (d >> 1), 1, int(3, 6), 1, MAT.red);
    // neon signs: tall blocks of light on the front and a side
    box(x0 + int(0, w - 2), int(3, Math.max(3, tall - 8)), z0 + d, 2, int(4, 7), 1, pick(NEON));
    if (rng() < 0.5) box(x0 + w, int(3, 6), z0 + int(0, d - 2), 1, int(3, 6), 2, pick(NEON));
    if (rng() < 0.6) box(x0, 2, z0 + d, w, 1, 1, pick(NEON));
  }
  function roofed(x: number, z: number, w: number, d: number, h: number, wall: number, roof: number): void {
    begin('block', 0.25);
    walls(x, 0, z, w, h, d, wall);
    for (let r = 0; r <= Math.floor(d / 2); r++) box(x - (r ? 0 : 1), h + r, z + r - (r ? 0 : 1), w + (r ? 0 : 2), 1, d - 2 * r + (r ? 0 : 2), roof);
    put(x + (w >> 1), 0, z + d - 1, MAT.wood); put(x + (w >> 1), 1, z + d - 1, MAT.wood);
  }
  function houses(x: number, z: number): void {
    for (const [dx, dz] of [[0, 0], [5, 0], [0, 5], [5, 5]]) {
      if (rng() < 0.15) tree(x + dx + 1, z + dz + 1);
      else roofed(x + dx, z + dz, 4, 4, int(3, 4), pick(WALLS), pick([MAT.red, MAT.roof, MAT.orange, MAT.dark]));
    }
  }
  function tree(x: number, z: number): void {
    begin('tree', 0.3);
    const m = rng() < 0.75 ? MAT.blossom : MAT.leaves;
    box(x, 0, z, 1, 3, 1, MAT.wood);
    box(x - 1, 3, z - 1, 3, 2, 3, m);
    for (const [dx, dz] of [[2, 0], [-2, 0], [0, 2], [0, -2], [0, 0]]) put(x + dx, dx || dz ? 3 : 5, z + dz, m);
  }
  function park(x: number, z: number): void {
    for (const [dx, dz] of [[1, 1], [7, 1], [1, 7], [7, 7]]) tree(x + dx, z + dz);
  }
  function shops(x: number, z: number): void {
    for (let n = 0; n < 2; n++) {
      begin('block', 0.25);
      const h = int(4, 6), zz = z + n * 5;
      walls(x, 0, zz, 9, h, 4, pick(WALLS));
      box(x, 2, zz + 4, 9, 1, 1, pick([MAT.red, MAT.yellow, MAT.sky]));
      for (let i = 0; i < 9; i += 3) box(x + i, 3, zz + 4, 2, 2, 1, NEON[(i / 3 + n) % 3]);
      if (n === 0 && rng() < 0.6) { // a giant doughnut on the roof
        for (let i = -3; i <= 3; i++) for (let j = -3; j <= 3; j++) {
          const r = Math.hypot(i, j);
          if (r >= 1.3 && r <= 3.3) box(x + 4 + i, h + 3 + j, zz + 1, 1, 1, 2, j > 0 ? MAT.pink : MAT.orange);
        }
        box(x + 3, h, zz + 1, 3, 1, 2, MAT.stone);
      }
    }
  }
  function temple(x: number, z: number): void {
    begin('block', 0.25);
    box(x, 0, z, 9, 1, 7, MAT.stone);
    walls(x + 1, 1, z + 1, 7, 4, 5, MAT.red);
    box(x - 1, 5, z - 1, 11, 1, 9, MAT.roof); box(x + 1, 6, z + 1, 7, 1, 5, MAT.roof);
    walls(x + 2, 7, z + 2, 5, 2, 3, MAT.red);
    box(x, 9, z, 9, 1, 7, MAT.roof); box(x + 2, 10, z + 2, 5, 1, 3, MAT.roof); box(x + 3, 11, z + 3, 3, 1, 1, MAT.gold);
    for (const cx of [x - 1, x + 9]) { put(cx, 6, z - 1, MAT.gold); put(cx, 6, z + 7, MAT.gold); }
    begin('block', 0.3); // the gate in front
    for (const dx of [1, 7]) box(x + dx, 0, z + 9, 1, 5, 1, MAT.red);
    box(x, 5, z + 9, 9, 1, 1, MAT.red); box(x + 1, 3, z + 9, 7, 1, 1, MAT.red); box(x - 1, 6, z + 9, 11, 1, 1, MAT.dark);
  }
  function pagoda(x: number, z: number): void {
    begin('block', 0.28);
    let y = 0;
    for (let tier = 0; tier < 4; tier++) {
      const w = 6 - (tier >> 1) * 2 + (tier % 2 ? 0 : 1), o = x + ((9 - w) >> 1), p = z + ((9 - w) >> 1);
      walls(o, y, p, w, 3, w, MAT.cream); box(o - 1, y + 3, p - 1, w + 2, 1, w + 2, MAT.roof); y += 4;
    }
    box(x + 4, y, z + 4, 1, 4, 1, MAT.gold);
  }
  /** Our red lattice tower: four leaning legs, cross braces, two lookouts and a mast. */
  function redTower(cx: number, cz: number): void {
    begin('block', 0.55);
    for (let y = 0; y < 34; y++) {
      const h = Math.max(1, Math.round(y < 24 ? 7 - y * 0.22 : 1.7 - (y - 24) * 0.12)), m = y > 26 && Math.floor(y / 4) % 2 ? MAT.white : MAT.red;
      for (const sx of [-1, 1]) for (const sz of [-1, 1]) { put(cx + sx * h, y, cz + sz * h, m); if (h > 3) put(cx + sx * (h - 1), y, cz + sz * h, m); }
      if (y % 6 === 5) for (let i = -h; i <= h; i++) { put(cx + i, y, cz + h, m); put(cx + i, y, cz - h, m); put(cx + h, y, cz + i, m); put(cx - h, y, cz + i, m); }
      if (y > 26) box(cx - 1, y, cz - 1, 3, 1, 3, m);
    }
    box(cx - 4, 17, cz - 4, 9, 1, 9, MAT.white); box(cx - 3, 18, cz - 3, 7, 1, 7, MAT.neonBlue); box(cx - 4, 19, cz - 4, 9, 1, 9, MAT.white);
    box(cx - 2, 27, cz - 2, 5, 2, 5, MAT.white);
    box(cx, 34, cz, 1, H - 35, 1, MAT.red); put(cx, H - 1, cz, MAT.neonPink);
  }
  function ball(cx: number, cy: number, cz: number, rx: number, ry: number, rz: number, m: number): void {
    for (let y = -Math.ceil(ry); y <= ry; y++) for (let z = -Math.ceil(rz); z <= rz; z++) for (let x = -Math.ceil(rx); x <= rx; x++) {
      if ((x / rx) ** 2 + (y / ry) ** 2 + (z / rz) ** 2 <= 1.08) put(cx + x, cy + y, cz + z, m);
    }
  }
  function duck(x: number, z: number): void {
    begin('block', 0.28);
    box(x + 1, 0, z + 1, 7, 2, 7, MAT.sky);
    ball(x + 4, 5, z + 4, 4.5, 3.4, 4, MAT.yellow);
    ball(x + 5, 10, z + 4, 2.8, 2.8, 2.8, MAT.yellow);
    box(x + 4, 9, z + 7, 3, 1, 2, MAT.orange);
    for (const dx of [4, 6]) put(x + dx, 11, z + 7, MAT.dark);
  }
  function cat(x: number, z: number): void {
    begin('block', 0.28);
    box(x + 1, 0, z + 1, 7, 2, 7, MAT.red);
    ball(x + 4, 5, z + 4, 3.6, 3.6, 3.2, MAT.white);
    box(x + 2, 8, z + 3, 5, 1, 4, MAT.red); put(x + 4, 7, z + 7, MAT.gold);
    ball(x + 4, 11, z + 4, 3.4, 2.8, 2.8, MAT.white);
    for (const dx of [1, 6]) { box(x + dx, 13, z + 3, 2, 2, 2, MAT.white); put(x + dx + (dx > 3 ? 0 : 1), 14, z + 5, MAT.pink); }
    for (const dx of [2, 6]) put(x + dx, 11, z + 7, MAT.dark);
    put(x + 4, 10, z + 7, MAT.pink);
    box(x + 7, 4, z + 4, 2, 7, 2, MAT.white); // the waving paw
  }
  function stadium(cx: number, cz: number): void {
    begin('block', 0.25);
    for (let z = -10; z <= 10; z++) for (let x = -11; x <= 11; x++) {
      const r = Math.hypot(x / 11, z / 9.5);
      if (r > 1 || r < 0.55) continue;
      const h = r > 0.86 ? 7 : Math.round((r - 0.5) * 12);
      for (let y = 0; y < h; y++) put(cx + x, y, cz + z, r > 0.86 ? (y === 5 ? MAT.neonGreen : y % 2 ? MAT.white : MAT.sky) : y === h - 1 ? [MAT.red, MAT.yellow, MAT.sky][(x + 33) % 3] : MAT.stone);
    }
    for (const [dx, dz] of [[-10, -6], [10, -6], [-10, 6], [10, 6]]) { box(cx + dx, 0, cz + dz, 1, 12, 1, MAT.stone); box(cx + dx - 1, 12, cz + dz, 3, 2, 1, MAT.neonBlue); }
  }
  function tank(x: number, z: number, m: number): void {
    begin('tank', 0.4);
    for (let y = 0; y < 5; y++) for (let k = 0; k < 4; k++) for (let i = 0; i < 4; i++) {
      if ((i === 0 || i === 3) && (k === 0 || k === 3)) continue;
      put(x + i, y, z + k, y === 2 ? MAT.yellow : m);
    }
    put(x + 1, 5, z + 1, MAT.dark);
  }
  function crane(x: number, z: number): void {
    begin('block', 0.28);
    box(x, 0, z, 2, 14, 2, MAT.orange);
    box(x - 4, 14, z, 14, 1, 2, MAT.orange); box(x - 4, 12, z, 2, 2, 2, MAT.dark); box(x + 9, 10, z, 1, 4, 1, MAT.dark); box(x + 8, 8, z, 3, 2, 2, MAT.red);
  }
  function containers(x: number, z: number): void {
    for (let n = 0; n < 4; n++) {
      begin('block', 0.25);
      const cx = x + (n % 2) * 5, cz = z + (n >> 1) * 3, levels = int(1, 3);
      for (let level = 0; level < levels; level++) box(cx, level * 2, cz, 4, 2, 2, pick([MAT.red, MAT.sky, MAT.mint, MAT.yellow, MAT.purple]));
    }
  }

  /** A pier or a rail post; returns its index. */
  function pier(x: number, z: number, w: number, h: number, d: number, m: number): number {
    const n = begin('block', 0.25);
    box(x, 0, z, w, h, d, m);
    return n;
  }
  function deck(d: Deck, supports: { at: number; pier: number }[], width: number, m: number, rail: number): void {
    const n = begin('deck', 0);
    for (let a = d.from; a <= d.to; a++) for (let c = 0; c < width; c++) {
      const x = d.axis === 'x' ? a : d.at - (width >> 1) + c, z = d.axis === 'z' ? a : d.at - (width >> 1) + c;
      put(x, d.y, z, c === 0 || c === width - 1 ? rail : m);
      if ((c === 0 || c === width - 1) && a % 2 === 0) put(x, d.y + 1, z, rail);
    }
    info[n].deck = d;
    for (let i = 0; i + 1 < supports.length; i++) info[n].spans.push({ from: supports[i].at + 2, to: supports[i + 1].at - 1, piers: [supports[i].pier, supports[i + 1].pier], gone: false });
    decks.push(d);
  }

  for (const [n, x] of BRIDGES.entries()) {
    const supports = [RIVER.z0 - 2, RIVER.z0 + 7, RIVER.z1].map((z) => ({ at: z, pier: pier(x - 3, z, 7, 3, 2, MAT.stone) }));
    deck({ axis: 'z', from: RIVER.z0 - 4, to: RIVER.z1 + 4, at: x, y: 3, train: false }, supports, 7, MAT.asphalt, n === 1 ? MAT.red : MAT.cream);
    if (n === 1) for (const dx of [-3, 3]) for (const z of [RIVER.z0 - 1, RIVER.z1]) { begin('block', 0.25); box(x + dx, 4, z, 1, 9, 1, MAT.red); }
  }
  {
    const supports = [];
    for (let x = 3; x <= W - 4; x += 11) supports.push({ at: x, pier: pier(x, RAIL_Z - 1, 2, 7, 2, MAT.stone) });
    deck({ axis: 'x', from: 2, to: W - 3, at: RAIL_Z, y: 7, train: true }, supports, 3, MAT.dark, MAT.stone);
  }

  // ---- the landmarks: each breaks in its own way, and stands where it can be seen from far off
  const landmarks: Landmark[] = [];
  const mark = (kind: Special, x: number, y: number, z: number, parts: number[]) => landmarks.push({ kind, x, y, z, parts, done: false });
  {
    const n = begin('dam', 0);
    box(DAM.x0, 0, DAM.z, DAM.x1 - DAM.x0 + 1, DAM.height, 3, MAT.white);
    for (let x = DAM.x0 + 4; x < DAM.x1; x += 8) box(x, 0, DAM.z + 3, 2, DAM.height - 3, 1, MAT.stone);
    for (let x = DAM.x0; x <= DAM.x1; x += 2) put(x, DAM.height, DAM.z + 2, MAT.yellow);
    mark('dam', (DAM.x0 + DAM.x1) / 2, DAM.height + 2, DAM.z + 2, [n]);
    for (const x of [DAM.x0 - 4, DAM.x1 + 1]) { begin('block', 0.3); walls(x, 0, DAM.z - 1, 4, DAM.height + 4, 5, MAT.stone); box(x - 1, DAM.height + 4, DAM.z - 2, 6, 1, 7, MAT.red); }
  }
  { // the space centre: a rocket beside its gantry and a dome
    const x = 196, z = 104;
    const n = begin('rocket', 0);
    for (let y = 0; y < 30; y++) {
      const r = y < 23 ? 2.6 : 2.6 - (y - 22) * 0.36;
      for (let k = -3; k <= 3; k++) for (let i = -3; i <= 3; i++) if (Math.hypot(i, k) <= r) put(x + i, y + 2, z + k, y > 25 || (y % 9 === 4) ? MAT.red : y > 16 && y < 20 && k > 1 && Math.abs(i) < 2 ? MAT.neonBlue : MAT.white);
    }
    for (const [dx, dz] of [[-4, 0], [4, 0], [0, -4], [0, 4]]) box(x + dx - (dx ? 0 : 0), 0, z + dz, 1, 7, 1, MAT.red);
    for (const [dx, dz] of [[-3, 0], [3, 0], [0, -3], [0, 3]]) box(x + dx, 2, z + dz, 1, 4, 1, MAT.red);
    box(x - 2, 0, z - 2, 5, 2, 5, MAT.dark);
    const tower = begin('block', 0.3);
    for (const [dx, dz] of [[6, -2], [9, -2], [6, 1], [9, 1]]) box(x + dx, 0, z + dz, 1, 26, 1, MAT.orange);
    for (let y = 4; y < 27; y += 5) box(x + 6, y, z - 2, 4, 1, 4, MAT.orange);
    mark('rocket', x, 34, z, [n, tower]);
    begin('block', 0.25);
    ball(x - 15, 0, z, 8, 8, 8, MAT.white);
    box(x - 16, 5, z + 6, 3, 2, 3, MAT.neonBlue);
    begin('block', 0.25);
    walls(x - 6, 0, z + 14, 14, 6, 6, MAT.sky); box(x - 6, 6, z + 14, 14, 1, 6, MAT.white);
  }
  { // the ferris wheel, facing us, on two A-frames
    const x = 27, z = 118, hub = 14, R = 12;
    const n = begin('wheel', 0);
    const COL = [MAT.neonPink, MAT.yellow, MAT.neonBlue, MAT.neonGreen, MAT.orange, MAT.purple];
    for (let dy = -R; dy <= R; dy++) for (let dx = -R; dx <= R; dx++) {
      const r = Math.hypot(dx, dy), a = Math.atan2(dy, dx);
      const rim = r <= R && r > R - 1.7, spoke = r < R - 1 && (Math.abs(dx) < 1 || Math.abs(dy) < 1 || Math.abs(Math.abs(dx) - Math.abs(dy)) < 1);
      if (rim || spoke || r < 2.5) box(x + dx, hub + dy, z, 1, 1, 2, r < 2.5 ? MAT.gold : rim ? COL[Math.floor(((a + Math.PI) / 6.2832) * 12) % 6] : MAT.white);
    }
    for (let k = 0; k < 8; k++) {
      const a = (k * Math.PI) / 4 + 0.39;
      box(x + Math.round(Math.cos(a) * R) - 1, hub + Math.round(Math.sin(a) * R) - 1, z + 2, 3, 2, 2, COL[k % 6]);
    }
    const legs = begin('block', 0.3);
    for (let y = 0; y <= hub; y++) for (const side of [-1, 1]) box(x + Math.round(side * (hub - y) * 0.5), y, z - 2, 2, 1, 1, MAT.red);
    box(x - 1, hub - 1, z - 2, 3, 3, 1, MAT.red);
    mark('wheel', x, hub + R + 2, z, [n, legs]);
    for (const [tx, tz] of [[8, 134], [30, 134], [46, 118]]) { // striped tents
      begin('block', 0.25);
      for (let y = 0; y < 8; y++) { const w = y < 4 ? 8 : 16 - y * 2; box(tx + ((8 - w) >> 1), y, tz + ((8 - w) >> 1), w, 1, w, y % 2 ? MAT.white : MAT.red); }
      box(tx + 3, 8, tz + 3, 2, 2, 2, MAT.yellow);
    }
  }
  { // the water tower
    const x = 60, z = 128;
    const legs = begin('block', 0.3);
    for (const [dx, dz] of [[-4, -4], [4, -4], [-4, 4], [4, 4]]) box(x + dx, 0, z + dz, 1, 18, 1, MAT.stone);
    box(x - 4, 9, z - 4, 9, 1, 1, MAT.stone); box(x - 4, 9, z + 4, 9, 1, 1, MAT.stone); box(x, 0, z, 1, 18, 1, MAT.stone);
    const tank = begin('water', 0);
    ball(x, 23, z, 6.5, 5, 6.5, MAT.sky);
    box(x - 6, 23, z - 1, 13, 1, 3, MAT.neonBlue); box(x - 2, 28, z - 2, 5, 2, 5, MAT.red);
    mark('water', x, 31, z, [tank, legs]);
  }
  { // the fireworks factory, a golden star on its roof
    const x = 29, z = 210;
    const n = begin('fireworks', 0);
    walls(x - 9, 0, z - 4, 18, 8, 9, MAT.purple);
    box(x - 9, 8, z - 4, 18, 1, 9, MAT.yellow);
    for (let i = -8; i <= 7; i += 4) box(x + i, 9, z - 2, 2, 4, 2, [MAT.neonPink, MAT.neonBlue, MAT.neonGreen, MAT.orange][(i + 8) / 4]);
    box(x, 9, z + 2, 1, 7, 1, MAT.dark);
    for (let dy = -6; dy <= 6; dy++) for (let dx = -6; dx <= 6; dx++) {
      if (Math.sqrt(Math.abs(dx)) + Math.sqrt(Math.abs(dy)) <= 2.75) box(x + dx, 21 + dy, z + 2, 1, 1, 1, MAT.gold);
    }
    mark('fireworks', x, 28, z, [n]);
  }
  { // the gasholder: a great striped ball in a cage
    const x = 188, z = 214;
    const n = begin('gas', 0);
    for (let y = -9; y <= 9; y++) for (let k = -9; k <= 9; k++) for (let i = -9; i <= 9; i++) {
      if (Math.hypot(i, y, k) <= 9.2) put(x + i, y + 10, z + k, Math.floor((y + 9) / 3) % 2 ? MAT.mint : MAT.white);
    }
    for (const [dx, dz] of [[-10, 0], [10, 0], [0, -10], [0, 10]]) box(x + dx, 0, z + dz, 1, 14, 1, MAT.red);
    box(x, 20, z, 1, 6, 1, MAT.red); put(x, 26, z, MAT.neonPink);
    mark('gas', x, 28, z, [n]);
  }
  { // the power station: a turbine hall and two tall chimneys
    const x = 190, z = 56;
    const n = begin('power', 0);
    walls(x - 12, 0, z, 24, 10, 10, MAT.stone); box(x - 12, 10, z, 24, 1, 10, MAT.dark);
    box(x - 10, 6, z + 10, 20, 2, 1, MAT.neonGreen);
    for (const dx of [-8, 6]) {
      for (let y = 0; y < 34; y++) box(x + dx - (y < 12 ? 1 : 0), y, z - 6, y < 12 ? 5 : 3, 1, y < 12 ? 5 : 3, y > 24 && Math.floor(y / 3) % 2 === 0 ? MAT.red : MAT.white);
      box(x + dx, 34, z - 5, 1, 2, 1, MAT.neonPink);
    }
    for (let i = -10; i <= 10; i += 5) box(x + i, 11, z + 4, 2, 3, 2, MAT.yellow);
    mark('power', x, 37, z, [n]);
  }

  // ---- lots. The tall city in the middle, houses to the west, the port and works to the east.
  const free = (x: number, z: number) => {
    for (let dz = -1; dz <= 9; dz++) for (let dx = -1; dx <= 9; dx++) for (let y = 0; y < 30; y += 3) if (inside(x + dx, y, z + dz) && vox[idx(x + dx, y, z + dz)]) return false;
    return true;
  };
  stadium(70, 58);
  redTower(105, 74);
  temple(43, 72); temple(56, 207); duck(134, 85); cat(147, 207); pagoda(30, 194); pagoda(147, 46);
  for (const [x, z] of [[108, 233], [82, 233], [95, 220], [121, 233]]) park(x, z);
  for (const [x, z] of [[199, 233], [212, 194]]) { crane(x + 2, z); containers(x, z + 6); }
  for (const [x, z] of [[212, 220], [212, 137]]) { tank(x, z, MAT.white); tank(x + 5, z + 4, MAT.red); }
  const ROWS = [7, 20, 33, 46, 59, 72, 85, 98, 111, 124, 137, 162, 194, 207, 220, 233];
  for (const z of ROWS) for (let col = 0; col < LOTS_X.length; col++) {
    const x = LOTS_X[col], r = rng();
    if (z < 40 && x + 9 > DAM.x0 - 8 && x < DAM.x1 + 8) continue; // the lake
    if (z === 233 && (col === 7 || col === 8)) continue;          // where we start
    if (!free(x, z)) continue;
    const downtown = z > 40 && z < 145 && col >= 4 && col <= 12;
    if (downtown) { if (r < 0.84) tower(x, z, int(11, z < 100 ? 28 : 22)); else if (r < 0.9) shops(x, z); else if (r < 0.95) pagoda(x, z); else park(x, z); }
    else if (z < 40) { if (r < 0.6) houses(x, z); else if (r < 0.75) pagoda(x, z); else park(x, z); }
    else if (z === 162) { if (r < 0.5) shops(x, z); else if (r < 0.8) tower(x, z, int(7, 12)); else houses(x, z); }
    else if (col > 12) { if (r < 0.45) tower(x, z, int(8, 18)); else if (r < 0.7) containers(x, z); else if (r < 0.9) shops(x, z); else tank(x + 2, z + 2, MAT.sky); }
    else if (r < 0.45) houses(x, z); else if (r < 0.64) shops(x, z); else if (r < 0.9) tower(x, z, int(7, 15)); else park(x, z);
  }
  let total = 0;
  for (const s of structures) total += s.total;
  return { vox, owner, structures, info, decks, landmarks, total };
}
