/** The picture of Block House. Reads GameState, never writes it. */
import * as THREE from 'three';
import { kit, SEAT_COLORS, type JoinSeat } from '@shared/blocks/index.ts';
import { CREATURE_AT, type CreateView, type GameEvent, type GameState, type View } from '../contract.ts';
import { BuildingView } from './building.ts';
import { CraneView } from './crane.ts';
import { CreatureView } from './creature.ts';
import { approach, clamp, createDraw, hash, smooth, type Draw } from './draw.ts';
import { Lens } from './lens.ts';
import { buildMeadow } from './meadow.ts';
import { drawNight } from './night.ts';
import { pauseSign } from './pause.ts';
import { People } from './people.ts';
import { Rubble } from './rubble.ts';
import { smashSign } from './sign.ts';
import { drawYard, KID_COLORS } from './yard.ts';

interface Pulse { x: number; z: number; color: string; r: number; age: number }
/** 0 by day, 1 in the middle of the night. */
const darkness = (clock: number): number => clamp(clock > 0.5 ? (clock - 0.74) / 0.07 : (0.26 - clock) / 0.05);
const TRAIL = ['#ff5d73', '#ffd84a', '#3fa7ff', '#5dd884', '#ff9a3c', '#c98bff'] as const;
const GHOSTS = ['#b4dcff', '#ffd8ae'] as const; // pale seat colours: what is still missing


function veilTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 4; c.height = 128;
  const g = c.getContext('2d')!, r = g.createLinearGradient(0, 128, 0, 0);
  r.addColorStop(0, '#000'); r.addColorStop(0.12, '#fff'); r.addColorStop(1, '#fff');
  g.fillStyle = r;
  g.fillRect(0, 0, 4, 128);
  return new THREE.CanvasTexture(c);
}

class HouseView implements View {
  private readonly stage;
  private readonly join;
  private readonly game = new THREE.Group();
  private readonly ground = kit.createWorld();
  private readonly flowers = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshLambertMaterial(), 3200);
  private readonly swarm = kit.createSwarm(1500);
  /** Trees and rocks: drawn with the world, so a child behind one shows through in their colour. */
  private readonly rocks = kit.createSwarm(200);
  private readonly crumbs = kit.createCrumbs(900);
  private readonly draw: Draw;
  /** Pales the castle behind the creature, or the two are one heap of blocks. */
  private readonly veil = new THREE.Mesh(new THREE.PlaneGeometry(160, 30), new THREE.MeshBasicMaterial({ transparent: true, depthWrite: false, fog: false, alphaMap: veilTexture() }));
  private readonly house = new BuildingView(kit);
  private readonly beast = new CreatureView(kit);
  private readonly crane = new CraneView();
  private readonly rubble = new Rubble();
  private jolt = 0;            // 0..1 how much the picture shakes
  private readonly people: People;

  private state: GameState | null = null;
  private phase = '';
  private pulses: Pulse[] = [];
  private party = 0;           // seconds of confetti left
  private confettiIn = 0;
  private roof = 4;            // eased height of the house, for the camera
  private readonly lens = new Lens();
  private fresh = true;        // the next picture does not ease from the last one
  private queued = false;
  private readonly points = Array.from({ length: 12 }, () => new THREE.Vector3());

  constructor(canvas: HTMLCanvasElement) {
    this.stage = kit.createStage(canvas);
    this.join = kit.createJoinScene(this.stage, 'own');
    const { scene } = this.stage;
    if (!this.join.object.parent) scene.add(this.join.object);
    scene.add(this.game);
    this.flowers.frustumCulled = false;
    this.flowers.receiveShadow = true;
    this.veil.position.set(0, 15, -0.75);
    this.veil.renderOrder = -1;
    this.game.add(this.veil);
    this.rocks.object.renderOrder = 0;
    this.game.add(this.rocks.object, this.ground.object, this.flowers, this.swarm.object, this.crumbs.object, this.house.group, this.beast.building.group);
    this.draw = createDraw(this.game);
    this.people = new People(kit, this.game, kit.createXRay(this.stage));
    this.game.visible = false;
  }

  private readonly sign = pauseSign();
  private readonly count = smashSign();

  /** Many frames may be played before one is shown (skips): only the last is rendered. */
  private show(): void {
    if (this.queued) return;
    this.queued = true;
    queueMicrotask(() => { this.queued = false; this.stage.render(); });
  }
  resize(w: number, h: number): void { this.stage.resize(w, h); this.show(); }
  setQuality(pixelRatio: number, shadows: boolean): void { this.stage.setQuality(pixelRatio, shadows); }
  stats(): Record<string, number> { return this.stage.stats(); }

  renderJoin(seats: readonly JoinSeat[], go: number, dt: number): void {
    this.sign(false);
    this.count(null);
    this.game.visible = false;
    this.join.object.visible = true;
    this.state = null;
    this.join.show(seats, go, dt);
    this.stage.sky.update(dt);
    this.show();
  }

  private newRun(s: GameState): void {
    this.state = s;
    this.phase = '';
    this.pulses = [];
    this.party = this.confettiIn = 0;
    this.house.reset();
    this.beast.reset();
    this.crane.reset();
    this.rubble.reset();
    this.jolt = 0;
    this.crumbs.update(99);
    buildMeadow(this.ground, this.flowers, s.seed, s.house);
    this.fresh = true;
  }

  renderGame(s: GameState, events: GameEvent[], dt: number, paused: boolean): void {
    if (s !== this.state) this.newRun(s);
    this.sign(paused);
    this.count(s);
    this.join.object.visible = false;
    this.game.visible = true;
    const slow = s.phase === 'smash' && s.smash.slow > 0 ? 0.35 : 1; // the sim's slow motion
    const step = paused ? 0 : dt * slow, dark = darkness(s.clock);
    if (s.phase !== this.phase) {
      if (s.phase === 'choose' || s.phase === 'party') this.fresh = true; // a cut: another place to look at
      this.phase = s.phase;
    }
    this.stage.sky.setTime(s.clock);
    const { material } = this.veil;
    material.opacity = s.phase === 'choose' ? 0.62 : s.phase === 'build' ? 0.45 : 0;
    material.color.set('#cfeaff');
    this.veil.visible = material.opacity > 0;

    const { draw, swarm, crumbs, crane, house, beast } = this;
    draw.begin();
    swarm.begin();
    this.rocks.begin();
    for (const e of events) this.event(s, e);
    crane.draw(s, step, swarm, draw);
    house.update(s.house, false, step, swarm, crumbs);
    house.glow(draw, dark, s.guests, s.time);
    beast.update(s, step, swarm, crumbs, draw);
    if (!s.complete && (s.phase === 'day' || s.phase === 'build')) {
      const day = s.phase === 'day' ? s.round : 0;
      (s.phase === 'day' ? house : beast.building).ghost(draw, (c) => (c.day !== day ? null : c.part === 'kid0' ? GHOSTS[0] : c.part === 'kid1' ? GHOSTS[1] : null));
    }
    this.rubble.update(s, step, swarm);
    this.trail(s);
    drawYard(s, swarm, this.rocks, draw);
    drawNight(s, dark, draw);
    this.people.update(s, step, swarm, draw, crane, beast);
    this.celebrate(s, step);
    for (const p of this.pulses) {
      p.age += step;
      draw.ring.add(p.color, p.x, 0.07, p.z, p.r * (0.25 + 0.75 * smooth(p.age / 0.55)));
    }
    if (this.pulses.length) this.pulses = this.pulses.filter((p) => p.age < 0.55);
    crumbs.update(step);
    swarm.end();
    this.rocks.end();
    draw.end();
    this.ground.update(step);
    this.camera(s, dt);
    this.stage.sky.update(step);
    this.show();
  }

  private pulse(x: number, z: number, color: string, r: number): void { this.pulses.push({ x, z, color, r, age: 0 }); }

  private event(s: GameState, e: GameEvent): void {
    const { crumbs, crane } = this;
    crane.event(e);
    const depot = s.crane.depot;
    switch (e.type) {
      case 'hit':
        crumbs.burst({ x: e.x, y: 1.1, z: e.z + 0.5, block: e.block, count: e.together ? 16 : 7, speed: e.together ? 6 : 4 });
        if (e.together) { crumbs.burst({ x: e.x, y: 2, z: e.z + 0.6, color: '#fff2a0', count: 12, speed: 6 }); this.pulse(e.x, e.z, '#ffffff', 3); }
        break;
      case 'burst':
        crumbs.burst({ x: e.x, y: 1, z: e.z, block: e.block, count: e.kind === 'boulder' ? 60 : 24, speed: 7 });
        if (e.kind === 'tree') crumbs.burst({ x: e.x, y: 2.2, z: e.z, block: 'leaves', count: 22, speed: 5 });
        this.pulse(e.x, e.z, '#ffffff', e.kind === 'boulder' ? 4 : 2.2);
        break;
      case 'pickup': crumbs.burst({ x: e.x, y: e.y + 0.6, z: e.z, color: KID_COLORS[e.kid], count: 6, speed: 3 }); break;
      case 'place': {
        const view = e.creature ? this.beast.building : this.house, at = e.creature ? CREATURE_AT : { x: 0, z: 0 };
        view.place(e.creature ? s.creature : s.house, e.cells, e.x - at.x, e.y, e.z - at.z, e.by === 'grownup' ? crane.above() : undefined);
        break;
      }
      case 'hop': this.pulse(s.kids[e.kid].x, s.kids[e.kid].z, KID_COLORS[e.kid], 0.9); break;
      case 'honk': {
        const f = this.people.feet[e.seat];
        this.pulse(f.x, f.z, SEAT_COLORS[e.seat], 2.6);
        if (s.phase === 'party') crumbs.confetti(f.x, f.y + 2, f.z, 22);
        break;
      }
      case 'pieceReady': this.pulse(depot.x, depot.z, '#ffd84a', 3); break;
      case 'hook': this.pulse(depot.x, depot.z, '#ffd84a', 2.4); crumbs.burst({ x: depot.x, y: 1.4, z: depot.z, color: '#ffd84a', count: 12, speed: 4 }); break;
      case 'complete': this.party = 2.6; break;
      case 'smash': this.smash(s, e); break;
      case 'dash': {
        const c = s.creature, way = e.seat === 1 ? 5.5 : e.seat === 2 ? -5.5 : 0;
        if (e.move && e.seat) crumbs.burst({ x: c.x + Math.cos(c.heading) * way, y: 3.5, z: c.z - Math.sin(c.heading) * way, color: SEAT_COLORS[e.seat], count: 12, speed: 6 });
        break;
      }
      case 'land':
        this.pulse(e.x, e.z, SEAT_COLORS[0], 9);
        this.jolt = Math.max(this.jolt, 0.45);
        for (let i = 0; i < 8; i++) crumbs.burst({ x: e.x + Math.cos(i * 0.785) * 3.5, y: 0.3, z: e.z + Math.sin(i * 0.785) * 3, block: 'cloud', count: 4, speed: 4 });
        break;
      case 'climb': { const r = s.smash.riders[e.rider]; crumbs.burst({ x: r.x, y: r.y + 1, z: r.z, color: '#c9b2ea', count: 9, speed: 4 }); break; }
      case 'tumble': { const r = s.smash.riders[e.rider]; crumbs.burst({ x: r.x, y: r.y + 1, z: r.z, color: '#ff8fc0', count: 12, speed: 5 }); break; }
      case 'star': crumbs.confetti((e.n - 3) * 2.6, 8, 1, 36); break;
      case 'alive': this.party = Math.max(this.party, 1.8); break;
      case 'wolfFetch': crumbs.burst({ x: e.x, y: 0.7, z: e.z, color: '#ffb3c6', count: 6, speed: 3 }); break;
      case 'baa': crumbs.burst({ x: e.x, y: 1.2, z: e.z, block: 'cloud', count: 8, speed: 3 }); break;
      case 'visitor': crumbs.burst({ x: e.x, y: 1, z: e.z, color: '#c9b2ea', count: 12, speed: 3 }); break;
      case 'bounce':
        crumbs.burst({ x: e.x, y: 1.2, z: e.z, color: '#fff2a0', count: 14, speed: 6 });
        this.pulse(e.x, e.z, e.kid === -1 ? '#ffffff' : KID_COLORS[e.kid], 1.8);
        break;
      case 'cushion': this.pulse(e.x, e.z, KID_COLORS[e.kid], 1.6); break;
      case 'tickle': crumbs.burst({ x: e.x, y: 1.9, z: e.z, color: '#ff8fc0', count: 12, speed: 3.5 }); break;
      case 'enter': crumbs.burst({ x: 0, y: 1.5, z: -0.6, color: '#ffe08a', count: 14, speed: 4 }); break;
      case 'home': crumbs.burst({ x: e.x, y: 1, z: e.z, color: '#d9c7ff', count: 26, speed: 4 }); this.pulse(e.x, e.z, '#d9c7ff', 1.6); break;
      case 'light': {
        const l = s.lanterns.find((o) => o.id === e.lantern);
        if (l) { crumbs.burst({ x: l.x, y: 2, z: l.z, color: '#ffb35c', count: 14, speed: 4 }); this.pulse(l.x, l.z, '#ffd84a', 5); }
        break;
      }
      case 'flash': this.pulse(e.x, e.z, '#fff6c8', 5.5); break;
      case 'flick': case 'lock': {
        const big = e.type === 'lock', x = e.seat === 1 ? 3.6 : e.seat === 2 ? -3.6 : 0;
        crumbs.burst({ x: CREATURE_AT.x + x, y: e.seat ? 5 : 1, z: CREATURE_AT.z + 2, color: SEAT_COLORS[e.seat], count: big ? 34 : 10, speed: big ? 7 : 4 });
        break;
      }
    }
  }

  private celebrate(s: GameState, dt: number): void {
    this.party = Math.max(0, this.party - dt);
    this.confettiIn -= dt;
    if (dt === 0 || this.confettiIn > 0) return;
    const build = s.phase === 'build';
    if (this.party > 0) {
      this.confettiIn = 0.16;
      this.crumbs.confetti(((Math.floor(s.time * 10) * 7) % 15) - 7, build ? 7 : Math.min(9, this.roof), build ? CREATURE_AT.z : -1, 14);
    } else if (s.phase === 'party') {
      this.confettiIn = 0.55;
      this.crumbs.confetti(Math.sin(s.phaseTime * 3) * 8, 9, -1, 14);
    }
  }

  /** One hit: the cells fly in rubble.ts, this is the dust, the sparks and the jolt. */
  private smash(s: GameState, e: Extract<GameEvent, { type: 'smash' }>): void {
    const { crumbs } = this, all = [...e.cells, ...e.falls], every = Math.max(1, Math.floor(all.length / 7));
    this.rubble.hit(s, e);
    all.forEach((i, n) => {
      const c = s.house.plan[i];
      if (n % every === 0) crumbs.burst({ x: c.x + 0.5, y: c.y + 0.5, z: c.z + 0.5, block: c.block, count: 5 + Math.round(8 * e.power), speed: 4 + 6 * e.power });
    });
    crumbs.burst({ x: e.x, y: e.y, z: e.z, color: e.by === 'body' || e.by === 'crumble' ? '#fff2a0' : SEAT_COLORS[e.by], count: Math.round(6 + 16 * e.power), speed: 5 + 6 * e.power });
    this.jolt = Math.max(this.jolt, e.big ? 1 : 0.2 + 0.55 * e.power);
    if (e.big) { this.pulse(e.x, e.z, '#ffffff', 9); crumbs.confetti(e.x, e.y + 2, e.z, 40); }
  }

  private standing(s: GameState): { x0: number; x1: number; z0: number; z1: number; y: number } | null {
    const b = { x0: 99, x1: -99, z0: 99, z1: -99, y: 0 }, { plan, built } = s.house;
    plan.forEach((c, i) => {
      if (!built[i]) return;
      b.x0 = Math.min(b.x0, c.x); b.x1 = Math.max(b.x1, c.x + 1); b.z0 = Math.min(b.z0, c.z); b.z1 = Math.max(b.z1, c.z + 1); b.y = Math.max(b.y, c.y + 1);
    });
    return b.y ? b : null;
  }

  /** The faster, the longer the tail of light behind the creature. */
  private trail(s: GameState): void {
    const c = s.creature, fast = s.phase === 'smash' ? s.smash.power : 0;
    if (fast < 0.15) return;
    const cs = Math.cos(c.heading), sn = Math.sin(c.heading);
    for (let i = 0; i < 18; i++) {
      const t = (s.phaseTime * 2.6 + hash(i, 4)) % 1, back = -5.5 - t * 7 * fast, side = (hash(i, 8) - 0.5) * 4, size = (1 - t) * 0.55 * fast;
      this.draw.bright.add(TRAIL[i % TRAIL.length], c.x + back * cs + side * sn, 0.5 + hash(i, 9) * 3, c.z - back * sn + side * cs, size * 2.2, size, size, 0, c.heading, 0);
    }
  }

  private camera(s: GameState, dt: number): void {
    const want = Math.max(5, this.house.top + 1);
    this.roof = this.fresh ? want : approach(this.roof, want, 1.5, dt);
    const p = this.points, { sky } = this.stage, c = s.creature;
    let n = 0, yaw = 0, pitch = Lens.pitch, margin = 0.6, min = 16;
    const add = (x: number, y: number, z: number): void => { p[n++].set(x, y, z); };
    if (s.phase === 'choose') {
      add(-8, 0, 6); add(8, 0, 6); add(-5, 10, 3); add(5, 10, 3); add(0, 0, 8);
      pitch = 0.46; min = 14;
    } else if (s.phase === 'build') {
      add(-8.6, 0, 8.8); add(8.6, 0, 8.8); add(-7, 8, 3); add(7, 8, 3);
      pitch = 0.56;
    } else if (s.phase === 'smash') {
      // The creature, and all that still stands: closer and closer as the castle goes.
      pitch = 0.74; margin = 1; min = 21;
      add(c.x - 5.5, 0, c.z + 3); add(c.x + 5.5, 0, c.z + 3); add(c.x - 4, 7, c.z); add(c.x + 4, 7, c.z);
      const b = this.standing(s);
      if (b) { add(b.x0, 0, b.z1); add(b.x1, 0, b.z1); add(b.x0, b.y * 0.8, b.z0); add(b.x1, b.y * 0.8, b.z0); }
    } else if (s.phase === 'party') {
      pitch = 0.5; margin = 0.8; min = 14;
      add(-7, 0, 6.6); add(7, 0, 6.6); add(-6, 7.5, -5); add(6, 7.5, -5);
    } else {
      margin = Lens.margin; min = Lens.nearest;
      for (const q of this.lens.yard(s, this.crane.target, this.roof, dt, this.fresh)) add(q.x, q.y, q.z);
    }
    if (s.phase === 'build' && this.crane.target.on > 0.05) { const t = this.crane.target; add(t.x, t.y, t.z); }
    this.stage.frame(p.slice(0, n), { yaw, pitch, margin, minDistance: min, maxDistance: 60, snap: this.fresh }, dt);
    if (this.jolt > 0.01) { // after the framing, which sets the camera anew each time
      const { camera } = this.stage, a = this.jolt ** 2 * 0.55;
      camera.position.x += Math.sin(s.phaseTime * 47) * a; camera.position.y += Math.sin(s.phaseTime * 39 + 1) * a;
    }
    this.jolt = Math.max(0, this.jolt - dt * 2.4);
    if (s.phase === 'smash') sky.focus(c.x * 0.5, 2, -4 + c.z * 0.3, 22);
    else if (s.phase === 'choose') sky.focus(0, 2, 2, 16);
    else sky.focus(0, 2, 0, 19);
    this.fresh = false;
  }
}

export const createView: CreateView = (canvas) => new HouseView(canvas);
