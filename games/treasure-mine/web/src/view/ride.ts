/** The wild ride: a bent track, scenery that is built just ahead of the train, forks, gems on the walls. */
import * as THREE from 'three';
import { kit, SEAT_COLORS, type Block, type BlockSwarm } from '@shared/blocks/index.ts';
import { KIDS, lookOf, type GameEvent, type GameState, type Ride, type RideFork, type RideGem, type Zone } from '../contract.ts';
import { ANIMAL_TALL, animalIndex, light, type Ctx } from './crew.ts';
import { clamp01, ease, GEM_COLOR, hash, lerp, num, smooth, type Boxes } from './gfx.ts';
import { cart, heap } from './props.ts';

const LX = 2.5;                 // blocks from the middle to x = 1
const CHUNK = 16, CHUNKS = 8, BEHIND = 14;
const TINT: Record<Zone, string> = { burrow: '#ffb45a', mushrooms: '#ff6fc8', lake: '#3fc0ff', crystals: '#a877ff', kingdom: '#ffc94f', sky: '#ffffff' };
const DARK: Record<Zone, string> = { burrow: '#4a2a18', mushrooms: '#5a1f4c', lake: '#0f3f6a', crystals: '#33206a', kingdom: '#6a4212', sky: '#dff4ff' };

interface Frame { x: number; y: number; z: number; h: number; slope: number }
interface Chunk { swarm: BlockSwarm; key: string }

export class RideScene {
  readonly object = new THREE.Group();
  private chunks: Chunk[] = Array.from({ length: CHUNKS }, () => ({ swarm: kit.createSwarm(CHUNK * 74), key: '' }));
  private path = { x: new Float32Array(0), y: new Float32Array(0), z: new Float32Array(0), h: new Float32Array(0), g: new Float32Array(0) };
  private zones: Zone[] = [];
  private key = '';
  private last: GameState | null = null;
  private lag = 0; private side = 0; private fov = 48; private roll = 0; private tint = new THREE.Color('#ffb45a');

  constructor() {
    for (const c of this.chunks) this.object.add(c.swarm.object);
    this.object.visible = false;
  }

  /** Walk along the segments once; again only when a fork changes them. */
  private bend(r: Ride): void {
    const n = Math.ceil(num(r.length, 600)) + 160, p = this.path = { x: new Float32Array(n), y: new Float32Array(n), z: new Float32Array(n), h: new Float32Array(n), g: new Float32Array(n) };
    this.zones = [];
    let x = 0, y = 0, z = 0, h = 0, slope = 0, seg = 0;
    for (let i = 0; i < n; i++) {
      while (seg < r.segments.length - 1 && r.segments[seg + 1].s <= i) seg++;
      const g = r.segments[seg], past = i > r.length;
      slope = lerp(slope, past ? 0 : num(g.slope), 0.22);
      p.x[i] = x; p.y[i] = y; p.z[i] = z; p.h[i] = h; p.g[i] = slope;
      this.zones.push(g.zone);
      h += past ? 0 : num(g.curve); x += Math.sin(h); z -= Math.cos(h); y += slope;
    }
  }
  private frame(s: number): Frame {
    const p = this.path, last = p.x.length - 2, back = Math.min(0, s), v = Math.max(0, Math.min(last, s)), i = Math.floor(v), f = v - i;
    const h = lerp(p.h[i], p.h[i + 1], f);
    return { x: lerp(p.x[i], p.x[i + 1], f) + Math.sin(h) * back, y: lerp(p.y[i], p.y[i + 1], f), z: lerp(p.z[i], p.z[i + 1], f) - Math.cos(h) * back, h, slope: lerp(p.g[i], p.g[i + 1], f) };
  }
  private at(s: number, side: number, up: number): { x: number; y: number; z: number } {
    const f = this.frame(s);
    return { x: f.x + Math.cos(f.h) * side, y: f.y + up, z: f.z + Math.sin(f.h) * side };
  }

  events(c: Ctx, s: GameState, events: GameEvent[]): void {
    const { crumbs: k, rig } = c, r = s.ride;
    if (!this.key) return;
    for (const e of events) switch (e.type) {
      case 'grab': case 'net': k.burst({ ...this.at(e.s, (e.kid ? 1 : -1) * 4.9, 1.8), color: GEM_COLOR[e.gem], count: e.type === 'grab' ? 26 : 10, speed: 6 }); break;
      case 'star': k.burst({ ...this.at(e.s + 1.5, e.x * LX, 1.2), color: '#ffe14a', count: 18, speed: 6 }); break;
      case 'bumper': k.burst({ ...this.at(e.s + 2, e.x * LX, 0.6), color: '#ff7ab8', count: 26, speed: 7 }); rig.shake(0.2); break;
      case 'crest': k.confetti(...(Object.values(this.at(r.s + 5, 0, 2)) as [number, number, number]), 26); break;
      case 'fork': for (const d of [2, 5]) k.burst({ ...this.at(e.type === 'fork' ? r.s + d : 0, e.side * 3, 2.4), color: TINT[e.zone], count: 40, speed: 9 }); rig.shake(0.12); break;
      default:
    }
  }

  /** Returns how deep underground it feels, 0..1. */
  draw(c: Ctx, s: GameState, dt: number): number {
    const { pens: p, crew, t, rig } = c, r = s.ride, S = Math.max(0, Math.min(num(r.length, 600), num(r.s))), x = num(r.x) * LX;
    const key = `${s.seed}|${r.forks.map((f) => f.chosen).join()}`;
    if (key !== this.key) { this.key = key; this.bend(r); for (const k of this.chunks) if (s !== this.last) k.key = ''; }
    if (s !== this.last) { this.last = s; this.lag = this.side = x; }
    this.lag = lerp(this.lag, x, ease(5, dt)); this.side = lerp(this.side, x, ease(3.5, dt));
    this.build(S, r);

    // ---- the train
    const f = this.frame(S), heading = Math.PI / 2 - f.h, pitch = Math.atan(f.slope), hop = num(r.hop), tilt = num(r.tilt), roll = tilt * 0.42 + num(r.lean) * 0.08;
    const lift = hop + Math.abs(tilt) * 0.4 + Math.abs(Math.sin(S * 2.2)) * 0.04, front = this.at(S, x, lift);
    const place = (b: Boxes): Boxes => b.at(front.x, front.y, front.z, heading, 1.55, roll, pitch);
    cart(p, place, S / 0.42, 1);
    const cos = Math.cos(f.h), sin = Math.sin(f.h);
    /** A point of the front cart: to the right, up, ahead; it leans with the cart. */
    const on = (right: number, up: number, ahead: number): { x: number; y: number; z: number } => {
      const a = right * Math.cos(roll) + up * Math.sin(roll), u = up * Math.cos(roll) - right * Math.sin(roll) + ahead * f.slope;
      return { x: front.x + cos * a + sin * ahead, y: front.y + u, z: front.z + sin * a - cos * ahead };
    };
    const boss = crew.players[0], seat = on(0, 0.6, 0.35);
    boss.pose = 'ride';
    crew.put(boss, seat.x, seat.y, seat.z, Math.PI - f.h, 2.3, dt, pitch, -roll - num(r.lean) * 0.25);
    for (const k of KIDS) {
      const side = k ? 1 : -1, reach = clamp01(num(r.reach[k])), stretch = Math.sin(Math.min(1, reach * 1.25) * Math.PI * 0.5), color = SEAT_COLORS[k + 1];
      const bucket = place(p.solid), light2 = k ? '#ffd0a0' : '#a5d6ff';
      bucket.box(-0.15, 0.36, side * 0.98, 0.95, 0.12, 0.72, '#6b3f2a').box(-0.15, 0.58, side * 1.32, 1, 0.36, 0.08, color).box(-0.62, 0.58, side * 0.98, 0.08, 0.36, 0.72, color).box(0.34, 0.58, side * 0.98, 0.08, 0.36, 0.72, color).box(-0.15, 0.78, side * 1.34, 1.1, 0.08, 0.12, light2);
      const a = on(side * (1.55 + stretch * 0.35), 0.62, -0.25), actor = crew.players[k + 1];
      actor.pose = reach > 0.02 ? 'cheer' : hop > 0.4 ? 'cheer' : 'wave';
      crew.put(actor, a.x, a.y, a.z, Math.PI - f.h - side * (0.55 + 0.3 * stretch), 2.05, dt, 0, side * -0.0 - roll - side * stretch * 0.4);
      // the grabber: a springy arm with a big glove in the child's colour
      const from = 1.95, long = 0.35 + 2.55 * stretch, up = 1.5 + stretch * 0.25;
      const arm = p.solid.at(front.x, front.y, front.z, -f.h, 1, 0, 0);
      for (let i = 0; i < 6; i++) arm.box(side * (from + long * (i + 0.5) / 6), up + (i % 2 ? 0.05 : -0.05), 0.1, long / 6 + 0.06, 0.12, 0.12, i % 2 ? '#fff6e0' : light2, 0, 0, (i % 2 ? 0.5 : -0.5) * (1 - stretch));
      const hand = side * (from + long + 0.2);
      arm.box(hand, up, 0.1, 0.36, 0.46, 0.36, color).box(hand + side * 0.26, up + 0.2, 0.1, 0.32, 0.12, 0.28, color).box(hand + side * 0.26, up - 0.2, 0.1, 0.32, 0.12, 0.28, color).box(hand - side * 0.2, up, 0.1, 0.1, 0.52, 0.42, '#ffffff');
      const h = on(side * 1.9, 2, 0);
      p.halos.add(h.x, h.y, h.z, 2.1, color, 0.14 + reach * 0.4);
      const m = on(side * 1.75, 3.15 + 0.1 * Math.sin(t * 4 + k), -0.2);
      p.bright.at(m.x, m.y, m.z, -f.h).box(0, 0.12, -0.03, 0.62, 0.3, 0.04, '#ffffff').box(0, 0.12, 0, 0.5, 0.2, 0.04, color).box(0, -0.06, -0.03, 0.42, 0.42, 0.04, '#ffffff', 0, 0, Math.PI / 4).box(0, -0.05, 0, 0.3, 0.3, 0.04, color, 0, 0, Math.PI / 4);
    }
    const nose = on(0, 1.6, 2.2);
    p.halos.add(nose.x, nose.y, nose.z, 1.8, '#ffd98a', 0.2);
    if (Math.abs(tilt) > 0.35 && hop < 0.1) for (let i = 0; i < 4; i++) { const q = on(Math.sign(tilt) * 0.9, 0.1, -0.6 - i * 0.35 - hash(Math.floor(t * 30), i) * 0.3); p.bright.at(q.x, q.y + hash(Math.floor(t * 30), i, 2) * 0.4, q.z).box(0, 0, 0, 0.1, 0.1, 0.1, i % 2 ? '#fff0a0' : '#ffb03a'); }

    // ---- the cart with the net: animals and treasure
    const NET = 3.7, g = this.frame(S - NET), back = this.at(S - NET, this.lag, hop * 0.6), turn = Math.PI / 2 - g.h, slope = Math.atan(g.slope);
    const b = p.solid.at(back.x, back.y, back.z, turn, 1, 0, slope);
    b.box(0, 0.5, 0, 2.3, 0.2, 2.5, '#6b3f2a');
    for (const z of [-1.2, 1.2]) { b.box(0, 0.8, z, 2.4, 0.5, 0.1, '#3f8f86').box(0, 1.06, z, 2.5, 0.1, 0.16, '#ffd84a'); for (const w of [-0.75, 0.75]) b.box(w, 0.3, z, 0.6, 0.6, 0.14, '#4a4660', 0, 0, -S / 0.3).box(w, 0.3, z, 0.6, 0.6, 0.13, '#5c5876', 0, 0, -S / 0.3 + 0.78); }
    b.box(-1.18, 0.8, 0, 0.1, 0.5, 2.4, '#357a72').box(-1.2, 1.06, 0, 0.16, 0.1, 2.5, '#ffd84a').box(1.18, 0.8, 0, 0.1, 0.5, 2.4, '#357a72').box(1.9, 0.5, 0, 1.6, 0.12, 0.12, '#5c5876');
    const gc = Math.cos(g.h), gs = Math.sin(g.h);
    s.animals.forEach((an, i) => {
      if (!an.awake) return;
      const row = Math.floor(i / 3), col = i % 3 - 1, a = crew.animals[animalIndex(an)], lx = col * 0.78, lz = row ? -0.7 : 0.05;
      a.pose = Math.sin(t * 0.8 + i * 2.1) > 0.75 ? 'wave' : 'ride';
      crew.put(a, back.x + gc * lx + gs * lz, back.y + 0.6 + row * -0.02 + (row ? 0 : 0.3) + Math.abs(Math.sin(t * 7 + i)) * 0.06, back.z + gs * lx - gc * lz, -g.h + (hash(i, 3) - 0.5) * 0.9, ANIMAL_TALL[lookOf(an.depth)] * 0.92, dt);
    });
    heap(p, back.x + gs * 0.65, back.y + 0.72, back.z - gc * 0.65, turn + Math.PI / 2, s.banked[0] + s.banked[1], 1.2, 1.3);

    for (const m of r.gems) this.gem(c, s, m, S, front, back);
    for (const h of r.things) {
      if (h.s < S - 7 || h.s > S + 75 || this.hidden(r, h.s, S)) continue;
      const q = this.at(h.s, num(h.x) * LX, 0), hit = h.hit >= 0 ? s.time - h.hit : -1, fh = this.frame(h.s).h;
      if (h.type === 'star') {
        if (hit >= 0) continue;
        const y = q.y + 1.15 + Math.sin(t * 3 + h.id) * 0.12;
        p.bright.at(q.x, y, q.z, -fh + Math.sin(t * 2 + h.id) * 0.6);
        for (let i = 0; i < 5; i++) { const a = i * Math.PI * 0.4; p.bright.box(-Math.sin(a) * 0.25, Math.cos(a) * 0.25, 0, 0.27, 0.5, 0.16, '#ffd92e', 0, 0, a); }
        p.bright.box(0, 0, 0, 0.4, 0.4, 0.2, '#ffef8a');
        p.halos.add(q.x, y, q.z, 1.1, '#ffc52e', 0.35);
      } else {
        const boing = hit >= 0 ? Math.exp(-hit * 4) * Math.sin(hit * 22) * 0.4 : Math.sin(t * 5 + h.id) * 0.04, tall = 1 + boing;
        const m = p.solid.at(q.x, q.y, q.z, -fh);
        m.box(0, 0.4 * tall, 0, 0.75, 0.8 * tall, 0.75, '#fff3da').box(0, 0.95 * tall, 0, 1.9 - boing, 0.5, 1.9 - boing, '#ff4f6a').box(0, 1.25 * tall, 0, 1.35 - boing, 0.3, 1.35 - boing, '#ff6b80');
        for (const [dx, dy] of [[-0.6, 0.95], [0.55, 1.02], [0, 1.22]]) m.box(dx, dy * tall, 0.94 - (dy > 1.1 ? 0.24 : 0), 0.32, 0.26, 0.06, '#ffffff');
        for (const e of [-0.17, 0.17]) m.box(e, 0.5 * tall, 0.38, 0.1, 0.16, 0.04, '#2a1f45');
        m.box(0, 0.32 * tall, 0.38, 0.2, 0.06, 0.04, '#c0405a');
        p.halos.add(q.x, q.y + 1, q.z + 0.4, 1.9, '#ff5a80', 0.4);
      }
    }
    for (const k of r.forks) this.fork(c, k, S);
    this.portal(c, S);

    // ---- light and camera
    const here = this.zones[Math.round(S + 6)] ?? 'sky', nextTint = TINT[here];
    this.tint.lerp(new THREE.Color(nextTint), ease(3, dt));
    const hex = `#${this.tint.getHexString()}`, open = smooth((S - 462) / 22), dim = 1 - open * 0.8;
    const l0 = this.at(S + 5, x, 5), l1 = this.at(S - 4, this.side, 4.6), l2 = this.at(S + 16, 0, 4), l3 = this.at(S + 32, 0, 4);
    light(c.lights[0], l0.x, l0.y, l0.z, '#ffe0b0', 48 * dim, 24);
    light(c.lights[1], l1.x, l1.y, l1.z, '#fff0d8', 45 * dim, 14);
    light(c.lights[2], l2.x, l2.y, l2.z, hex, 95 * dim, 26);
    light(c.lights[3], l3.x, l3.y, l3.z, hex, 95 * dim, 28);
    this.fov = lerp(this.fov, 47 + num(r.speed) * 0.75, ease(2, dt));
    this.roll = lerp(this.roll, -num(r.segments.findLast((q) => q.s <= S)?.curve ?? 0) * 2.6, ease(2.5, dt));
    const e = this.at(S - 9.6, this.side * 0.75, 5.7), look = this.at(S + 8, this.side * 0.55, 1.1);
    const eyeY = e.y + Math.max(-1.2, Math.min(0.7, (front.y - lift + 5.7 - e.y) * 0.6)), jitter = Math.sin(t * 31) * 0.012 * num(r.speed) / 10;
    rig.cut();
    rig.aim(e.x, eyeY + jitter, e.z, look.x, lerp(look.y, front.y - lift - 0.3, 0.55), look.z, 1, dt, this.fov, this.roll);
    c.stage.sky.focus(front.x, front.y, front.z, 17);
    return 1 - open;
  }

  /** Nothing is shown behind a fork nobody has taken yet, nor beyond the mouth of the mountain. */
  private hidden(r: Ride, at: number, S: number): boolean { return r.forks.some((f) => !f.chosen && f.s > S && at > f.s) || (at > 480 && S < 478); }

  private gem(c: Ctx, s: GameState, g: RideGem, S: number, front: { x: number; y: number; z: number }, back: { x: number; y: number; z: number }): void {
    const p = c.pens, side = g.kid ? 1 : -1, color = GEM_COLOR[g.gem], t = c.t;
    if (g.s < S - 14 || g.s > S + 80 || this.hidden(s.ride, g.s, S)) return;
    const w = this.at(g.s, side * 5, num(g.h, 1) + 0.55), h = this.frame(g.s).h;
    if (g.state === 'ahead') {
      p.gems.add(g.gem, w.x, w.y, w.z, 1.3, 0.15, -h + Math.sin(t * 2 + g.id) * 0.7);
      const b = p.bright.at(w.x, w.y, w.z, -h), seat = SEAT_COLORS[g.kid + 1], near = Math.abs(g.s - S) < num(s.ride.speed) * 0.4, k = near ? 1.5 + 0.15 * Math.sin(t * 25) : 1.3;
      for (const e of [-1, 1]) b.box(0, e * 0.62 * k, 0, 1.36 * k, 0.13, 0.13, seat).box(e * 0.62 * k, 0, 0, 0.13, 1.24 * k, 0.13, seat);
      p.solid.at(w.x, w.y, w.z, -h).box(side * 1.3, 0, -0.1, 1, 0.14, 0.14, '#8a5a38');
      p.halos.add(w.x, w.y, w.z + 0.1, near ? 2.6 : 1.8, near ? '#ffffff' : color, 0.55);
      return;
    }
    const age = s.time - g.at;
    if (age < 0 || age > 0.75) return;
    const kidX = front.x + Math.cos(h) * side * 2.6, kidZ = front.z + Math.sin(h) * side * 2.6;
    const a = g.state === 'grabbed' ? smooth(age / 0.2) : 0, b = smooth((age - (g.state === 'grabbed' ? 0.25 : 0)) / 0.5);
    const mx = lerp(w.x, kidX, a), my = lerp(w.y, front.y + 2, a), mz = lerp(w.z, kidZ, a);
    const px = lerp(mx, back.x, b), py = lerp(my, back.y + 1.2, b) + Math.sin(b * Math.PI) * 1.8, pz = lerp(mz, back.z, b);
    p.gems.add(g.gem, px, py, pz, 1 - b * 0.4, age * 9, age * 12);
    p.halos.add(px, py, pz, 1.5, color, 0.8 * (1 - b * 0.6));
  }

  private fork(c: Ctx, f: RideFork, S: number): void {
    const d = f.s - S;
    if (d > 95 || d < (f.chosen ? -2.5 : 0)) return;
    const q = this.frame(f.s), p = c.pens, t = c.t;
    for (const side of [-1, 1] as const) {
      const zone = side < 0 ? f.left : f.right, tint = TINT[zone], shut = clamp01((d - 0.2) / 1.3), glow = clamp01((95 - d) / 30);
      const m = this.at(f.s, side * 3.45, 0), b = p.bright.at(m.x, m.y, m.z, -q.h);
      // the arch, and a coloured curtain that hides what comes
      for (const e of [-1, 1]) b.box(e * 2.75, 2.9, 0.3, 0.5, 5.8, 0.6, tint);
      b.box(0, 5.9, 0.3, 6, 0.55, 0.6, tint);
      if (shut > 0) for (const e of [-1, 1]) for (let i = 0; i < 4; i++) b.box(e * (1.25 + (1 - shut) * 1.25), 0.72 + i * 1.44, -0.5, 2.52 * shut, 1.46, 0.1, i ? DARK[zone] : tint);
      this.sign(p.solid.at(m.x, m.y + 3.1, m.z, -q.h, 1.25 + 0.08 * Math.sin(t * 4 + side)), zone, shut);
      p.halos.add(m.x, m.y + 3, m.z + 1, 4.6, tint, 0.45 * glow);
      const chase = Math.floor(t * 6) % 6;
      for (let i = 0; i < 6; i++) b.box(-2.75 + (i + 0.5) * 0.92, 5.9, 0.66, 0.34, 0.3, 0.1, i === chase ? '#ffffff' : DARK[zone]);
    }
    // the rock around and between them
    const m = this.at(f.s, 0, 0), b = p.solid.at(m.x, m.y, m.z, -q.h);
    b.box(0, 3, 0, 0.9, 6.4, 0.8, '#7d5b45').box(0, 7.6, 0, 16, 2.9, 0.9, '#6a4c3c').box(-7.2, 3, 0, 1.9, 6.4, 0.9, '#6a4c3c').box(7.2, 3, 0, 1.9, 6.4, 0.9, '#6a4c3c');
  }
  /** A picture of where a tunnel goes. */
  private sign(b: Boxes, zone: Zone, k: number): void {
    if (k < 0.3) return;
    switch (zone) {
      case 'mushrooms': b.box(0, -0.35, 0, 0.6, 0.9, 0.4, '#fff3da').box(0, 0.3, 0, 1.9, 0.6, 0.5, '#ff6fc8').box(0, 0.75, 0, 1.2, 0.4, 0.5, '#ff8fd6').box(-0.45, 0.32, 0.26, 0.32, 0.3, 0.06, '#fff').box(0.4, 0.5, 0.26, 0.3, 0.3, 0.06, '#fff'); break;
      case 'lake': b.box(0, -0.25, 0, 1.3, 1.1, 0.4, '#5fd0ff').box(0, 0.45, 0, 0.8, 0.5, 0.4, '#5fd0ff').box(0, 0.85, 0, 0.35, 0.5, 0.4, '#8fe2ff').box(-0.32, -0.3, 0.22, 0.2, 0.5, 0.05, '#ffffff'); break;
      case 'crystals': b.box(0, 0.1, 0, 0.6, 1.8, 0.4, '#b98bff').box(0, 1.05, 0, 0.36, 0.36, 0.4, '#e2d0ff', 0, 0, Math.PI / 4).box(-0.6, -0.3, 0, 0.42, 1, 0.4, '#7df6ff', 0, 0, 0.4).box(0.6, -0.3, 0, 0.42, 1, 0.4, '#ff8fd0', 0, 0, -0.4); break;
      case 'kingdom': b.box(0, -0.3, 0, 1.4, 1.1, 0.4, '#ffe9c7').box(0, 0.4, 0, 1.8, 0.35, 0.5, '#ff6b5e').box(0, 0.72, 0, 1.1, 0.35, 0.5, '#ff6b5e').box(0, 1.02, 0, 0.4, 0.3, 0.5, '#ff6b5e').box(0, -0.5, 0.22, 0.4, 0.7, 0.05, '#7d4a2f').box(-0.45, -0.15, 0.22, 0.3, 0.3, 0.05, '#ffc22e').box(0.45, -0.15, 0.22, 0.3, 0.3, 0.05, '#ffc22e'); break;
      default:
    }
  }
  /** Daylight at the end of the tunnel. */
  private portal(c: Ctx, S: number): void {
    const d = 480 - S;
    if (d > 80 || d < -2) return;
    const m = this.at(480, 0, 0), h = this.frame(480).h, k = clamp01(d / 10);
    if (d > 1) c.pens.bright.at(m.x, m.y, m.z, -h).box(0, 3, 0, 13.4 * k, 6.4 * k + 0.1, 0.1, '#e9f8ff').box(0, 3, 0.05, 10 * k, 5 * k, 0.1, '#ffffff');
    c.pens.halos.add(m.x, m.y + 3, m.z + 1, 11, '#dff2ff', clamp01((80 - d) / 40));
  }

  // ---- scenery -------------------------------------------------------------
  private build(S: number, r: Ride): void {
    const first = Math.floor((S - BEHIND) / CHUNK);
    let budget = 2; // a new game fills everything at once, a rolling train one or two
    const empty = this.chunks.every((c) => !c.key);
    for (let i = 0; i < CHUNKS; i++) {
      const n = first + i, chunk = this.chunks[((n % CHUNKS) + CHUNKS) % CHUNKS], from = n * CHUNK;
      const taken = r.forks.filter((f) => f.s < from + CHUNK).map((f) => f.chosen).join();
      const key = `${n}|${taken}`;
      if (chunk.key === key || (!empty && budget <= 0)) continue;
      budget--;
      chunk.key = key;
      chunk.swarm.begin();
      for (let q = from; q < from + CHUNK; q++) this.slice(chunk.swarm, q);
      chunk.swarm.end();
    }
  }

  private slice(w: BlockSwarm, q: number): void {
    const f = this.frame(q + 0.5), cos = Math.cos(f.h), sin = Math.sin(f.h), zone = this.zones[Math.max(0, q)] ?? 'burrow', wob = q & 1 ? 0.004 : 0;
    const put = (b: Block, side: number, up: number, scale = 1, glow = 0, ahead = 0, spin = 0, lean = 0): void =>
      w.add(b, f.x + cos * side + sin * ahead, f.y + up + wob, f.z + sin * side - cos * ahead, scale, 0, -f.h + spin, lean, glow);
    const h = (i: number): number => hash(q, i, 17), every = (n: number, off = 0): boolean => ((q + off) % n + n) % n === 0;
    const floor = (a: Block, b: Block, half: number): void => { for (let x = -half; x <= half; x++) put(every(2) && Math.abs(x) <= 3 ? b : a, x, -0.5); };
    /** Two walls and a vault. */
    const tube = (a: Block, b: Block, wide: number, tall: number, glow = 0): void => {
      for (const s of [-1, 1]) {
        for (let y = 0; y < tall; y++) put(hash(q >> 1, y >> 1, s) < 0.3 ? b : a, s * (wide + (hash(q >> 1, y, s + 5) < 0.25 ? -0.4 : 0)), y + 0.5, 1, glow);
        put(a, s * (wide - 1), tall + 0.5, 1, glow);
      }
      for (let x = -wide + 2; x <= wide - 2; x += 1) put(hash(q >> 1, x >> 1, 9) < 0.3 ? b : a, x, tall + 1.3, 1, glow);
    };
    switch (zone) {
      case 'burrow':
        floor('dirt', 'planks', 6); tube('dirt', 'stone', 7, 8);
        if (every(9)) { for (const s of [-1, 1]) { for (let y = 0; y < 9; y++) put('wood', s * 6.2, y + 0.5); put('lamp', s * 5.4, 4.6, 0.8, 0.9); } for (let x = -6; x <= 6; x++) put('planks', x, 8.7); }
        if (h(1) < 0.4) put('leaves', (h(2) - 0.5) * 10, 8.8 - h(3) * 0.5, 0.7 + h(4) * 0.4);
        break;
      case 'mushrooms':
        floor('grass', 'planks', 7); tube('cobble', 'stone', 8, 8);
        if (every(5)) for (const s of [-1, 1]) {
          const tall = 2 + Math.floor(hash(q, s, 3) * 4), cap = (['pink', 'purple', 'red', 'orange'] as const)[Math.floor(hash(q, s, 4) * 4)], x = s * (6.3 + hash(q, s, 5) * 0.6);
          for (let y = 0; y < tall; y++) put('white', x, y + 0.5, 0.95, 0.12);
          for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) put(cap, x + i, tall + 0.5, 1, 0.55, j);
          put(cap, x, tall + 1.4, 1, 0.6);
          for (const [i, j] of [[1, 0.4], [-0.6, 1]]) put('white', x + i * 0.82, tall + 0.6, 0.42, 0.5, -j * 1.2);
        }
        if (h(1) < 0.5) put((['pink', 'purple', 'white'] as const)[Math.floor(h(2) * 3)], (h(3) < 0.5 ? -1 : 1) * (4.6 + h(4)), 0.3, 0.4, 0.6);
        break;
      case 'lake':
        for (let x = -4; x <= 4; x++) if (Math.abs(x) === 4) put('wood', x, -0.4); else put('planks', x, -0.5);
        for (const s of [-1, 1]) { for (let x = 5; x <= 10; x++) put('water', s * x, -1.6 + 0.08 * Math.sin(q * 0.7 + x), 1, 0.22); if (every(6)) put('wood', s * 4, 0.6); if (every(12)) put('lamp', s * 4, 1.4, 0.6, 0.9); }
        for (const s of [-1, 1]) for (let y = 0; y < 8; y += 2) put(hash(q >> 1, y, s) < 0.35 ? 'ice' : 'stone', s * 11, y, 2, hash(q >> 1, y, s) < 0.35 ? 0.3 : 0.05);
        if (every(2)) for (let x = -9; x <= 9; x += 2) put(hash(q, x, 2) < 0.25 ? 'ice' : 'stone', x, 9.2, 2, 0.08);
        if (h(1) < 0.3) { const s = h(2) < 0.5 ? -1 : 1, x = s * (6.5 + h(3) * 3); for (let y = 0; y < 3; y++) put('ice', x, -0.6 + y * 0.9, 1.1 - y * 0.3, 0.45, 0, h(5) * 2); }
        if (h(4) < 0.3) for (let y = 0; y < 3; y++) put('ice', (h(6) - 0.5) * 14, 8 - y * 0.8, 1 - y * 0.28, 0.4, 0, 0.7);
        break;
      case 'crystals':
        floor('cobble', 'purple', 6); tube('cobble', 'purple', 8, 8, 0.06);
        for (const s of [-1, 1]) if (hash(q, s, 1) < 0.42) {
          const kind = (['purple', 'ice', 'pink', 'blue'] as const)[Math.floor(hash(q, s, 2) * 4)], size = 0.7 + hash(q, s, 3) * 0.8, x = s * (6.2 + hash(q, s, 4)), high = hash(q, s, 6) < 0.3;
          for (let i = 0; i < 4; i++) put(kind, x - s * i * size * 0.32, (high ? 6.5 - i * size * 0.7 : 0.3 + i * size * 0.75), size * (1 - i * 0.2), 0.75, 0, 0.78, s * 0.4);
        }
        break;
      case 'kingdom': {
        floor('cobble', 'sand', 5);
        for (const s of [-1, 1]) {
          const n = Math.floor((q + (s > 0 ? 3 : 0)) / 6), k = q + (s > 0 ? 3 : 0) - n * 6, tall = 3 + Math.floor(hash(n, s, 1) * 4), wall = (['white', 'sand', 'brick', 'planks'] as const)[Math.floor(hash(n, s, 2) * 4)], roof = (['red', 'blue', 'purple', 'orange'] as const)[Math.floor(hash(n, s, 3) * 4)];
          put('grass', s * 6, -0.5); put('grass', s * 7, -0.5);
          if (k < 5) {
            for (let y = 0; y < tall; y++) put((k === 1 || k === 3) && y % 2 === 1 ? 'lamp' : k === 2 && y < 1 ? 'wood' : wall, s * 7, y + 0.5, 1, (k === 1 || k === 3) && y % 2 === 1 ? 0.9 : 0.1);
            put(roof, s * 6.7, tall + 0.5, 1.02, 0.2); put(roof, s * 7.7, tall + 1.3, 1.02, 0.2);
            if (k === 2) { put(roof, s * 7, tall + 1.4, 1, 0.2); put(roof, s * 7, tall + 2.2, 0.7, 0.2); put('yellow', s * 7, tall + 2.9, 0.4, 0.5); }
          } else { put('wood', s * 6.6, 0.5, 0.6); put('leaves', s * 6.6, 1.5, 1.5); }
          if (every(2)) put('black', s * 10, 6, 2); if (every(2)) put('black', s * 10, 8, 2);
        }
        if (every(6)) for (let x = -6; x <= 6; x++) put((['red', 'yellow', 'green', 'blue', 'pink'] as const)[(x + 10) % 5], x, 7.6 + x * x * 0.035, 0.34, 0.6, 0, 0, 0.78);
        if (every(2)) for (let x = -8; x <= 8; x += 2) put('black', x, 11, 2);
        if (h(1) < 0.4) put('lamp', (h(2) - 0.5) * 13, 9.6, 0.35, 1);
        break;
      }
      case 'sky': {
        for (let x = -4; x <= 4; x++) put(Math.abs(x) === 4 ? (every(2) ? 'red' : 'white') : 'planks', x, Math.abs(x) === 4 ? -0.2 : -0.5);
        if (every(8)) for (const s of [-1, 1]) for (let y = 0; y < 9; y += 2) put('wood', s * 3.4, -2 - y, 2);
        if (h(1) < 0.32) { const s = h(2) < 0.5 ? -1 : 1, x = s * (13 + h(3) * 22), y = -9 + h(4) * 17; for (let i = 0; i < 4; i++) put('cloud', x + (i - 1.5) * 2.6, y + (i % 3 ? 0.9 : 0), 3.4 - Math.abs(i - 1.5) * 0.7, 0.25); }
        if (every(13)) { // a floating island with a tree
          const s = h(5) < 0.5 ? -1 : 1, x = s * (9.5 + h(6) * 5), y = -3 + h(7) * 4;
          for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) { put('grass', x + i * 2, y, 2, 0, j * 2); if (!i || !j) put('dirt', x + i * 1.6, y - 1.9, 1.9, 0, j * 1.6); }
          put('dirt', x, y - 3.6, 1.6);
          for (let i = 0; i < 3; i++) put('wood', x, y + 1.5 + i, 1);
          for (const [i, j, e] of [[0, 0, 5.2], [1.3, 0, 4.2], [-1.3, 0, 4.2], [0, 1.3, 4.2], [0, -1.3, 4.2]]) put('leaves', x + i, y + e, 1.7, 0, j);
        }
        break;
      }
    }
  }
}
