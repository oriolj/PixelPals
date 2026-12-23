/** Treats, wind, fireworks, and the little bursts that answer every event. */
import type { Crumbs } from '@shared/blocks/contract.ts';
import { SEAT_COLORS } from '@shared/blocks/index.ts';
import { PARTY, PARTY_BPM, type GameEvent, type GameState, type Vec } from '../contract.ts';
import { clamp, hash, type Paint } from './paint.ts';
import { STRIPES } from './rainbow.ts';

interface Rocket extends Vec { fromY: number; color: string; second: string; big: boolean; shape: number; t: number }
interface Ring extends Vec { color: string; t: number; size: number }
interface Fly extends Vec { color: string; gem: boolean; t: number }
const FUSE = 0.38, BURN = 1.7;
const BRIGHT = ['#ffffff', '#fff2a0', '#ff8fc0', '#9affc0', '#a0e4ff'];

export class Effects {
  private rockets: Rocket[] = [];
  private rings: Ring[] = [];
  private flies: Fly[] = [];
  private shots = 0;
  /** 0..1: shakes the camera a little. */
  jolt = 0;
  constructor(private crumbs: Crumbs) {}

  reset(): void { this.rockets.length = this.rings.length = this.flies.length = 0; this.shots = 0; this.jolt = 0; }

  private ring(at: Vec, color: string, size: number): void { this.rings.push({ x: at.x, y: at.y, z: at.z, color, size, t: 0 }); }

  events(s: GameState, events: readonly GameEvent[]): void {
    const c = this.crumbs;
    for (const e of events) switch (e.type) {
      case 'mine': c.burst({ x: e.x, y: e.y + 0.3, z: e.z, block: e.block, count: 12, speed: 4.5 }); break;
      case 'snap':
        c.burst({ x: e.x, y: e.y + 0.1, z: e.z, block: e.block, count: 5, speed: 3 });
        c.burst({ x: e.x, y: e.y + 0.2, z: e.z, color: e.gold ? '#ffe25a' : '#ffffff', count: e.gold ? 14 : 7, speed: 3.6 });
        this.ring(e, e.gold ? '#ffe25a' : e.by === 'helper' ? '#d9c2ff' : SEAT_COLORS[e.by + 1], 1.5);
        break;
      case 'combo': c.burst({ x: e.x, y: e.y, z: e.z, color: '#ffe25a', count: 30, speed: 6 }); this.ring(e, '#ffe25a', 3.2); break;
      case 'bridge': {
        const rows = s.layout.bridges[e.leg].routes[e.route].rows;
        for (const f of [0.1, 0.5, 0.9]) { const r = rows[Math.floor(f * (rows.length - 1))]; c.confetti(r.x + 0.5, r.top + 0.6, r.z0 + r.width / 2, 26); }
        break;
      }
      case 'land': this.dust(e, 4); break;
      case 'hop': this.dust(e, 3); break;
      case 'toy': c.burst({ x: e.x, y: e.y + 0.4, z: e.z, color: e.kind === 'geyser' ? '#a8e4ff' : e.kind === 'snowman' ? '#ffffff' : '#ffe25a', count: 14, speed: 4.5 }); this.ring({ x: e.x, y: e.y - 0.4, z: e.z }, '#ffffff', 2); break;
      case 'sheep': c.burst({ x: e.x, y: e.y + 0.9, z: e.z, color: '#ffffff', count: 10, speed: 3 }); break;
      case 'gem': this.flies.push({ x: e.x, y: e.y, z: e.z, color: SEAT_COLORS[e.kid + 1], gem: true, t: 0 }); c.burst({ x: e.x, y: e.y, z: e.z, color: SEAT_COLORS[e.kid + 1], count: 16, speed: 4.5 }); break;
      case 'star': this.flies.push({ x: e.x, y: e.y, z: e.z, color: '#ffdf52', gem: false, t: 0 }); c.burst({ x: e.x, y: e.y, z: e.z, color: '#ffdf52', count: 8, speed: 3.5 }); break;
      case 'bump': this.jolt = Math.max(this.jolt, e.hard); this.dust(e, 4 + e.hard * 8); if (e.hard > 0.5) c.burst({ x: e.x, y: e.y + 1.4, z: e.z, color: '#ffdf52', count: 8, speed: 4 }); break;
      case 'shake': this.jolt = 1; c.burst({ x: e.x, y: e.y + 1, z: e.z, block: 'planks', count: 24, speed: 6 }); break;
      case 'boing': c.burst({ x: e.x, y: e.y, z: e.z, color: '#ffffff', count: 22, speed: 5 }); this.ring(e, '#ffffff', 3.4); break;
      case 'back': { const k = e.seat ? s.kids[e.seat - 1 as 0 | 1] : s.cart; this.ring(k, SEAT_COLORS[e.seat], 2); break; }
      case 'arrive': if (e.island) c.confetti(s.cart.x, s.cart.y + 1.2, s.cart.z, 34); break;
      case 'launch': this.jolt = 1; c.confetti(s.cart.x, s.cart.y + 0.5, s.cart.z, 60); this.ring(s.cart, '#ffe25a', 6); break;
      case 'open': c.confetti(s.cart.x, s.cart.y + 1.8, s.cart.z, 90); c.burst({ x: s.cart.x, y: s.cart.y + 1.8, z: s.cart.z, color: '#ffdf52', count: 40, speed: 8 }); this.ring({ x: s.cart.x, y: s.cart.y + 0.1, z: s.cart.z }, '#ffdf52', 5); break;
      case 'firework': {
        const color = SEAT_COLORS[e.seat];
        this.rockets.push({ x: e.x, y: e.y, z: e.z + (s.phase === 'treasure' ? 6 : 0), fromY: e.y - 8, color, second: BRIGHT[this.shots % BRIGHT.length], big: e.big, shape: this.shots++ % 4, t: 0 });
        if (this.rockets.length > 12) this.rockets.shift();
        break;
      }
      case 'note': { const r = e.seat ? s.kids[e.seat - 1 as 0 | 1] : s.cart; c.burst({ x: r.x, y: r.y + 0.3, z: r.z, color: STRIPES[e.stripe], count: 14, speed: 4 }); break; }
      case 'twirl': { const r = e.seat ? s.kids[e.seat - 1 as 0 | 1] : s.cart; c.burst({ x: r.x, y: r.y + 1, z: r.z, color: '#ffffff', count: 16, speed: 5 }); break; }
      case 'dance': { const r = e.seat ? s.kids[e.seat - 1 as 0 | 1] : s.cart.grownup; c.confetti(r.x, r.y + 1.6, r.z, 16); this.ring(r, SEAT_COLORS[e.seat], 2.6); break; }
      case 'phase': if (e.phase === 'party') { const i = s.layout.islands[PARTY]; for (const d of [-6, 0, 6]) c.confetti(i.cx + d, i.top + 2, i.cz, 45); } break;
      case 'dragon': if (e.mode === 'waking') this.jolt = 1; break;
      case 'full': case 'pass': case 'catch': case 'throw': case 'brake': case 'ding': case 'gust': case 'fall': break;
    }
  }
  private dust(at: Vec, count: number): void { this.crumbs.burst({ x: at.x, y: at.y + 0.1, z: at.z, color: '#f4ead2', count, speed: 2.2 }); }

  draw(s: GameState, p: Paint, dt: number, time: number): void {
    this.jolt = Math.max(0, this.jolt - dt * 2.5);
    for (const g of s.gems) if (!g.taken && Math.abs(g.x - s.cart.x) < 45 && Math.abs(g.leg - s.leg) < 2) {
      const y = g.y + Math.sin(time * 2.5 + g.id) * 0.12, color = SEAT_COLORS[g.kid + 1];
      p.gem.add(color, g.x, y, g.z, 0.95, undefined, undefined, 0, time * 1.8 + g.id, 0, 0.45);
      p.glass.add(color, g.x, g.y - 0.86, g.z, 0.8, 0.04, 0.8, 0, Math.PI / 4, 0, 0.6, 0.45);
      const tw = (time * 0.7 + hash(g.id)) % 1;
      if (tw < 0.25) p.star.add('#ffffff', g.x + 0.25, y + 0.35, g.z + 0.35, 0.5 * Math.sin((tw / 0.25) * Math.PI), undefined, undefined, 0, 0, tw * 3, 0.9);
    }
    for (const t of s.stars) if (!t.taken && Math.abs(t.x - s.cart.x) < 45 && Math.abs(t.leg - s.leg) < 2) {
      p.star.add('#ffdf52', t.x, t.y + Math.sin(time * 3 + t.id) * 0.1, t.z, 0.72, undefined, undefined, 0, Math.sin(time * 1.6 + t.id) * 0.9, 0, 0.45);
    }
    for (const f of this.flies) {
      f.t += dt * 1.7;
      const u = clamp(f.t), y = f.y + Math.sin(u * Math.PI * 0.6) * 2;
      if (f.gem) p.gem.add(f.color, f.x, y, f.z, 1.1 * (1 - u * u), undefined, undefined, 0, u * 14, 0, 0.7);
      else p.star.add(f.color, f.x + (s.cart.x - f.x) * u * u, y + (s.cart.y + 1.4 - y) * u * u, f.z + (s.cart.z - f.z) * u * u, 0.8 * (1 - u * 0.4), undefined, undefined, 0, u * 12, 0, 0.7);
    }
    keep(this.flies, (f) => f.t < 1);
    for (const r of this.rings) {
      r.t += dt * 2.4;
      const u = clamp(r.t), R = r.size * (0.35 + 0.65 * u) * 0.5;
      for (let i = 0; i < 12; i++) p.glass.add(r.color, r.x + Math.cos(i * 0.5236) * R, r.y + 0.06, r.z + Math.sin(i * 0.5236) * R, 0.1 + 0.05 * r.size * (1 - u), 0.05, R * 0.55, 0, -i * 0.5236, 0, 0.8, (1 - u) * 0.9);
    }
    keep(this.rings, (r) => r.t < 1);
    this.wind(s, p);
    this.fireworks(p, dt);
    if (s.phase === 'party') dancefloor(s, p);
  }

  /** Streaks with arrow heads that cross the bridge, and leaves among them. Clear already while it only warns. */
  private wind(s: GameState, p: Paint): void {
    const g = s.gust;
    if (g.phase === 'calm') return;
    const blow = g.phase === 'blow', strong = blow ? 1 : clamp(g.time * 3) * 0.85, speed = blow ? 17 : 8, c = s.cart;
    for (let i = 0; i < 20; i++) {
      const lane = c.x - 9 + i * 1.05 + hash(i) * 0.7, u = (g.time * speed / 16 + hash(i, 1)) % 1, z = c.z + g.dir * (u * 16 - 8);
      const y = c.y + 0.5 + hash(i, 2) * 2.8 + Math.sin(u * 7 + i) * 0.25, a = Math.sin(u * Math.PI) * strong * 0.85, len = blow ? 3.4 : 2.2;
      p.glass.add('#ffffff', lane, y, z, 0.12, 0.12, len, 0, 0, 0, 0.7, a);
      for (const d of [-1, 1]) p.glass.add('#ffffff', lane + d * 0.17, y, z + g.dir * (len / 2 - 0.12), 0.12, 0.12, 0.62, 0, -d * g.dir * 0.75, 0, 0.7, a);
      if (i % 2) p.box.add(i % 4 === 1 ? '#8fdc62' : '#ffc65a', lane + 0.5, y + 0.4 + Math.sin(u * 15) * 0.3, z + 1, 0.34 * Math.sin(u * Math.PI), 0.05, 0.2 * Math.sin(u * Math.PI), u * 12 + i, u * 9, 0, 0.2);
    }
  }

  private fireworks(p: Paint, dt: number): void {
    for (const f of this.rockets) {
      f.t += dt;
      if (f.t < FUSE) {
        const u = f.t / FUSE, y = f.fromY + (f.y - f.fromY) * u;
        for (let i = 0; i < 7; i++) p.box.add(i ? f.color : '#ffffff', f.x + Math.sin(i * 2 + f.t * 30) * 0.05 * i, y - i * 0.32, f.z, 0.3 - i * 0.03, undefined, undefined, 0, i, 0, 1);
        continue;
      }
      const t = f.t - FUSE, u = t / BURN, N = f.big ? 84 : 46, R = (f.big ? 5.6 : 3.6) * (1 - Math.exp(-4.2 * t)), fade = clamp((1 - u) * 1.8);
      for (let i = 0; i < N; i++) {
        let dx: number, dy: number, dz = 0;
        const a = (i / N) * Math.PI * 2;
        if (f.shape === 1) { dx = 0.062 * 16 * Math.sin(a) ** 3; dy = 0.062 * (13 * Math.cos(a) - 5 * Math.cos(2 * a) - 2 * Math.cos(3 * a) - Math.cos(4 * a)); }          // a heart
        else if (f.shape === 2) { const r = 0.55 + 0.45 * Math.abs(((i * 5) / N % 1) * 2 - 1); dx = Math.sin(a) * r; dy = Math.cos(a) * r; }                                    // a star
        else { const h = 1 - (2 * (i + 0.5)) / N, r = Math.sqrt(1 - h * h), b = i * 2.39996; dx = Math.cos(b) * r; dy = h; dz = Math.sin(b) * r; if (f.shape === 3 && i % 3 === 0) { dx *= 0.45; dy *= 0.45; dz *= 0.45; } }
        const k = R * (f.shape === 1 || f.shape === 2 ? 1.1 : 1), twinkle = 0.75 + 0.25 * Math.sin(t * 30 + i * 1.7), size = (f.big ? 0.36 : 0.3) * fade * twinkle;
        p.box.add(i % 3 === 0 ? f.second : f.color, f.x + dx * k, f.y + dy * k - t * t * 0.9, f.z + dz * k, size, undefined, undefined, i + t * 3, i, 0, 1);
      }
      if (t < 0.12) p.star.add('#fff8d8', f.x, f.y, f.z, (f.big ? 3.4 : 2.2) * (1 - t / 0.12), undefined, undefined, 0, 0, t * 9, 1);
    }
    keep(this.rockets, (f) => f.t < FUSE + BURN);
  }
}

function keep<T>(list: T[], good: (o: T) => boolean): void {
  let n = 0;
  for (const o of list) if (good(o)) list[n++] = o;
  list.length = n;
}

/** Coloured tiles on the big cloud that light up with the music. */
function dancefloor(s: GameState, p: Paint): void {
  const isle = s.layout.islands[PARTY], beat = (s.phaseTime * PARTY_BPM) / 60, step = Math.floor(beat), f = beat - step;
  for (let i = -4; i <= 4; i++) for (let j = -1; j <= 2; j++) {
    const lit = (i + j + step + 40) % 3 === 0, n = (((i + j * 2 + step) % 7) + 7) % 7;
    p.box.add(STRIPES[n], isle.cx + i * 1.7, isle.top + 0.03, isle.cz + 0.9 + j * 1.7, 1.56, 0.08 + (lit ? 0.05 * (1 - f) : 0), 1.56, 0, 0, 0, lit ? 0.65 * (1 - f) + 0.2 : 0.2);
  }
}
