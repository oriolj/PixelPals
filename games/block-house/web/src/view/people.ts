/** Everybody who walks: the three players, the wolf, the sheep, the visitors. */
import type { Object3D } from 'three';
import { SEAT_COLORS, type Actor, type BlockSwarm, type Kit, type Pose, type XRay } from '@shared/blocks/contract.ts';
import { PARTY_BPM, type GameState, type Visitor, type Walker } from '../contract.ts';
import type { CraneView } from './crane.ts';
import type { CreatureView } from './creature.ts';
import { smooth, type Draw } from './draw.ts';
import { dress } from './pyjamas.ts';

const VISITORS = 8;
/** A little larger than life, so a child finds their own from the sofa. */
const SIZE = { grownup: 1.2, heroA: 1.36, heroB: 1.36, zombie: 1.12 } as Partial<Record<Actor['id'], number>>;

function poseOf(w: Walker, carries: boolean): Pose {
  switch (w.action) {
    case 'mine': return 'mine';
    case 'bump': return 'push';
    case 'laugh': return 'laugh';
    case 'cheer': return 'cheer';
    case 'hop': return 'fall';
    default: return carries ? 'carry' : w.speed > 3.2 ? 'run' : w.speed > 0.3 ? 'walk' : 'idle';
  }
}

export class People {
  private readonly players: Actor[];
  private readonly wolf: Actor;
  private readonly sheep: Actor[];
  private readonly visitors: Actor[];
  private readonly looks: number[] = Array(VISITORS).fill(-1);
  private readonly all: Actor[];
  /** Feet of the three players, for effects and markers. */
  readonly feet = [0, 1, 2].map(() => ({ x: 0, y: 0, z: 0 }));

  constructor(kit: Kit, scene: Object3D, xray: XRay) {
    const make = (id: Actor['id']): Actor => { const a = kit.createActor(id, 'own'); a.object.scale.setScalar(SIZE[id] ?? 1); scene.add(a.object); return a; };
    this.players = [make('grownup'), make('heroA'), make('heroB')];
    this.players.forEach((a, seat) => { a.setSeatColor(SEAT_COLORS[seat]); xray.add(a, SEAT_COLORS[seat]); });
    this.wolf = make('wolf');
    this.sheep = [make('sheep'), make('sheep')];
    this.visitors = Array.from({ length: VISITORS }, () => make('zombie'));
    this.all = [...this.players, this.wolf, ...this.sheep, ...this.visitors];
  }

  private set(a: Actor, x: number, y: number, z: number, facing: number, pose: Pose, speed = 0): void {
    a.object.visible = true;
    a.object.position.set(x, y, z);
    a.object.rotation.set(0, facing, 0);
    a.pose = pose;
    a.speed = speed;
  }

  update(s: GameState, dt: number, swarm: BlockSwarm, draw: Draw, crane: CraneView, beast: CreatureView): void {
    const party = s.phase === 'party', ride = s.phase === 'smash';
    const beat = ((party ? s.phaseTime : s.time) * PARTY_BPM) / 60;
    for (const a of this.all) { a.object.visible = false; a.beat = beat; }
    if (ride) this.ride(s, beast);
    else if (party) this.party(s, beast);
    else this.yard(s, swarm, crane);
    for (const a of this.all) if (a.object.visible) a.update(dt);
    // A little gem in the seat's colour floats over each child.
    for (const seat of [1, 2] as const) {
      const a = this.players[seat], f = this.feet[seat], k = s.kids[seat - 1];
      if (!a.object.visible) continue;
      const y = f.y + a.height * a.object.scale.y + 0.7 + (ride || party ? 0 : k.carry.length * 0.5) + Math.sin(s.time * 3 + seat) * 0.07;
      draw.bright.add('#ffffff', f.x, y, f.z, 0.52, 0.52, 0.08, 0, 0, Math.PI / 4);
      draw.bright.add(SEAT_COLORS[seat], f.x, y, f.z, 0.38, 0.38, 0.3, 0, 0, Math.PI / 4);
    }
  }

  private yard(s: GameState, swarm: BlockSwarm, crane: CraneView): void {
    const day = s.phase === 'day' || s.phase === 'build', choose = s.phase === 'choose';
    const g = s.grownup, big = this.players[0];
    if (g.mode === 'cart') {
      const c = crane.seat;
      this.set(big, c.x, c.y - 0.16, c.z, c.facing, s.complete ? 'cheer' : 'ride');
      big.setTool('none');
      Object.assign(this.feet[0], { x: c.x, y: 0, z: c.z });
    } else {
      const waves = s.phase === 'morning' && g.speed < 0.3;
      this.set(big, g.x, g.y, g.z, g.facing, choose && s.creature.locked[0] ? 'cheer' : waves ? 'wave' : poseOf(g, false), g.speed);
      big.setTool(s.phase === 'night' ? 'lamp' : 'none');
      Object.assign(this.feet[0], { x: g.x, y: g.y, z: g.z });
    }
    s.kids.forEach((k, i) => {
      if (!k.present) return;
      const a = this.players[i + 1];
      const x = choose ? k.x * 1.45 : k.x; // room for the arrows at the wheels
      this.set(a, x, k.y, k.z, k.facing, choose && s.creature.locked[i + 1] ? 'cheer' : poseOf(k, k.carry.length > 0), k.speed);
      a.setTool(day && !k.carry.length ? 'pick' : 'none');
      Object.assign(this.feet[i + 1], { x, y: k.y, z: k.z });
      k.carry.forEach((b, n) => {
        const lag = Math.sin(s.time * 9 + n) * 0.015 * Math.min(3, k.speed) * (n + 1);
        swarm.add(b, k.x + lag, k.y + a.height * a.object.scale.y + 0.28 + n * 0.5, k.z, 0.5, 0, k.facing + n * 0.3, lag);
      });
    });
    if (choose) { // the friends sit at the side and watch
      if (s.wolf.here) this.set(this.wolf, 9, 0, 4.6, -2, 'sit');
      this.set(this.sheep[0], -9.2, 0, 4.4, 2, 'idle');
      this.set(this.sheep[1], -10.6, 0, 5.6, 2, 'idle');
      return;
    }
    const w = s.wolf;
    if (w.here) this.set(this.wolf, w.x, w.y, w.z, w.facing, w.happy > 0.2 && !w.carry ? 'cheer' : w.speed > 3 ? 'run' : w.speed > 0.3 ? 'walk' : 'sit', w.speed);
    if (w.here && w.carry) swarm.add(w.carry, w.x + Math.sin(w.facing) * 0.95, w.y + 0.62, w.z + Math.cos(w.facing) * 0.95, 0.45, 0, w.facing);
    s.sheep.forEach((e, i) => { if (this.sheep[i]) this.set(this.sheep[i], e.x, e.y, e.z, e.facing, s.complete ? 'dance' : e.speed > 0.2 ? 'walk' : 'idle', e.speed); });
    let door = 0;
    s.visitors.slice(0, VISITORS).forEach((v, i) => this.visitor(s, v, i, v.mode === 'guest' ? door++ : 0));
  }

  private visitor(s: GameState, v: Visitor, i: number, door: number): void {
    const a = this.visitors[i];
    this.wear(i, v.look);
    if (v.mode === 'home') return;
    if (v.mode === 'guest') {
      if (s.phase !== 'morning') return;
      // Out for breakfast: they stand on both sides of the door and wave.
      const out = smooth(s.phaseTime / 0.9 - door * 0.12), side = door % 2 ? 1 : -1, n = door >> 1;
      if (out <= 0) return;
      const pose: Pose = out < 1 ? 'walk' : Math.floor(s.phaseTime + door * 0.7) % 3 === 0 ? 'cheer' : 'wave';
      this.set(a, side * (2.3 + n * 1.5) * out, 0, -0.6 + (1.2 + (n % 2) * 0.7) * out, 0, pose, out < 1 ? 1.5 : 0);
      return;
    }
    const pose: Pose = v.mode === 'dance' ? 'dance' : v.mode === 'fly' ? 'fall' : v.mode === 'tickle' ? 'laugh' : 'walk';
    this.set(a, v.x, v.y, v.z, v.facing, pose, v.speed);
    const o = a.object;
    if (v.mode === 'walk' || v.mode === 'enter') o.rotateZ(Math.sin(v.modeTime * 6 + v.id) * 0.13);
    this.somersault(a, v);
  }
  /** Round the tummy, not round the feet. */
  private somersault(a: Actor, v: { x: number; y: number; z: number; facing: number; spin: number }): void {
    if (!v.spin) return;
    const mid = 0.85, back = mid * Math.sin(v.spin);
    a.object.rotateX(v.spin);
    a.object.position.set(v.x - Math.sin(v.facing) * back, v.y + mid - mid * Math.cos(v.spin), v.z - Math.cos(v.facing) * back);
  }
  private wear(i: number, look: number): void {
    if (this.looks[i] === look) return;
    this.looks[i] = look;
    dress(this.visitors[i], look);
  }

  /** Everybody on the creature; a visitor who bounced off runs after it. */
  private ride(s: GameState, beast: CreatureView): void {
    const { seats, heading, bounce, speed } = s.creature, p = { x: 0, y: 0, z: 0 }, won = s.smash.left <= 0;
    [...this.players, this.wolf].forEach((a, i) => {
      if (i === 3 ? !s.wolf.here : i > 0 && !s.kids[i - 1].present) return;
      beast.toWorld(seats[i], p);
      const fun = won || bounce > 0.25 || Math.floor(s.phaseTime / 2 + i * 0.4) % 5 === 0;
      this.set(a, p.x, p.y, p.z, heading + Math.PI / 2, i === 3 && !fun ? 'sit' : fun ? 'cheer' : 'ride');
      a.setTool('none');
      if (i < 3) Object.assign(this.feet[i], p);
    });
    s.smash.riders.forEach((r, i) => {
      const a = this.visitors[i];
      this.wear(i, r.look);
      if (r.mode === 'on') {
        beast.toWorld(r.seat, p);
        const side = i > 3 ? (i === 4 ? 0 : Math.PI) : Math.PI / 2; // the ones at the sides look out
        // At speed they stream out behind; the arms go up.
        this.set(a, p.x, p.y, p.z, heading + side, won ? 'dance' : speed > 7 || bounce > 0.2 ? 'cheer' : Math.floor(s.phaseTime + i * 0.6) % 3 ? 'wave' : 'laugh');
        a.object.rotateZ(Math.sin(s.time * 9 + i) * 0.08);
        return;
      }
      const pose: Pose = r.mode === 'wait' ? 'wave' : r.mode === 'run' ? (r.t < 0.5 ? 'laugh' : 'run') : 'fall';
      this.set(a, r.x, r.y, r.z, r.facing, pose, r.mode === 'run' ? 6 : 0);
      this.somersault(a, r);
    });
  }

  private party(s: GameState, beast: CreatureView): void {
    const p = { x: 0, y: 0, z: 0 };
    [s.grownup, ...s.kids].forEach((w, i) => {
      if (!w.present) return;
      this.set(this.players[i], w.x, w.y, w.z, w.facing, w.y > 0 ? 'cheer' : w.speed > 0.3 ? 'walk' : 'dance', w.speed);
      this.players[i].setTool('none');
      Object.assign(this.feet[i], { x: w.x, y: w.y, z: w.z });
    });
    const hop = (i: number): number => Math.abs(Math.sin((s.phaseTime * PARTY_BPM * Math.PI) / 60 + i)) * 0.25;
    s.smash.riders.forEach((r, i) => {
      this.wear(i, r.look);
      if (r.mode === 'on') beast.toWorld({ x: i ? 1.8 : -1.8, y: 4, z: 0 }, p); // two dance on its back
      else Object.assign(p, { x: r.x, y: hop(i), z: r.z });
      this.set(this.visitors[i], p.x, p.y, p.z, Math.sin(s.phaseTime * 2 + i) * 0.5, 'dance');
    });
    if (s.wolf.here) this.set(this.wolf, 0, hop(0), 6, 0, 'dance');
    this.sheep.forEach((a, i) => this.set(a, i ? 6 : -6, hop(i), 5, i ? -0.5 : 0.5, 'dance'));
  }
}
