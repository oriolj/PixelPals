/** Down in the mountain: bodies, finds, gems, the gate, and the camera that keeps the crew together. */
import * as THREE from 'three';
import { SEAT_COLORS } from '@shared/blocks/index.ts';
import {
  DEPTH_ROWS, DEPTHS, FOSSILS, GATE_COLS, KIDS, LAMPS, lookOf, MINERALS, OPEN, COLS, PIECES, STRIDE, TICK, wholeBones, type BoneKind, type Find, type GameEvent, type GameState, type GemKind, type KidIndex,
} from '../contract.ts';
import { Blasts } from './blast.ts';
import { ANIMAL_TALL, animalIndex, light, type Ctx } from './crew.ts';
import { bone, creature } from './fossils.ts';
import { clamp01, ease, GEM_COLOR, hash, lerp, num, smooth } from './gfx.ts';
import { material, Mine } from './mine.ts';
import { balloon, cart, glint, heap, mole, sooty } from './props.ts';

const KID_LIGHT = ['#bfe0ff', '#ffd9b0'], BALLOON_LIGHT = ['#bfe0ff', '#ffe0c0'];
const CAVE_TINT = { burrow: '#ffb45a', mushrooms: '#ff7ad0', lake: '#4fc8ff', crystals: '#b98bff', kingdom: '#ffd27a' };
const LANE = [1.05, 1.4];
const UP = new THREE.Vector3(), Y = new THREE.Vector3(0, 1, 0);
/** A piece on its way to the picture on the gate. */
interface Flight { depth: number; piece: number; bone: BoneKind; x: number; y: number; t: number }
interface Ring { x: number; y: number; t: number; c: string; size: number }

/** The middle of the mountain, in blocks. */
const MID = COLS;

export class Dig {
  readonly mine = new Mine();
  private blasts = new Blasts();
  private flights: Flight[] = [];
  private alive = new Map<number, number>(); // by depth: when its fossil came alive, in c.t
  private centre = { x: 0, y: 0 };           // of the last blast
  private trail: { x: number; y: number }[] = [];
  private rings: Ring[] = [];
  private busy = [0, 0];          // keeps the pick swinging between strokes
  private lampPop = 0;
  private last: GameState | null = null;
  private cam = { x: MID, y: -6, d: 20 };

  constructor() { this.mine.object.add(this.blasts.object); }

  events(c: Ctx, s: GameState, events: GameEvent[]): void {
    const { crumbs: k, rig } = c;
    for (const e of events) switch (e.type) {
      case 'fuse': this.ring(e.x * 2, -e.y * 2, '#ffd23f', 2.6); k.burst({ x: e.x * 2, y: -e.y * 2 + 1, z: 2.6, color: '#ffe48a', count: 16, speed: 5 }); break;
      case 'boom': this.centre = { x: e.x, y: e.y }; this.blasts.boom(c, e); break;
      case 'tumble': k.burst({ x: e.x * 2, y: -e.y * 2 + 0.8, z: 2, color: '#3b3546', count: 22, speed: 5 }); break;
      case 'dig': if (e.who === 'blast') { this.blasts.scatter(e, this.centre); break; } k.burst({ x: e.c * 2 + 1, y: -(e.r * 2 + 1), z: 1.7, block: material(e.cell, e.r), count: 24, speed: 5 }); rig.shake(0.05); break;
      case 'hit': k.burst({ x: e.c * 2 + 1, y: -(e.r * 2 + 1), z: 2, block: material(e.cell, e.r), count: 7, speed: 3.5 }); break;
      case 'clonk': k.burst({ x: e.c * 2 + 1, y: -(e.r * 2 + 1), z: 2.1, color: '#ffe48a', count: 8, speed: 5 }); break;
      case 'whack': rig.shake(0.16); this.ring(e.x * 2, -e.y * 2, SEAT_COLORS[e.kid + 1], 2.6); break;
      case 'land': k.burst({ x: e.x * 2, y: -e.y * 2 + 0.2, z: 1.6, block: 'sand', count: 6, speed: 2.4 }); break;
      case 'splash': k.burst({ x: e.x * 2, y: -e.y * 2 + 0.6, z: 1.6, block: 'water', count: 22, speed: 6 }); break;
      case 'reveal': k.burst({ x: e.x * 2, y: -e.y * 2, z: 2.3, color: '#fff2a8', count: 14, speed: 4 }); this.ring(e.x * 2, -e.y * 2, '#fff2a8', 2); break;
      case 'vein': this.reaction(c, e.gem, e.x * 2, -e.y * 2); break;
      case 'pickup': k.burst({ x: e.x * 2, y: -e.y * 2, z: 2, color: SEAT_COLORS[e.kid + 1], count: 8, speed: 3 }); break;
      case 'bank': k.burst({ x: e.x * 2, y: -e.y * 2 + 0.4, z: 1.8, color: GEM_COLOR[e.gem], count: 10, speed: 4 }); break;
      case 'wake': k.confetti(e.x * 2, -e.y * 2, 2, 26); this.ring(e.x * 2, -e.y * 2, SEAT_COLORS[e.kid + 1], 3); break;
      case 'bone': k.burst({ x: e.x * 2, y: -e.y * 2, z: 2, color: '#fff3da', count: 22, speed: 5 }); this.ring(e.x * 2, -e.y * 2, '#fff3da', 2.4); this.flights.push({ depth: e.depth, piece: e.piece, bone: e.bone, x: e.x * 2, y: -e.y * 2, t: 0 }); break;
      case 'cave': k.burst({ x: e.x * 2, y: -e.y * 2, z: 1.8, color: CAVE_TINT[e.kind], count: 40, speed: 7 }); break;
      case 'rail': k.burst({ x: e.c * 2 + 1, y: -(e.r + 1) * 2 + 0.2, z: 1.7, color: e.perfect ? '#ffd84a' : '#d9dfee', count: e.perfect ? 9 : 4, speed: 3 }); break;
      case 'bell': this.ring(s.cart.x * 2, -s.cart.y * 2 + 1.4, '#ffd84a', 1.8); break;
      case 'cartBump': rig.shake(0.08); break;
      case 'mole': k.burst({ x: e.x * 2, y: -e.y * 2 + 0.4, z: 1.7, block: 'dirt', count: 24, speed: 5 }); break;
      case 'lamp': { this.lampPop = 1; const p = this.lamp(s.depth, e.count - 1); k.burst({ x: p.x, y: p.y, z: 2.6, color: '#ffe48a', count: 14, speed: 4 }); break; }
      case 'gate': for (const x of [MID - 4, MID + 4]) k.confetti(x, -(s.depth * STRIDE + DEPTH_ROWS) * 2 + 1, 2, 40); rig.shake(0.2); break;
      default:
    }
  }
  /** Every mineral comes out in its own way. */
  private reaction(c: Ctx, gem: GemKind, x: number, y: number): void {
    const { crumbs: k } = c, color = GEM_COLOR[gem], burst = (col: string, count: number, speed: number, up = 0): void => k.burst({ x, y: y + up, z: 2, color: col, count, speed });
    this.ring(x, y, color, 3);
    switch (gem) {
      case 'gold': burst(color, 20, 4, 0.6); burst('#fff0a8', 14, 3, 1.1); break;                 // a little rain of dust
      case 'ruby': burst(color, 34, 9); break;                                                    // one hot spark burst
      case 'emerald': burst(color, 18, 6); burst('#b6ffcf', 12, 3); break;
      case 'amber': burst(color, 14, 3); burst('#7ba02e', 14, 6); break;                          // old leaves
      case 'diamond': burst('#ffffff', 26, 10); this.ring(x, y, '#ffffff', 4.2); break;           // a white flash
      case 'moonstone': burst(color, 14, 2.5); this.ring(x, y, '#eaf2ff', 5); this.ring(x, y, '#8fb4ff', 6.5); break;
      case 'geode': k.burst({ x, y, z: 2, block: 'stone', count: 26, speed: 6 }); burst(color, 24, 8); break; // the shell cracks
      case 'crystal': for (const col of ['#ff4fc8', '#ffd0f4', '#ff7be0']) burst(col, 14, 8); break;
      case 'rainbow': for (const col of ['#ff5a6a', '#ffb02e', '#ffe84a', '#4fe07a', '#4fb4ff', '#b06bff']) burst(col, 9, 8); k.confetti(x, y + 0.5, 2.4, 34); this.ring(x, y, '#ffffff', 5); break;
    }
  }
  private ring(x: number, y: number, c: string, size: number): void { this.rings.push({ x, y, c, size, t: 0 }); if (this.rings.length > 14) this.rings.shift(); }
  /** Half the lamps on each side of the gate, lighting up from the outside in. */
  private lamp(depth: number, i: number): { x: number; y: number } {
    const pair = Math.floor(i / 2), side = i % 2 ? 1 : -1, half = Math.ceil(LAMPS / 2);
    return { x: MID + side * (3.6 + (half - 1 - pair) * 1.58), y: -(depth * STRIDE + DEPTH_ROWS) * 2 - 1.05 };
  }

  draw(c: Ctx, s: GameState, dt: number): void {
    const { pens: p, crew, t } = c, { bright, halos, gems } = p;
    if (s !== this.last) { this.last = s; this.trail = []; this.rings = []; this.flights = []; this.alive.clear(); this.blasts.clear(); c.rig.cut(); }
    this.mine.update(s, dt);
    this.mine.shine(s, halos, bright, t);

    // ---- the cart and the grown-up
    const thrown = num(s.cart.tumble), cx = num(s.cart.x, COLS / 2) * 2 + s.cart.dir.x * s.cart.speed * TICK * s.between * 2, cy = -num(s.cart.y, 1) * 2 + Math.sin(Math.PI * thrown) * 1.1, down = s.phase === 'descend' ? smooth(s.phaseTime / 0.5) : 0;
    const turn = s.cart.facing > 0 ? 0 : Math.PI, jolt = s.cart.work * 0.12 * Math.sin(t * 50), hang = down * 0.12 * Math.sin(t * 3) + Math.sin(thrown * 9) * 0.35 * thrown;
    cart(p, (b) => b.at(cx, cy + Math.abs(jolt), 0.85, turn, 1, 0, hang), s.cart.wheel * 2 / 0.27 * 1, 1);
    heap(p, cx - Math.cos(turn) * 0.42, cy + 0.72, 0.85, turn, s.banked[0] + s.banked[1], 0.85, 0.7, Math.min(MINERALS.length, 4 + s.depth));
    const boss = crew.players[0];
    boss.pose = s.cart.work > 0.1 ? 'mine' : 'ride';
    crew.put(boss, cx + Math.cos(turn) * 0.22, cy + 0.42 + Math.abs(jolt), 0.8, s.cart.facing * 0.95, 1.75, dt, 0, hang);
    sooty(p, (b) => b.at(cx + Math.cos(turn) * 0.22, cy + 0.42, 0.8, s.cart.facing * 0.95, 1, 0, hang), 1.75, s.cart.soot, t);
    halos.add(cx + Math.cos(turn) * 1.02, cy + 1.45, turn ? 1.25 : 0.6, 1.7, '#ffc861', 0.22 + 0.05 * Math.sin(t * 9));
    if (down) balloon(p, cx, cy + 1.7, 0.9, down * 1.35, '#ffd84a', '#fff4c0', t * 1.4);
    light(c.lights[0], cx + s.cart.facing * 0.8, cy + 2.2, 9, '#ffcf8a', 125, 26);
    halos.add(cx, cy + 0.9, 1.7, 1.7, SEAT_COLORS[0], 0.07);

    // ---- the children
    for (const k of KIDS) this.child(c, s, k, dt);

    const flash = this.blasts.draw(c, s, dt);

    // ---- animals and fossils follow
    for (const a of s.animals) {
      if (!a.awake) continue;
      const actor = crew.animals[animalIndex(a)], fresh = s.time - a.wokeAt < 1.1;
      actor.pose = fresh ? 'cheer' : a.speed > 0.2 ? 'run' : 'idle';
      actor.speed = a.speed * 2;
      crew.put(actor, a.x * 2, -a.y * 2, 0.55 + a.kid * 0.2, a.facing * 1.15, ANIMAL_TALL[lookOf(a.depth)] * (fresh ? 1 + 0.25 * Math.sin((s.time - a.wokeAt) * 3) : 1), dt);
    }
    this.fossils(c, s);
    this.flying(c, s, dt);

    // ---- what the rock hides and what came out of it
    for (const f of s.finds) if (f.lit && !f.out && Math.abs(f.depth - s.depth) < 2) this.hint(c, f);
    for (const g of s.gems) {
      if (g.state === 'banked') continue;
      const x = g.x * 2, y = -g.y * 2, carried = g.state === 'carried', z = carried ? LANE[g.kid] + 0.25 : 2.75;
      const half = g.gem === 'geode' && !carried ? (g.kid ? 0.7 : -0.7) : 0; // the two halves open towards their children
      gems.add(g.gem, x, y, z, carried ? 0.68 : 0.95, 0.1, carried ? Math.sin(t * 1.5 + g.id) * 0.5 : half || Math.sin(t * 7 + g.id) * 0.8, carried ? 0 : Math.sin(t * 9 + g.id) * 0.3);
      halos.add(x, y, z + 0.3, carried ? 0.7 : 1.3, carried ? SEAT_COLORS[g.kid + 1] : GEM_COLOR[g.gem], carried ? 0.35 : 0.6);
    }
    if (s.mole.active) {
      const pop = Math.min(1, s.mole.t / 0.25), up = pop * (1 + 0.25 * Math.sin(Math.min(1, s.mole.t / 0.5) * Math.PI));
      mole(p, (b) => b.at(s.mole.x * 2, -s.mole.y * 2, 1.5, Math.sin(t * 2) * 0.3, 0.95 * Math.max(0.01, up)), t);
      halos.add(s.mole.x * 2, -s.mole.y * 2 + 1.35, 1.9, 1.6, '#ffe48a', 0.6);
    }
    this.gate(c, s, dt);
    for (const r of this.rings) {
      r.t += dt / 0.45;
      const e = 1 - (1 - clamp01(r.t)) ** 3, w = 0.2 * (1 - r.t), half = r.size * (0.25 + 0.75 * e) * 0.5;
      if (r.t < 1) bright.at(r.x, r.y, 2.5, 0, 1, 0, r.t * 0.6).box(0, half, 0, half * 2 + w, w, 0.05, r.c).box(0, -half, 0, half * 2 + w, w, 0.05, r.c).box(half, 0, 0, w, half * 2, 0.05, r.c).box(-half, 0, 0, w, half * 2, 0.05, r.c);
    }
    this.rings = this.rings.filter((r) => r.t < 1);
    const cave = s.caves.filter((v) => v.found && v.depth === s.depth).sort((a, b) => Math.hypot(a.c - this.cam.x / 2, a.r + this.cam.y / 2) - Math.hypot(b.c - this.cam.x / 2, b.r + this.cam.y / 2))[0];
    if (cave) light(c.lights[3], (cave.c + cave.w / 2) * 2, -(cave.r + cave.h * 0.4) * 2, 4, CAVE_TINT[cave.kind], 30 * clamp01((s.time - cave.foundAt) / 0.8), 12);
    else light(c.lights[3], MID, -(s.depth * STRIDE + DEPTH_ROWS) * 2 + 1.5, 3, '#ffb04a', 6 + 22 * s.gateOpen + 14 * this.lampPop, 11);
    // A blast lights the whole floor; otherwise the nearest moonstone or rainbow heart does, softly.
    const lamp = s.finds.find((f) => f.depth === s.depth && !f.out && f.kind === 'vein' && (f.gem === 'moonstone' || f.gem === 'rainbow'));
    if (flash) light(c.lights[4], flash.x, flash.y, 5, '#ffb060', 48 * flash.k * flash.k, 22);
    else if (lamp) light(c.lights[4], lamp.c * 2 + 1, -(lamp.r * 2 + 1), 5, GEM_COLOR[lamp.gem], 15 + 3 * Math.sin(t * 1.6), 12);
    this.camera(c, s, dt);
  }

  private child(c: Ctx, s: GameState, k: KidIndex, dt: number): void {
    const { pens: p, crew, t } = c, kid = s.kids[k], actor = crew.players[k + 1], color = SEAT_COLORS[k + 1];
    const x = num(kid.x + kid.vx * TICK * s.between, COLS / 2) * 2, y = -num(kid.y + kid.vy * TICK * s.between, 1) * 2, z = LANE[k];
    this.busy[k] = kid.swing > 0.05 || kid.whack > 0 ? 0.3 : Math.max(0, this.busy[k] - dt);
    const mining = this.busy[k] > 0, speed = Math.abs(num(kid.vx)) * 2;
    actor.setTool(mining || kid.balloon < 0.1 ? 'pick' : 'none');
    actor.pose = mining ? 'mine' : kid.balloon > 0.15 ? 'wave' : kid.swimming ? 'fall' : speed > 0.6 ? 'run' : kid.onGround ? 'idle' : 'fall';
    actor.speed = speed;
    const squash = 1 + 0.12 * kid.whack;
    const lean = mining ? kid.dir.y * 0.35 : 0, wobble = kid.balloon > 0.15 ? Math.sin(t * 3 + k) * 0.12 : kid.swimming ? Math.sin(t * 5) * 0.1 : 0;
    const turn = kid.facing * (mining && kid.dir.y ? 0.5 : 1.0), tall = 1.8 * squash;
    if (kid.tumble > 0) { // two somersaults round their own middle
      actor.pose = 'fall';
      const a = -Math.PI * 4 * (1 - kid.tumble ** 2), h = tall * 0.5, up = UP.set(0, Math.cos(a), Math.sin(a)).applyAxisAngle(Y, turn);
      crew.put(actor, x - up.x * h, y + h - up.y * h, z + 0.5 - up.z * h, turn, tall, dt, a);
      sooty(p, (b) => b.at(x - up.x * h, y + h - up.y * h, z + 0.5 - up.z * h, turn, 1, a), tall, kid.soot, t);
    } else {
      crew.put(actor, x, y, z, turn, tall, dt, lean, wobble);
      sooty(p, (b) => b.at(x, y, z, turn, 1, lean, wobble), tall, kid.soot, t);
    }
    if (kid.soot > 0.1) for (let i = 0; i < 3; i++) { const u = (t * 0.9 + i / 3) % 1; p.solid.at(x + Math.sin(u * 6 + i) * 0.2, y + 1.9 + u * 1.1, z, u * 3).box(0, 0, 0, 0.3 * (1 - u), 0.3 * (1 - u), 0.3 * (1 - u), '#5a5468'); }
    if (kid.balloon > 0.03) balloon(p, x, y + 1.7, z, 0.35 + 0.75 * clamp01(kid.balloon), color, BALLOON_LIGHT[k], t * 2 + k);
    // a pointer in the child's colour, over the rock, over the gems on the head
    let head = y + 1.95;
    for (const g of s.gems) if (g.kid === k && g.state === 'carried') head = Math.max(head, -g.y * 2 + 0.5);
    const py = head + 0.42 + Math.sin(t * 4 + k) * 0.08 + clamp01(kid.balloon) * 1.5;
    p.bright.at(x, py, 2.5).box(0, 0.12, -0.03, 0.62, 0.3, 0.04, '#ffffff').box(0, 0.12, 0, 0.5, 0.2, 0.04, color).box(0, -0.06, -0.03, 0.42, 0.42, 0.04, '#ffffff', 0, 0, Math.PI / 4).box(0, -0.05, 0, 0.3, 0.3, 0.04, color, 0, 0, Math.PI / 4);
    p.halos.add(x, y + 0.8, z + 0.6, 1.8, color, 0.12);
    if (kid.swing > 0.55) p.halos.star(x + kid.dir.x * 1.1, y + 0.8 - kid.dir.y * 1.1, 2.4, 1.1 + kid.whack, '#fff6d0', kid.swing);
    light(c.lights[1 + k], x + kid.dir.x * 1.2, y + 1.1 - kid.dir.y * 1.2, 5.2, KID_LIGHT[k], 22, 12);
  }

  private hint(c: Ctx, f: Find): void {
    const { pens: p, t } = c, x = f.c * 2 + 1, y = -(f.r * 2 + 1), z = 2.05, b = p.solid, look = lookOf(f.depth);
    if (f.kind === 'vein') {
      // One big stone to know it by, and small ones around it.
      const col = GEM_COLOR[f.gem], glows = f.gem === 'moonstone' || f.gem === 'rainbow', lean = (hash(f.id, 2) - 0.5) * 0.5;
      p.solid.at(x, y, z - 0.02, 0, 1, 0, hash(f.id, 5) * 3).box(0, 0, 0, 1.45, 1.25, 0.05, '#2d2140').box(0, 0, 0, 1.2, 1.5, 0.05, '#2d2140');
      if (f.gem === 'geode') { // still a plain ball with a crack that shines
        const gap = 0.05 + 0.03 * Math.sin(t * 3 + f.id);
        p.gems.add('geode', x - gap, y, z + 0.32, 1.25, 0, Math.PI / 2, 0); p.gems.add('geode', x + gap, y, z + 0.32, 1.25, 0, -Math.PI / 2, 0);
        p.bright.at(x, y, z + 0.9).box(0, 0.12, 0, 0.08 + gap, 0.42, 0.04, '#d9b0ff', 0, 0, 0.3).box(0, -0.18, 0, 0.08 + gap, 0.36, 0.04, '#d9b0ff', 0, 0, -0.35);
      } else {
        p.gems.add(f.gem, x, y, z + 0.18, 1.22, 0.1, Math.sin(t * 1.1 + f.id) * 0.35, lean);
        for (let i = 0; i < 3; i++) { const a = i * 2.1 + hash(f.id, 1) * 6, r = 0.72; p.gems.add(f.gem, x + Math.cos(a) * r, y + Math.sin(a) * r, z + 0.02, 0.36 + hash(f.id, i) * 0.12, 0.2, a, a); }
      }
      if (glows) for (let i = 0; i < 6; i++) { // a wreath of light around it, not over it
        const a = i * Math.PI / 3 + t * 0.25;
        p.halos.add(x + Math.cos(a) * 1.7, y + Math.sin(a) * 1.7, z + 0.1, 1.7, col, 0.3 + 0.1 * Math.sin(t * 1.6 + f.id));
      }
      glint(p.halos, x + 0.45 + 0.1 * Math.sin(t * 1.3 + f.id), y + 0.45, z + 0.9, col, t + f.id * 1.7, 0.6);
    } else if (f.kind === 'animal') {
      const col = ['#ffffff', '#fbeaff', '#6f78b8'][look], ring = SEAT_COLORS[f.kid + 1], breath = 1 + 0.05 * Math.sin(t * 1.8 + f.id);
      b.at(x, y - 0.1, z).box(0, 0, 0, 1.5, 1.3, 0.05, ring).box(0, 0, 0.02, 1.3, 1.1, 0.05, '#3a2436');
      b.at(x, y - 0.15, z, 0, breath).box(0, -0.05, 0.08, 1, 0.72, 0.12, col);
      if (look === 0) b.box(0, -0.1, 0.18, 0.24, 0.16, 0.12, '#ff8a3c').box(0, 0.38, 0.1, 0.26, 0.18, 0.1, '#ff5a5a');
      else b.box(-0.42, 0.3, 0.08, 0.24, 0.26, 0.1, col, 0, 0, 0.3).box(0.42, 0.3, 0.08, 0.24, 0.26, 0.1, col, 0, 0, -0.3).box(0, -0.16, 0.17, 0.3, 0.22, 0.1, look === 1 ? '#7a6a9c' : '#9aa3d8').box(0, -0.09, 0.23, 0.12, 0.08, 0.04, '#2a1f45');
      for (const d of [-0.28, 0.28]) b.box(d, 0.08, 0.16, 0.2, 0.05, 0.04, look === 2 ? '#1d1838' : '#2a1f45').box(d * 1.3, -0.1, 0.15, 0.14, 0.09, 0.03, '#ff9fb8');
      for (let i = 0; i < 3; i++) { const u = (t * 0.4 + i / 3) % 1; p.bright.at(x + 0.5 + Math.sin(u * 7) * 0.14 + u * 0.3, y + 0.35 + u * 1.3, z + 0.3).box(0, 0, 0, 0.14 + u * 0.2, 0.14 + u * 0.2, 0.04, '#dff4ff', 0, 0, Math.PI / 4); }
      p.halos.add(x, y, z + 0.5, 1.7, ring, 0.35);
    } else {
      b.at(x, y, z - 0.02).box(0, 0, 0, 1.6, 1.4, 0.05, '#3a2a44').box(0, 0, 0, 1.4, 1.6, 0.05, '#3a2a44');
      bone(p, (q) => q.at(x, y, z + 0.14, 0, 1.12, 0, (hash(f.id, 4) - 0.5) * 0.5), FOSSILS[f.depth].pieces[f.piece], t);
      glint(p.halos, x + 0.55, y + 0.5, z + 0.7, '#ffe9c0', t + f.id, 0.6);
    }
  }

  /** Finished fossils trot behind the cart, half-found ones ride on it. */
  private fossils(c: Ctx, s: GameState): void {
    const { pens: p, t } = c, x = s.cart.x, y = s.cart.y, head = this.trail[0];
    if (Number.isFinite(x + y)) {
      if (!head || Math.hypot(head.x - x, head.y - y) > 3) this.trail = [{ x, y }];
      else if (Math.hypot(head.x - x, head.y - y) > 0.1) { this.trail.unshift({ x, y }); if (this.trail.length > 60) this.trail.pop(); }
    }
    // The last three that came alive; the others wait at the party.
    const whole = FOSSILS.map((_, d) => d).filter((d) => wholeBones(s, d) && !this.flights.some((f) => f.depth === d)).slice(-3).reverse();
    whole.forEach((d, place) => {
      if (!this.alive.has(d)) this.alive.set(d, d === s.depth ? t : -9);
      const i = Math.min(this.trail.length - 1, 15 + place * 15), at = this.trail[i], next = this.trail[Math.max(0, i - 2)], age = clamp01((t - this.alive.get(d)!) / 1.1);
      if (!at || (i < 6 && age >= 1)) return; // no room behind the cart yet
      const right = Math.abs(next.x - at.x) > 0.02 ? next.x > at.x : s.cart.facing > 0, moving = s.cart.speed > 0.3 ? 1 : 0, g = this.gateAt(d), k = smooth(age);
      const px = lerp(g.x, at.x * 2, k), py = lerp(g.y - 0.8, -at.y * 2, k) + Math.sin(k * Math.PI) * 2.5; // it hops off the gate
      creature(p, (b) => b.at(px, py, lerp(2.4, 0.45, k), right ? -0.25 : Math.PI + 0.25, lerp(1, d === 5 ? 0.7 : 0.9, k)), d, t, { walk: age < 1 ? 1 : moving });
    });
  }
  private gateAt(depth: number): { x: number; y: number } { return { x: MID, y: -(depth * STRIDE + DEPTH_ROWS) * 2 - 0.95 }; }

  /** Bones fly to their place in the picture on the gate. */
  private flying(c: Ctx, s: GameState, dt: number): void {
    const { pens: p, t, crumbs } = c;
    for (const f of this.flights) {
      f.t += dt / 0.75;
      const g = this.gateAt(f.depth), k = smooth(f.t), x = lerp(f.x, g.x, k), y = lerp(f.y, g.y, k) + Math.sin(k * Math.PI) * 1.8;
      if (f.t < 1) { bone(p, (b) => b.at(x, y, 3, Math.sin(f.t * 6) * 0.5, lerp(1.35, 0.8, k), 0, f.t * 6), f.bone, t); p.halos.add(x, y, 3.3, 1.6, '#ffe9c0', 0.5); continue; }
      crumbs.burst({ x: g.x, y: g.y, z: 2.5, color: '#fff3da', count: 16, speed: 4 });
      if (s.bones[f.depth].filter(Boolean).length === PIECES && !this.flights.some((o) => o !== f && o.depth === f.depth && o.t < 1)) crumbs.confetti(g.x, g.y + 1, 2.6, 60);
    }
    this.flights = this.flights.filter((f) => f.t < 1);
  }

  private gate(c: Ctx, s: GameState, dt: number): void {
    const { solid: b, bright, halos } = c.pens, t0 = c.t;
    this.lampPop = Math.max(0, this.lampPop - dt);
    for (let d = Math.max(0, s.depth - 1); d <= Math.min(DEPTHS - 1, s.depth + 1); d++) {
      const row = d * STRIDE + DEPTH_ROWS, y = -row * 2, now = d === s.depth;
      const free = s.grid[row * COLS + GATE_COLS[0]] === OPEN;
      // First the picture is finished and comes alive, then the doors slide.
      const open = now && s.phase === 'dig' ? smooth((s.gateOpen - 0.55) / 0.45) : free ? 1 : 0;
      for (const side of [-1, 1]) {
        const x = MID + side * (1 + open * 1.94);
        b.at(x, y - 1, 0.98).box(0, 0, 0, 1.98, 1.94, 1.9, '#d98f3a').box(-side * 0.06, 0, 0.96, 1.86, 1.72, 0.06, '#e8a548');
        b.at(MID + side * 2.12, y - 1, 1).box(0, 0, 0, 0.34, 2.05, 2.2, '#ffc83a').box(0, 0, 1.12, 0.2, 1.5, 0.05, '#fff0a8');
      }
      // The fossil of this floor, piece by piece.
      if (!free && open < 0.05 && d >= s.depth) {
        const found = s.bones[d].map((has, i) => has && !this.flights.some((f) => f.depth === d && f.piece === i)), gone = found.every(Boolean) && now;
        if (!gone) creature(c.pens, (q) => q.at(MID - [0.05, 0.05, 0.1, 0.05, 0.1, 0.2][d], y - 1.82, 2.2, 0, [1.12, 0.98, 0.92, 0.98, 0.98, 0.82][d]), d, t0, { found });
        if (now && found.some(Boolean) && !gone) halos.add(MID, y - 0.9, 2.9, 2.4, '#ffe2a0', 0.12 * found.filter(Boolean).length);
      }
      const lit = now ? s.lamps : d < s.depth ? LAMPS : 0;
      for (let i = 0; i < LAMPS; i++) {
        const p = this.lamp(d, i), on = i < lit, pop = on && i === lit - 1 ? this.lampPop : 0, k = 1 + pop * 0.6;
        b.at(p.x, p.y, 2.06, 0, k * 0.94).box(0, 0, 0, 1.06, 1.06, 0.14, on ? '#ffb52e' : '#6d6a86').box(0, 0, 0.05, 0.82, 0.82, 0.14, '#2f2a45');
        bright.at(p.x, p.y, 2.2, 0, k).box(0, 0, 0, 0.62, 0.62, 0.08, on ? '#fff0a0' : '#4d4a68');
        if (on) halos.add(p.x, p.y, 2.5, 1.5 + pop * 2, '#ffb83a', 0.55 + pop);
      }
      if (now && s.gateOpen > 0) for (let i = 0; i < 4; i++) halos.add(MID, y + 0.3 + i * 0.9 * s.gateOpen, 1.4, 2.2 - i * 0.3, '#ffd98a', 0.4 * s.gateOpen);
    }
  }

  /** One floor fills the picture: the camera stands still while they dig, and rides along on the way down. */
  private camera(c: Ctx, s: GameState, dt: number): void {
    const { camera } = c.stage, aspect = num(camera.aspect, 1.78), tan = Math.tan(Math.PI / 9);
    const d = Math.max((DEPTH_ROWS + 1.2) / tan, (COLS + 0.6) / (tan * aspect));
    const middle = (depth: number): number => -(depth * STRIDE * 2 + DEPTH_ROWS + 0.85);
    let y = middle(s.depth);
    if (s.phase === 'descend') {
      const lowest = -Math.max(num(s.cart.y), num(s.kids[0].y), num(s.kids[1].y)) * 2 + 1;
      y = Math.min(y, Math.max(middle(s.depth + 1), lowest));
    }
    const rate = s.phase === 'descend' ? 4 : 2.6, m = this.cam, k = ease(rate, dt);
    m.x = MID; m.y = lerp(m.y, y, k); m.d = d;
    c.rig.aim(MID, y + d * 0.1, 2 + d, MID, y, 2, rate, dt);
    c.stage.sky.focus(MID, m.y, 1, 14);
  }
}
