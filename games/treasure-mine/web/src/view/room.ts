/** The treasure hall: a giant crown that fills jewel by jewel, and the party around it. */
import * as THREE from 'three';
import { kit, SEAT_COLORS } from '@shared/blocks/index.ts';
import { CROWN_FLIGHT, DEPTHS, lookOf, wholeBones, type CrownCell, type GameEvent, type GameState, type Seat } from '../contract.ts';
import { ANIMAL_TALL, animalIndex, light, type Ctx } from './crew.ts';
import { creature } from './fossils.ts';
import { clamp01, ease, GEM_COLOR, hash, lerp, smooth } from './gfx.ts';
import { heap, mole } from './props.ts';

const BASE = 3.3, RADIUS = 8.2, STEP = 0.155, MIDDLE = -3; // the crown is bent round a cushion
const SEATS: readonly Seat[] = [0, 1, 2];
const SPOT: [number, number][] = [[0, 6.6], [-6.2, 5.4], [6.2, 5.4]];

/** An empty place in the crown hints at what goes there. */
const SOCKET: Record<CrownCell['block'], string> = { gold: '#6f5a86', ruby: '#8a4470', emerald: '#3f7a78', diamond: '#4f7fa0', amber: '#8f6060', moonstone: '#7a80b0', geode: '#6a4aa8', crystal: '#9450a0', rainbow: '#a060a8' };
/** Where each fossil dances: beside the steps, on them, and one in the air. */
const DANCE: readonly (readonly [x: number, y: number, z: number, turn: number, size: number])[] = [
  [-7.6, 1, 0.2, -0.3, 1.5], [-11.6, 0, 3.8, -0.6, 1.7], [-8.6, 7.6, 1.5, -0.4, 2], [11.2, 0, 3.4, Math.PI + 0.6, 1.8], [7.8, 1, 0.2, Math.PI + 0.3, 1.6], [13.6, 0, -2.4, Math.PI + 0.7, 1.7],
];

const turnOf = (col: number): number => (col - 6) * STEP;
const where = (c: CrownCell): { x: number; y: number; z: number; turn: number } => {
  const turn = turnOf(c.col), out = RADIUS + (8 - c.row) * 0.06;
  return { x: Math.sin(turn) * out, y: BASE + (8 - c.row) * 1.02 + 0.5, z: MIDDLE - RADIUS + Math.cos(turn) * out + 2.6, turn };
};

export class RoomScene {
  readonly object = new THREE.Group();
  private hall = kit.createWorld();
  private last: GameState | null = null;
  private throwing = [0, 0, 0];
  private shine = 0;
  private dance = 0;

  constructor() { this.build(); this.object.add(this.hall.object); this.object.visible = false; }

  /** Pillars, steps, a stage and heaps of treasure. */
  private build(): void {
    const w = this.hall;
    for (let x = -19; x <= 19; x++) for (let z = -12; z <= 14; z++) {
      const carpet = Math.abs(x) <= 1 && z > 3;
      w.set(x, -1, z, carpet ? 'red' : (x + z) & 1 ? 'sand' : 'planks');
      const d = Math.hypot(x + 0.5, (z + 5.5) * 1.35);
      if (d < 11) w.set(x, 0, z, 'brick');
      if (d < 9.6) w.set(x, 1, z, 'white');
      if (d < 8.4) w.set(x, 2, z, z > -1 || d > 7.4 ? 'yellow' : 'red');
    }
    for (let x = -19; x <= 19; x++) for (let y = 0; y < 19; y++) w.set(x, y, -13, y % 6 === 5 ? 'yellow' : hash(x >> 1, y >> 1) < 0.18 ? 'pink' : 'purple');
    for (const x of [-18, -13, 12, 17]) for (let y = 0; y < 16; y++) for (let i = 0; i < 2; i++) for (let j = 0; j < 2; j++) w.set(x + i, y, -11 + j, y % 5 === 0 ? 'yellow' : 'white');
    for (const s of [-1, 1]) for (let y = 0; y < 16; y++) for (let z = -12; z < 6; z++) w.set(s < 0 ? -20 : 20, y, z, y % 6 === 5 ? 'yellow' : 'purple');
    w.update(0);
  }

  events(c: Ctx, s: GameState, events: GameEvent[]): void {
    for (const e of events) {
      if (e.type === 'place') { this.throwing[e.seat] = 0.3; const [x, z] = SPOT[e.seat]; c.crumbs.burst({ x, y: 2.6, z, color: SEAT_COLORS[e.seat], count: 6, speed: 3 }); }
      if (e.type === 'pop') this.throwing[e.seat] = 0.7;
      if (e.type === 'crown') { this.shine = 1; for (let i = -2; i <= 2; i++) c.crumbs.confetti(i * 4, 11, 3, 70); c.rig.shake(0.15); }
    }
    void s;
  }

  draw(c: Ctx, s: GameState, dt: number, beat: number): void {
    const { pens: p, crew, t, crumbs } = c, party = s.phase === 'party';
    if (s !== this.last) { this.last = s; this.throwing = [0, 0, 0]; this.dance = party ? 1 : 0; this.shine = 0; c.rig.cut(); }
    this.dance = lerp(this.dance, party ? 1 : 0, ease(1.6, dt));
    this.throwing = this.throwing.map((v) => Math.max(0, v - dt));

    // ---- the crown
    let full = true;
    for (const seat of SEATS) for (const cell of s.room.cells[seat]) {
      const w = where(cell), age = s.time - cell.at, gold = cell.block === 'gold', color = GEM_COLOR[cell.block];
      if (cell.at < 0) {
        full = false;
        p.solid.at(w.x, w.y, w.z - 0.42, w.turn).box(0, 0, 0, 0.94, 0.94, 0.1, '#54407a').box(0, 0, 0.04, 0.6, 0.6, 0.08, gold ? '#6f5a86' : SOCKET[cell.block]);
        continue;
      }
      const f = clamp01(age / CROWN_FLIGHT), [sx, sz] = SPOT[seat];
      const x = lerp(sx, w.x, f), y = lerp(2.8, w.y, f) + Math.sin(f * Math.PI) * 3.2, z = lerp(sz, w.z, f), spin = (1 - f) * 9;
      const pop = f >= 1 ? 1 + 0.35 * Math.max(0, 1 - (age - CROWN_FLIGHT) / 0.25) : 0.75;
      if (f < 1 || gold) p.gold.add('#ffb400', x, y, z, pop, spin, w.turn + spin * 0.7);
      if (!gold) {
        if (f >= 1) p.gold.add('#e08e00', x, y, z, pop, 0, w.turn);
        p.gems.add(cell.block, x + Math.sin(w.turn) * 0.62, y, z + Math.cos(w.turn) * 0.62, 0.92 * pop, spin, w.turn);
        if (f >= 1) p.halos.add(x, y, z + 0.9, 1.2, color, 0.22 + 0.18 * Math.sin(t * 3 + cell.col));
      }
      if (f < 1) p.halos.add(x, y, z, 1.6, SEAT_COLORS[seat], 0.8);
      else if (age - CROWN_FLIGHT < 0.2) p.halos.star(x, y, z + 1, 2.2, '#fff6c8', 1 - (age - CROWN_FLIGHT) / 0.2);
    }
    this.shine = full ? Math.min(1, this.shine + dt) : 0;
    const glory = full ? smooth(this.shine * 2 + (party ? 1 : 0)) : 0;
    // the back half of the band closes when the front is whole
    if (glory > 0) for (let i = 1; i < 14; i++) { const a = turnOf(12) + i * (Math.PI * 2 - turnOf(12) * 2) / 14; for (let y = 0; y < 3; y++) p.gold.add('#d08a00', Math.sin(a) * RADIUS * 0.94, BASE + y * 1.02 + 0.5, MIDDLE + 2.6 - RADIUS + Math.cos(a) * RADIUS * 0.94, 1.2 * glory, 0, a); }
    p.solid.at(0, BASE - 0.15, MIDDLE - RADIUS + 2.6).box(0, 0, 0, 15, 0.3, 15, '#c22a4c');
    if (glory > 0) {
      for (let i = 0; i < 9; i++) {
        const k = (t * 0.6 + i * 0.37) % 1, col = Math.floor(hash(i, Math.floor(t * 0.6 + i * 0.37)) * 13), a = turnOf(col);
        p.halos.star(Math.sin(a) * RADIUS, BASE + 0.8 + hash(i, col) * 7, MIDDLE + 2.6 - RADIUS + Math.cos(a) * RADIUS + 1.2, 1.8 * Math.sin(k * Math.PI), '#ffffff', Math.sin(k * Math.PI) * glory);
      }
      p.halos.add(0, BASE + 4.5, -5, 14, '#ffb02a', 0.2 * glory);
    }
    // ---- treasure on the floor
    for (const [x, z, k] of [[-11, -5, 3.2], [11, -5, 3.2], [-15, 1, 2.6], [15, 1, 2.6]]) heap(p, x, 0.4, z, x, 60, k);
    for (const x of [-12.5, 12.5]) for (let i = 0; i < 2; i++) { const y = 6 + i * 5; p.bright.at(x, y, -8.9).box(0, 0, 0, 0.7, 0.9, 0.4, '#fff0b0'); p.solid.at(x, y, -9).box(0, 0.55, 0, 1, 0.2, 0.7, '#ffc83a').box(0, -0.55, 0, 1, 0.2, 0.7, '#ffc83a'); p.halos.add(x, y, -8.3, 2.2, '#ffb84a', 0.4); }

    // ---- everybody
    const d = this.dance, bounce = Math.abs(Math.sin(beat * Math.PI * 0.5));
    for (const seat of SEATS) {
      const a = crew.players[seat], [x, z] = SPOT[seat], busy = this.throwing[seat] > 0;
      a.pose = party ? (busy ? 'cheer' : 'dance') : full ? 'cheer' : busy ? 'place' : 'idle';
      crew.put(a, x, 0, z, (party || full ? 0 : Math.PI + (seat === 1 ? -0.75 : seat === 2 ? 0.75 : 0.35)), seat ? 2.7 : 3.2, dt);
      p.halos.add(x, 1.4, z + 0.6, 2.2, SEAT_COLORS[seat], 0.12);
      if (seat && !party) p.bright.at(x, 3.4 + Math.sin(t * 4 + seat) * 0.1, z, 0, 1.3).box(0, 0, 0, 0.36, 0.36, 0.05, '#ffffff', 0, 0, Math.PI / 4).box(0, 0, 0.03, 0.26, 0.26, 0.05, SEAT_COLORS[seat], 0, 0, Math.PI / 4);
    }
    s.animals.forEach((an, i) => {
      const a = crew.animals[animalIndex(an)], side = an.kid ? 1 : -1, row = lookOf(an.depth);
      // they watch from both sides, then dance in front
      const x = side * lerp(9.6 + row * 1.7, [3, 8.7, 11.2][row], d), z = lerp(3.5 - row * 0.8, 9.2 - row * 1.1, d);
      a.pose = party ? 'dance' : full ? 'cheer' : Math.sin(t + i * 2) > 0.8 ? 'wave' : 'sit';
      crew.put(a, x, 0, z, party ? 0 : side * -0.7, ANIMAL_TALL[row] * 1.65, dt);
    });
    if (d > 0.02) {
      for (let i = 0; i < DEPTHS; i++) {
        const [x, y, z, turn, size] = DANCE[i];
        if (wholeBones(s, i)) creature(p, (b) => b.at(x, y + bounce * 0.35 * d, z, turn, size * d), i, t, { walk: 0.7, party: true });
      }
      mole(p, (b) => b.at(3.2, bounce * 0.3, 4.4, 0.3 + Math.sin(beat * Math.PI * 0.5) * 0.5, 1.6 * d), t);
      if (dt > 0 && hash(Math.floor(t * 30), 3) < 0.1 * d) crumbs.confetti((hash(Math.floor(t * 30), 5) - 0.5) * 24, 10, 2 + hash(Math.floor(t * 30), 6) * 5, 16);
    }

    // ---- light and camera
    light(c.lights[0], 0, 9, 9, '#ffe2b8', 85, 34);
    light(c.lights[1], -9, 6, 7, '#ffd0a0', 34, 24);
    light(c.lights[2], 9, 6, 7, '#ffd0a0', 34, 24);
    light(c.lights[3], 0, 13, -1, '#ffe08a', 20 + 45 * glory, 26);
    const sway = Math.sin(t * 0.32) * 4.5 * (0.35 + 0.65 * d), near = Math.max(1, 1.78 / Math.max(0.5, c.stage.camera.aspect));
    c.rig.aim(sway, 7.6 + d * 0.4, (25.5 + d * 1.5) * near, sway * 0.12, 5.9 - d * 0.5, 0, 1.5, dt, 38);
    c.stage.sky.focus(0, 3, 1, 19);
  }
}
