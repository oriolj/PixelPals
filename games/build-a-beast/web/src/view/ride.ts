/** The ride and the parade. The beast stays near z = 0 and the road slides by: z = ride.s - s. */
import * as THREE from 'three';
import { kit, type Actor } from '@shared/blocks/index.ts';
import { PARADE_BPM, PARADE_X, ROAD_HALF, type GameEvent, type GameState, type RideThing, type Seat, type TrickKind } from '../contract.ts';
import { col, SEAT, type Context, type SolidKind } from './context.ts';
import type { Beast } from './beast.ts';
import { PARTY } from './particles.ts';
import { Road, type Mood, type Plane } from './scenery.ts';
import { clamp, ease, mix, PI, place, smooth } from './util.ts';
import { RIDER_SIZE, SIT } from './workshop.ts';

type Target = Extract<RideThing, { type: 'target' }>;
interface Stream { kind: TrickKind; seat: Seat; figure: number; t: number; long: number; big: number; emitted: number; target: Target | null }
const GOLD = col('#ffd23f'), WHITE = col('#ffffff'), a = new THREE.Vector3(), b = new THREE.Vector3();
const HIT = 0.24;                                   // the trick needs this long to reach what it pops
const PUDDLE = [col('#58b9f5'), col('#ff8fc0'), col('#8fd8ff')];
const CROWD = ['sheep', 'chicken', 'pig', 'chicken', 'sheep', 'pig'] as const;
/** The parade is wider than the simulation's: big beasts need their elbows. */
const paradeX = (i: number) => PARADE_X[i] * 1.36;
const paradeZ = (i: number) => (i === 0 ? 5 : 0);  // the little one leads

export class RideScene {
  private road: Road;
  private streams: Stream[] = [];
  private burst = new Set<number>();
  private squash = 0;
  private roar = [0, 0, 0];
  private nextRocket = 0;
  private crowd: Actor[] = [];
  private bank = 0;

  constructor(private c: Context, plane: Plane) { this.road = new Road(c.road, plane); }

  reset(): void { this.streams.length = 0; this.burst.clear(); this.squash = 0; this.roar = [0, 0, 0]; this.nextRocket = 0.8; this.bank = 0; }
  hide(): void { this.road.hide(); for (const x of this.crowd) x.object.visible = false; }

  events(state: GameState, events: readonly GameEvent[]): void {
    const { parts } = this.c, { ride } = state;
    for (const e of events) {
      switch (e.type) {
        case 'trick':
          this.streams.push({ kind: e.kind, seat: e.seat, figure: e.figure, t: 0, long: 0.42, big: 1, emitted: 0, target: null });
          this.roar[e.figure] = 1;
          break;
        case 'duet': {
          const model = this.c.beasts[e.figure].model;
          this.streams.push({ kind: model.trick, seat: 0, figure: e.figure, t: 0, long: 0.8, big: 1.9, emitted: 0, target: null });
          for (let i = 0; i < 3; i++) this.rocket(state.phase === 'parade', PARTY[(i * 2 + 1) % 6]);
          break;
        }
        case 'target': {
          const t = ride.things.find((x): x is Target => x.type === 'target' && x.kid === e.kid && x.s === e.s);
          const free = this.streams.find((s) => s.seat === e.kid + 1 && !s.target && s.t < 0.05);
          if (!t) break;
          if (free) free.target = t;
          else this.streams.push({ kind: this.c.beasts[state.index].model.trick, seat: (e.kid + 1) as Seat, figure: state.index, t: 0, long: 0.3, big: 1, emitted: 0, target: t });
          break;
        }
        case 'star': parts.shoot({ x: e.x, y: e.h + 0.5, z: ride.s - e.s, count: 7, spread: 7, vy: 3, kind: 'stars', size: 0.8, colors: [GOLD, WHITE], gravity: 5, life: 0.7 }); break;
        case 'puddle': parts.shoot({ x: e.x, y: 0.4, z: ride.s - e.s, count: 24, spread: 9, vy: 6, kind: 'water', size: 1.1, colors: [PUDDLE[state.index], WHITE], gravity: 20, life: 0.9 }); break;
        case 'land': this.squash = 0.8; parts.shoot({ x: ride.x, y: 0.3, z: 0, count: 14, spread: 9, vy: 2, size: 0.3, colors: [WHITE, col('#e8d9b0')], life: 0.6 }); break;
        case 'jump': this.squash = -0.6; break;
        case 'cheer': { const o = this.c.actors[e.seat].object.position; parts.shoot({ x: o.x, y: o.y + 2, z: o.z, count: 5, spread: 5, vy: 3, kind: 'stars', size: 0.7, colors: [SEAT[e.seat]], life: 0.7 }); break; }
        default:
      }
    }
  }
  private rocket(parade: boolean, color: THREE.Color): void {
    const { parts } = this.c;
    if (parade) parts.firework(parts.between(-24, 24), parts.between(17, 25), parts.between(-30, -16), color);
    else parts.firework(parts.between(-16, 16), parts.between(15, 21), parts.between(-38, -24), color);
  }

  draw(state: GameState, dt: number, snap: boolean): void {
    const parade = state.phase === 'parade', { c } = this, { ride } = state;
    this.road.show((parade ? 0 : state.index) as Mood, parade);
    this.road.update(ride.s);
    this.squash *= Math.exp(-dt * 6);
    this.roar = this.roar.map((r) => Math.max(0, r - dt * 1.8));
    c.beasts.forEach((x, i) => {
      x.root.visible = parade || i === state.index;
      x.hang(-1);
      if (!x.root.visible) return;
      x.sync(); x.fresh.length = 0; x.setAlive(true);
    });
    c.ghosts.begin(dt); c.ghosts.end();
    if (parade) this.parade(state, dt, snap); else this.ride(state, dt, snap);
    this.trickle(state, dt);
    c.beasts.forEach((x) => { if (x.root.visible) x.update(dt); });
  }

  // ---- riding -------------------------------------------------------------------------------------------------
  private ride(state: GameState, dt: number, snap: boolean): void {
    const { c } = this, { ride } = state, beast = c.beasts[state.index], w = Math.sin(state.time * 22) * ride.wobble;
    for (const x of this.crowd) x.object.visible = false;
    this.bank += (ride.vx - this.bank) * (snap ? 1 : ease(8, dt));
    beast.root.position.set(ride.x, ride.h, 0);
    beast.root.rotation.set(0, PI - this.bank * 0.035 + w * 0.06, 0);
    beast.move({ t: state.time, speed: ride.speed * (ride.h > 0 ? 0.3 : 1), pitch: clamp(-ride.vh * 0.022, -0.22, 0.22), roll: this.bank * 0.016 + w * 0.1, squash: this.squash, roar: this.roar[state.index] }, dt);
    beast.root.updateMatrixWorld(true);
    c.drawDecos(beast, state.time);
    for (const seat of [0, 1, 2] as Seat[]) this.rider(state, beast, seat, seat ? ride.aim[seat - 1] : clamp(ride.vx / 11, -1, 1), dt);
    this.things(state);
    for (const s of [60, 190, 320, ride.length - 8]) this.arch(ride.s - s);
    this.camera(state, beast, dt, snap);
  }
  private rider(state: GameState, beast: Beast, seat: Seat, lean: number, dt: number): void {
    const { c } = this, actor = c.actors[seat], happy = state.ride.trick[seat] > 0.25 || (seat > 0 && state.kids[seat - 1].cheer > 0.4);
    if (!(seat ? state.kids[seat - 1].present : state.grownup)) { actor.object.visible = false; return; }
    const parade = state.phase === 'parade';
    c.seatActor(seat, parade ? beast.perchMatrix(c.m2) : beast.riderMatrix(seat, c.m2, true), parade ? 1.7 : seat ? RIDER_SIZE : 1.1);
    actor.object.rotateZ(-lean * 0.35);
    actor.pose = happy ? 'cheer' : parade ? 'dance' : 'ride';
    if (actor.pose === 'ride') actor.object.position.y += SIT;
    actor.speed = 0; actor.beat = state.phaseTime * PARADE_BPM / 60;
    actor.update(dt);
  }
  private things(state: GameState): void {
    const { c } = this, { solid, glow, m, parts } = c, { ride, time } = state;
    for (const t of ride.things) {
      const ahead = t.s - ride.s;
      if (ahead < -22 || ahead > 135) continue;
      const z = -ahead, grow = smooth((135 - ahead) / 18);
      if (t.type === 'star') {
        if (!t.taken) solid.add('bigStar', place(m, t.x, t.h + 0.55, z, 0.78 * grow, 0, time * 3 + t.id));
      } else if (t.type === 'puddle') {
        const splash = t.hit < 0 ? 1 : 1.15;
        solid.add('puddle', place(m, t.x, 0.03, z, t.r * 1.25 * splash * grow, 0, t.id, 0, 1), PUDDLE[state.index]);
      } else {
        const kind = `target${t.kid}${t.look}` as SolidKind, age = t.hit < 0 ? -1 : time - t.hit, y = Math.max(1.9, t.h + 0.6) + Math.sin(time * 2 + t.id) * 0.25;
        if (age > HIT) {
          if (!this.burst.has(t.id)) {
            this.burst.add(t.id);
            parts.shoot({ x: t.x, y, z, count: 22, spread: 12, vy: 3, size: 0.42, colors: [SEAT[t.kid + 1], WHITE, SEAT[t.kid + 1]], life: 1 });
            parts.shoot({ x: t.x, y, z, count: 9, spread: 11, vy: 3, kind: 'stars', size: 1.1, colors: [GOLD, SEAT[t.kid + 1]], life: 1, gravity: 5 });
          }
          if (age < HIT + 0.3) glow.add('ring', place(m, t.x, y, z, 1.5 + (age - HIT) * 14, PI / 2), SEAT[t.kid + 1], 1 - (age - HIT) / 0.3);
          continue;
        }
        const size = 1.25 * grow * (age >= 0 ? 1 + (age / HIT) * 0.45 : 1), yaw = Math.sin(time * 1.4 + t.id) * 0.5;
        solid.add(kind, place(m, t.x, y, z, size, 0, yaw, age >= 0 ? Math.sin(age * 60) * 0.15 : 0));
        // the owner's ring on the road, brighter when a trick would reach it now
        const near = ahead > -3 && ahead < 26;
        solid.add('ring', place(m, clamp(t.x, -9.2, 9.2), 0.1, z, 1.7 * grow, 0, 0, 0, 1.5), SEAT[t.kid + 1]);
        glow.add('disc', place(m, clamp(t.x, -9.2, 9.2), 0.07, z, 1.7 * grow, 0, 0, 0, 1), SEAT[t.kid + 1], near ? 0.55 + 0.25 * Math.sin(time * 9) : 0.3);
        if (near && age < 0) glow.add('arrow', place(m, t.x, y + 2.9 + Math.sin(time * 8) * 0.25, z, 1.1, 0, time * 3), SEAT[t.kid + 1], 1);
      }
    }
  }
  private arch(z: number, wide = false): void {
    if (z > 30 || z < -135) return;
    const { c } = this;
    if (wide) {
      const k = smooth((135 + z) / 14) * smooth((-8 - z) / 10); // sinks away before the beasts' tails
      if (k > 0.01) c.solid.add('arch', place(c.m, 0, 0, z, 1.45 * k, 0, 0, 0, 1.5 * k));
      return;
    }
    const k = smooth((135 + z) / 14) * (1 - smooth((z + 4) / 12)); // it sinks before it fills the camera
    if (k < 0.01) return;
    c.solid.add('arch', place(c.m, 0, 0, z, 1.05, 0, 0, 0, 1.5 * k));
    for (let i = -5; i <= 5; i++) c.solid.add('flag', place(c.m, i * 1.75, (17.6 - (25 - i * i) * 0.05) * k, z + 0.4, 0.9, Math.sin(c.t * 4 + i) * 0.2), PARTY[(i + 5) % 6]);
  }

  // ---- the parade --------------------------------------------------------------------------------------------------
  private parade(state: GameState, dt: number, snap: boolean): void {
    const { c } = this, { ride } = state, beat = state.phaseTime * PARADE_BPM / 60;
    c.beasts.forEach((beast, i) => {
      const jump = ride.trick[i];
      beast.root.position.set(paradeX(i), Math.sin(PI * clamp((1 - jump) * 2.4)) * (jump > 0 ? 1.6 : 0), paradeZ(i));
      beast.root.rotation.set(0, 0, 0);
      beast.move({ t: beat / 2 + i * 0.5, speed: ride.speed, dance: 0.8, roar: this.roar[i], squash: 0 }, dt);
      beast.root.updateMatrixWorld(true);
      c.drawDecos(beast, state.time);
      this.rider(state, beast, i as Seat, Math.sin(beat * PI / 2) * 0.4, dt);
      // everyone's colour on the road
      if (i ? state.kids[i - 1].present : state.grownup) c.glow.add('disc', place(c.m, beast.root.position.x, 0.08, beast.root.position.z, beast.wide + 1.4 + Math.sin(beat * PI) * 0.2, 0, 0, 0, 1), SEAT[i], 0.45);
    });
    if (!this.crowd.length) this.crowd = CROWD.map((id) => { const x = kit.createActor(id, 'own'); c.game.add(x.object); return x; });
    this.crowd.forEach((x, i) => { // little animals hop in front
      const o = x.object, u = (i - (CROWD.length - 1) / 2) * 3.7;
      o.visible = true; o.scale.setScalar(1.35);
      o.position.set(u + Math.sin(beat * 0.4 + i) * 0.5, Math.abs(Math.sin(beat * PI / 2 + i * 0.6)) * 0.8, 12.5 + (i % 2) * 1.8);
      o.rotation.y = Math.sin(beat * PI / 2 + i) * 0.35;
      x.pose = 'dance'; x.beat = beat; x.speed = ride.speed; x.update(dt);
    });
    for (const s of [0, 54, 108, 162, 216, 270, 324]) this.arch(s - ride.s - 100, true); // they grow up behind and stay far
    this.nextRocket -= dt;
    if (this.nextRocket <= 0) {
      this.nextRocket = c.parts.between(0.45, 1.1);
      this.rocket(true, PARTY[Math.floor(c.parts.between(0, 6))]);
      c.parts.shoot({ x: c.parts.between(-16, 16), y: 17, z: c.parts.between(-6, 10), count: 18, spread: 6, kind: 'confetti', size: 0.8, colors: PARTY, life: 3, gravity: 3, drag: 1.2, road: 0.2 });
    }
    const top = Math.max(...c.beasts.map((x) => x.top)) + 4.6, w = Math.max(...c.beasts.map((x, i) => Math.abs(paradeX(i)) + x.wide));
    const sway = Math.sin(state.phaseTime * 0.35) * 0.22;
    c.stage.frame([{ x: -w, y: 0, z: 0 }, { x: w, y: 0, z: 0 }, { x: 0, y: top, z: 0 }, { x: 0, y: 0, z: 13 }], { yaw: sway, pitch: 0.2, minDistance: 20, maxDistance: 60, margin: 0.6, snap }, dt);
    c.stage.sky.focus(0, 4, 3, 24);
  }

  // ---- tricks --------------------------------------------------------------------------------------------------------
  private trickle(state: GameState, dt: number): void {
    const { c } = this, { ride } = state, parade = state.phase === 'parade';
    for (const s of this.streams) {
      s.t += dt;
      const beast = c.beasts[s.figure], want = Math.floor(clamp(s.t / s.long) * (s.big > 1 ? 70 : 24)), n = want - s.emitted;
      if (n <= 0 || !beast) continue;
      s.emitted = want;
      beast.mouth(a);
      const aim = s.seat ? ride.aim[s.seat - 1] : 0, t = s.target;
      if (t) { // straight at what it pops
        b.set(t.x, Math.max(1.9, t.h + 0.6), ride.s - t.s).sub(a);
        const k = 1 / HIT;
        c.parts.trick(s.kind, { x: a.x, y: a.y, z: a.z, vx: b.x * k, vy: b.y * k, vz: b.z * k, spread: 3, count: n, gravity: 0, drag: 0.4, life: HIT * 1.35, size: 1.25, road: 0 }, SEAT[s.seat], s.big);
      } else c.parts.trick(s.kind, { x: a.x, y: a.y, z: a.z, vx: aim * 12 + (s.seat === 1 ? -3 : s.seat === 2 ? 3 : 0) * (parade ? 0 : 1), vy: parade ? -1 : 5, vz: parade ? 17 : -30, spread: 4 * s.big, count: n, road: 0.25, size: parade ? 0.8 : 1.3 }, SEAT[s.seat], s.big);
    }
    this.streams = this.streams.filter((s) => s.t < s.long);
  }

  private camera(state: GameState, beast: Beast, dt: number, snap: boolean): void {
    const { ride, phaseTime } = state, front = 1 - smooth((phaseTime - 1.5) / 1.3), x = ride.x * mix(0.75, 1, front), near = mix(5, -6, front), top = beast.peak;
    const yaw = mix(beast.rearYaw, PI - 0.55, front), pitch = mix(0.4 + state.index * 0.05, 0.16, front);
    const w = beast.wide + 1, pts = [{ x: x - w, y: 0, z: near }, { x: x + w, y: 0, z: near }, { x, y: top + ride.h * 0.6 + (beast.model.gait === 'fly' || beast.model.gait === 'float' ? 2 : 0.8), z: 1.5 }];
    if (front < 0.5) pts.push({ x: -ROAD_HALF, y: 0, z: -9 }, { x: ROAD_HALF, y: 0, z: -9 }, { x: 0, y: 1, z: -26 });
    this.c.stage.frame(pts, { yaw, pitch, minDistance: 15, maxDistance: 60, margin: 1.2, snap }, dt);
    this.c.stage.sky.focus(x, 3, -10, 26);
  }
}
