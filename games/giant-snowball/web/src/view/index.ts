/** The Three.js view of Giant Snowball. Reads GameState and events, owns every pixel. */
import * as THREE from 'three';
import { PARTY_BPM, ARRIVE, KIDS, ROUND_LENGTH, ROUNDS, SEAT_COLORS, type CreateView, type GameEvent, type GameState, type ItemKind, type JoinSeat, type KidIndex, type Seat, type View } from '../contract.ts';
import { pickOf } from '@shared/runtime/picks.ts';
import { Batch } from './batch.ts';
import { CLEAR_S, JOIN_S, pitchAt, place, worldY, yawAt } from './bend.ts';
import { CameraRig } from './camera.ts';
import { Character, sledGeometry } from './characters.ts';
import { tor, tube, Builder } from './geo.ts';
import { silhouette, U } from './materials.ts';
import * as M from './models.ts';
import { Overlay } from './overlay.ts';
import { Particles } from './particles.ts';
import { FX, KID_FX, Props } from './props.ts';
import { randomBit, Snowman, type Bit } from './snowman.ts';
import { Stage } from './stage.ts';

const PI = Math.PI;
const BEAT = PARTY_BPM / 60; // beats per second of the party
const WIPE = 0.45;
const HOP = 0.85; // the ball's jump onto the stack
const col = (c: string) => new THREE.Color(c);
const SNOW = col('#ffffff'), GOLD = col('#ffffff'), ICE = col('#ffffff');
const TINTS = ['#ff4d6a', '#ffd23f', '#4fc3ff', '#6fe07f', '#ff9a3c', '#d78bff'].map(col);
const KID_TINT = [col('#4aa0ff'), col('#ff9f2e')];

const p = new THREE.Vector3();
const p2 = new THREE.Vector3();
const eye = new THREE.Vector3();
const look = new THREE.Vector3();
const axis = new THREE.Vector3();
const q = new THREE.Quaternion();
const m = new THREE.Matrix4();
const rnd = (a: number, b: number) => a + Math.random() * (b - a);
const clamp01 = (x: number) => Math.max(0, Math.min(1, x));
const smooth = (x: number) => { const t = clamp01(x); return t * t * (3 - 2 * t); };

const JOIN_X = [-4.3, 0, 4.3]; // seat order, left to right

interface Fly { on: boolean; kind: ItemKind; kid: KidIndex; from: THREE.Vector3; t: number }

export const createView: CreateView = (canvas) => new GameView(canvas);

class GameView implements View {
  private renderer: THREE.WebGLRenderer;
  private stage = new Stage();
  private props: Props;
  private rig = new CameraRig();
  private overlay = new Overlay();
  private parts: Particles;
  private snowman: Snowman;
  private chars: Character[];       // who sits where now
  private cast = new Map<number, Character>(); // everyone met so far, by seat and pick
  private sleds: THREE.Mesh[];
  private ballGeo = M.snowballGeometry();
  private ball: THREE.Mesh;
  private ballRot = new THREE.Quaternion();
  private ballS = 0;
  private ballX = 0;
  private bits: Bit[] = [];
  private ghosts: THREE.Mesh[];
  private hidden: THREE.Mesh[] = []; // see-through silhouettes of kids and sleds
  private shades: THREE.Material[][] = []; // per kid: outline, fill
  private apart = 0;                 // how far the two cursors are pushed from each other
  private blueSide = -1;
  private flies: Fly[] = Array.from({ length: 10 }, () => ({ on: false, kind: 'star', kid: 0, from: new THREE.Vector3(), t: 0 }));
  private focus = new THREE.Vector3();
  private focusX = 0;
  private focusR = 1;
  private focusS = 0;
  private focusV = 0;
  private w = 1280;
  private h = 720;
  private ratio = 1;
  private screen: 'none' | 'join' | 'game' = 'none';
  private state: GameState | null = null;
  private round = -1;
  private phase = '';
  private openT = 9;
  private t = 0;
  private nextRocket = 0;
  private shadows = true;
  private smear = 0;
  private camS = 0;
  // join
  private join = new THREE.Group();
  private icons: { card: THREE.Mesh; pad: THREE.Mesh; key: THREE.Mesh; dot1: THREE.Mesh; dot2: THREE.Mesh; group: THREE.Group }[] = [];
  private seats: Batch;
  private go: THREE.Group;
  private goRing: THREE.Mesh;
  private goIcon: THREE.Mesh;
  private was = [false, false, false];
  private pressed = [false, false, false];
  private joinT = [0, 0, 0];
  private pickT = [9, 9, 9]; // seconds since the friend changed
  private choose: { left: THREE.Mesh; right: THREE.Mesh; swap: THREE.Mesh }[] = [];
  private own: THREE.BufferGeometry[] = [];

  constructor(canvas: HTMLCanvasElement) {
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance', stencil: false });
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFShadowMap;
    this.renderer.toneMapping = THREE.NeutralToneMapping;
    this.renderer.toneMappingExposure = 1;
    this.renderer.info.autoReset = false;
    this.renderer.autoClear = false;
    const { scene, mats } = this.stage;
    this.props = new Props(scene, mats);
    this.parts = new Particles(this.props.parts, { puff: 260, star: 160, shard: 90, spark: 420 });
    this.snowman = new Snowman(scene, this.ballGeo, mats);
    const keep = (g: THREE.BufferGeometry) => { this.own.push(g); return g; };
    this.sleds = KIDS.map((k) => {
      const s = new THREE.Mesh(keep(sledGeometry(k)), mats.solid);
      s.castShadow = s.receiveShadow = true;
      s.rotation.order = 'YXZ';
      scene.add(s);
      return s;
    });
    for (const k of KIDS) {
      this.sleds[k].renderOrder = 2;
      this.shades.push([silhouette('#ffffff', 0.075), silhouette(SEAT_COLORS[k + 1], 0)]);
      this.shades[k].forEach((mat, order) => this.shade(this.sleds[k], new THREE.Mesh(this.sleds[k].geometry, mat), order));
    }
    this.chars = ([0, 1, 2] as Seat[]).map((s) => this.friend(s, pickOf(s)));
    for (const c of this.chars) c.mesh.visible = true;
    this.ball = new THREE.Mesh(keep(this.ballGeo), mats.soft);
    this.ball.castShadow = this.ball.receiveShadow = true;
    this.ball.frustumCulled = false;
    scene.add(this.ball);
    this.ghosts = KIDS.map(() => {
      const g = new THREE.Mesh(this.props.itemGeo.star, mats.ghost);
      g.visible = false; g.renderOrder = 6; // over the halos, so its colours stay true
      scene.add(g);
      return g;
    });

    // ---- join screen
    const pad = keep(M.padIcon()), key = keep(M.keyIcon()), dot = keep(M.buttonIcon());
    for (let i = 0; i < 3; i++) {
      const group = new THREE.Group();
      const mk = (g: THREE.BufferGeometry, x: number, y: number, z: number, s: number, mat: THREE.Material = mats.solid) => {
        const mesh = new THREE.Mesh(g, mat);
        mesh.position.set(x, y, z); mesh.scale.setScalar(s);
        group.add(mesh);
        return mesh;
      };
      this.icons.push({ group, card: mk(keep(M.cardIcon(['#e8505b', '#2f86ff', '#ff8a12'][i])), 0.14, 0, -0.14, 1, mats.glow), pad: mk(pad, -0.42, 0.02, 0, 0.5), key: mk(key, 0.82, 0, 0, 0.78), dot1: mk(dot, -0.12, -0.045, 0.14, 0.09), dot2: mk(dot, 0.82, 0.03, 0.18, 0.15) });
      this.join.add(group);
    }
    this.seats = new Batch(this.join, keep(M.heapGeometry()), mats.soft, 3, { cast: true, receive: true });
    const rims = ['#e8505b', '#2f86ff', '#ff8a12'];
    for (let i = 0; i < 3; i++) {
      const arrow = keep(M.arrowIcon(rims[i]));
      const mk = (g: THREE.BufferGeometry) => { const o = new THREE.Mesh(g, mats.glow); this.join.add(o); return o; };
      this.choose.push({ left: mk(arrow), right: mk(arrow), swap: mk(keep(M.swapIcon(rims[i]))) });
      this.choose[i].left.rotation.z = PI;
    }
    this.go = new THREE.Group();
    const arc: [number, number, number][] = [];
    for (let i = 0; i <= 40; i++) { const a = PI / 2 - (i / 40) * PI * 1.998; arc.push([Math.cos(a), Math.sin(a), 0.05]); }
    this.goRing = new THREE.Mesh(keep(new Builder().add(tube(arc, 0.13, 72, 8), { c: '#ffd23f' }).build()), mats.glow);
    const track = new THREE.Mesh(keep(new Builder().add(tor(1, 0.09, PI * 2, 40, 8), { c: '#ffffff' }).build()), mats.solid);
    this.goIcon = new THREE.Mesh(keep(M.playIcon()), mats.solid);
    this.go.add(this.goRing, track, this.goIcon);
    this.join.add(this.go);
    this.join.visible = false;
    scene.add(this.join);
  }

  // ---------------------------------------------------------------- friends

  private shade(of: THREE.Object3D, mesh: THREE.Mesh, order: number) {
    mesh.renderOrder = 1 + order * 0.1;
    mesh.visible = false; // the game screens show them, the join screen does not
    mesh.frustumCulled = false;
    of.add(mesh);
    this.hidden.push(mesh);
  }

  /** The friend `pick` dressed for `seat`: built the first time somebody chooses it, then kept. */
  private friend(seat: Seat, pick: number): Character {
    const key = pick * 3 + seat;
    let c = this.cast.get(key);
    if (!c) {
      c = new Character(this.stage.scene, seat, pick, this.stage.mats.solid);
      c.mesh.visible = false;
      this.cast.set(key, c);
      if (seat > 0) {
        const body = c.mesh;
        body.renderOrder = 2;
        this.shades[seat - 1].forEach((mat, order) => {
          const twin = new THREE.SkinnedMesh(body.geometry, mat);
          twin.bind(body.skeleton, body.bindMatrix);
          this.shade(body, twin, order);
        });
      }
    }
    return c;
  }

  /** Puts whoever each player chose in their seat. */
  private recast() {
    for (let i = 0; i < 3; i++) {
      const old = this.chars[i], pick = pickOf(i);
      if (old.pick === pick) continue;
      const c = this.chars[i] = this.friend(i as Seat, pick);
      c.follow(old);
      c.mesh.visible = old.mesh.visible;
      old.mesh.visible = false;
      this.pickT[i] = 0;
      if (this.screen !== 'join' || !this.was[i]) continue;
      c.jump(5); c.joy = Math.max(c.joy, 0.5);
      place(p, JOIN_S - 0.4, JOIN_X[i], 1.2);
      this.parts.burst('puff', p, 14, 3.4, 3, 0.55, 0.3, 8, SNOW, 0.6);
      this.parts.burst('star', p, 8, 4, 6, 0.9, 0.18, 10, GOLD, 0.4);
    }
  }

  // ------------------------------------------------------------------ frame

  private begin(dt: number) {
    this.t += dt;
    U.uTime.value += dt;
    this.renderer.info.reset();
    this.props.begin(dt);
    this.recast();
  }

  private finish(dt: number, focus: THREE.Vector3, box: number, paused: boolean) {
    const cam = this.rig.camera;
    this.parts.update(dt);
    this.props.scenery(this.camS, this.stage.mood.now.lantern, this.stage.mood.now.stars);
    this.props.end();
    this.stage.update(cam, this.camS, focus, box, dt, this.h * this.ratio);
    this.renderer.clear();
    this.renderer.render(this.stage.scene, cam);
    this.overlay.pause += ((paused ? 1 : 0) - this.overlay.pause) * 0.3;
    if (!paused && this.overlay.pause < 0.02) this.overlay.pause = 0;
    this.overlay.render(this.renderer, 1 / 60);
  }

  // ------------------------------------------------------------------- join

  renderJoin(seats: [JoinSeat, JoinSeat, JoinSeat], go: number, dt: number) {
    this.begin(dt);
    if (this.screen !== 'join') {
      this.screen = 'join';
      this.state = null;
      this.rig.cut();
      this.parts.clear();
      this.stage.trails.clear();
      this.was = [false, false, false];
      this.stage.setMood(0, 1);
      this.join.visible = true;
      this.snowman.root.visible = false;
      this.openT = 0;
      for (const g of this.ghosts) g.visible = false;
      for (const s of this.sleds) s.visible = true;
      for (const s of this.hidden) s.visible = false;
      for (const c of this.chars) { c.mesh.visible = true; c.joy = 0; c.wobble = 0; c.speed = 0; c.lean = 0; }
    }
    this.openT += dt;
    this.overlay.close = 1 - smooth(this.openT / 0.6);
    this.camS = JOIN_S - 11;
    this.seats.begin();
    for (let i = 0; i < 3; i++) {
      const c = this.chars[i], s = seats[i], x = JOIN_X[i];
      if (s.joined && !this.was[i]) {
        c.joy = 0.9; this.joinT[i] = 0; c.jump(6);
        place(p, JOIN_S, x, 1);
        this.parts.burst('puff', p, 16, 3.4, 4, 0.8, 0.3, 8, SNOW, 0.6);
        this.parts.burst('star', p, 12, 4, 8, 1.2, 0.2, 10, GOLD, 0.4);
      }
      if (s.joined && s.pressed && !this.pressed[i]) { c.jump(5); c.joy = Math.max(c.joy, 0.35); }
      this.was[i] = s.joined; this.pressed[i] = s.pressed;
      this.joinT[i] += dt;
      c.mode = !s.joined ? 'sleep' : this.joinT[i] % 5 < 2.6 ? 'wave' : 'stand';
      place(p, JOIN_S, x, s.joined ? 0 : 0.42);
      if (!s.joined) this.seats.add(place(p2, JOIN_S - 0.05, x, -0.35), 0, i * 2, 0, i ? 1.15 : 1.5, 0.95, i ? 1.15 : 1.5);
      c.mesh.position.copy(p);
      c.mesh.rotation.set(0, -x * 0.045, 0);
      c.mesh.scale.setScalar(c.size * (i ? 1.3 : 1.15));
      c.update(dt);

      const icon = this.icons[i];
      icon.group.visible = !s.joined;
      const tall = c.height * (i ? 1.3 : 1.15);
      icon.group.position.copy(p).y += tall + 0.72 + Math.sin(this.t * 2 + i) * 0.08;
      icon.group.position.z += 0.3;
      icon.group.rotation.y = Math.sin(this.t * 1.3 + i) * 0.12;
      if (icon.group.visible) {
        const beat = (this.t * 1.1 + i * 0.33) % 1;
        const push = 1 + 0.45 * Math.max(0, Math.sin(beat * PI * 2));
        icon.dot1.scale.setScalar(0.09 * push); icon.dot2.scale.setScalar(0.15 * push);
        const tint = i === 0 ? FX.white : KID_FX[i - 1];
        for (const d of [icon.dot1, icon.dot2]) {
          d.getWorldPosition(p2); p2.z += 0.2;
          this.props.fx.add(p2, 0.16 + beat * 0.5, tint, (1 - beat) * 0.95, 1, 0.35);
        }
      }
      this.chooser(i, x, s.joined, dt);
      // sleds wait beside the kids, noses to the valley
      if (i) {
        const sled = this.sleds[i - 1];
        place(sled.position, JOIN_S + 1.1, x + 1.75, 0);
        sled.rotation.set(0, PI + 0.5, 0);
        sled.scale.setScalar(1.15);
      }
    }
    this.seats.end();
    // the grown-up's snowball, ready to go
    place(p, JOIN_S + 1.4, JOIN_X[0] - 2.3, 0.95);
    this.ball.visible = true;
    this.ball.matrixAutoUpdate = true;
    this.ball.position.copy(p);
    this.ball.scale.setScalar(1.0);

    const lead = seats[0].joined;
    this.go.visible = lead;
    if (lead) {
      place(p, JOIN_S, JOIN_X[0], this.chars[0].height * 1.15 + 1.15);
      this.go.position.copy(p);
      const pop = smooth(this.joinT[0] * 3) * 0.78;
      this.go.scale.setScalar(pop * (1 + 0.05 * Math.sin(this.t * 5) + go * 0.15));
      const g = this.goRing.geometry;
      const n = Math.floor(72 * clamp01(go)) * 8 * 6;
      g.setDrawRange(0, n);
      this.goRing.visible = n > 0;
      p.z -= 0.3;
      this.props.fx.add(p, 1.9, FX.white, 0.7);
      if (go > 0) this.props.fx.add(p, 2.4, FX.gold, go * 0.8, 2, 0, false, this.t);
    }

    place(look, JOIN_S, 0, 2.75);
    place(eye, JOIN_S - 10.9, Math.sin(this.t * 0.25) * 0.5, 0);
    eye.y = look.y + 1.0;
    this.rig.shot(eye, look, 3, dt);
    place(this.focus, JOIN_S + 6, 0, 0);
    this.finish(dt, this.focus, 24, false);
  }

  /** Beside a seated player: left and right change the friend; at the feet, up and down change places. */
  private chooser(i: number, x: number, on: boolean, dt: number) {
    const { left, right, swap } = this.choose[i];
    left.visible = right.visible = swap.visible = on;
    this.pickT[i] += dt;
    if (!on) return;
    const pop = smooth((this.joinT[i] - 0.35) * 4);
    const kick = Math.max(0, 1 - this.pickT[i] * 4);
    const sway = 0.07 * Math.sin(this.t * 5 + i) + kick * 0.18;
    for (const [o, side] of [[left, -1], [right, 1]] as const) {
      place(o.position, JOIN_S - 0.9, x * 0.93 + side * ((i ? 1.36 : 1.66) + sway), 1.6);
      o.scale.setScalar(Math.max(0.001, pop * (0.5 + kick * 0.2)));
    }
    place(swap.position, JOIN_S - 2, x * 0.93, 0.35);
    swap.scale.setScalar(Math.max(0.001, pop * 0.62));
  }

  // ------------------------------------------------------------------- game

  renderGame(state: GameState, events: GameEvent[], dt: number, paused: boolean) {
    if (paused) dt = 0;
    this.begin(dt);
    if (this.screen !== 'game' || this.state !== state || state.round < this.round) {
      this.screen = 'game';
      this.state = state;
      this.join.visible = false;
      this.snowman.bits = [0, 1, 2].map((i) => Array.from({ length: 14 }, (_, k) => randomBit(k + i * 50 + state.seed % 97)));
      this.round = -1;
      this.phase = '';
      this.openT = 0;
      for (const f of this.flies) f.on = false;
    }
    if (state.round !== this.round) {
      if (this.round >= 0 && state.round > 0) this.snowman.bits[state.round - 1] = this.bits;
      this.round = state.round;
      this.newRound(state);
    }
    if (state.phase !== this.phase) this.newPhase(state);
    this.stage.setMood(state.phase === 'decorate' || state.phase === 'party' ? 3 : state.round, 1 - Math.exp(-0.55 * dt));

    for (const ev of events) this.event(ev, state);

    this.openT += dt;
    const closing = state.phase === 'arrive' && state.round < ROUNDS - 1 ? smooth((state.phaseTime - (ARRIVE.end - WIPE)) / WIPE) : 0;
    this.overlay.close = Math.max(1 - smooth(this.openT / 0.6), closing);

    const rolling = state.phase === 'roll' || state.phase === 'arrive';
    for (const s of this.hidden) s.visible = rolling;
    if (rolling) this.roll(state, dt);
    else this.clearing(state, dt);
    this.snowman.update(state, this.props, dt, state.phaseTime * BEAT);
    this.props.twinkle(state.phaseTime * BEAT, state.phase === 'party');
    if (rolling) this.props.things(state, this.camS);
    this.updateFlies(state, dt);
    this.finish(dt, this.focus, rolling ? 40 : 24, paused);
  }

  private newRound(state: GameState) {
    this.props.resetRound();
    this.stage.trails.clear();
    this.parts.clear();
    this.rig.cut();
    this.openT = 0;
    this.bits = [];
    this.ballRot.identity();
    this.ballS = state.ball.s; this.ballX = state.ball.x;
    this.focusX = state.ball.x; this.focusR = state.ball.r;
    this.focusS = state.ball.s; this.focusV = state.ball.vs;
    this.stage.setMood(state.phase === 'decorate' || state.phase === 'party' ? 3 : state.round, 1);
    for (const c of this.chars) { c.joy = 0; c.wobble = 0; }
  }

  private newPhase(state: GameState) {
    const first = this.phase === '';
    this.phase = state.phase;
    if (first && (state.phase === 'decorate' || state.phase === 'party')) this.rig.cut();
    if (state.phase === 'party') { this.nextRocket = 1.2; for (const c of this.chars) c.joy = 1.4; }
  }

  private roll(state: GameState, dt: number) {
    const b = state.ball;
    const arriving = state.phase === 'arrive';
    // ---- the ball
    const dx = b.x - this.ballX, ds = b.s - this.ballS;
    this.ballX = b.x; this.ballS = b.s;
    const d = Math.hypot(dx, ds);
    if (d > 1e-5 && d < 6) {
      axis.set(-ds / d, 0, -dx / d); // up x direction of travel
      this.ballRot.premultiply(q.setFromAxisAngle(axis, d / b.r));
    }
    const want = Math.min(26, Math.floor((b.r - 0.85) * 13));
    while (this.bits.length < want) this.bits.push(randomBit(this.bits.length * 7 + state.round * 91 + (state.seed % 89)));
    this.ball.visible = true;
    const lift = b.r * 0.97;
    place(this.ball.position, b.s, b.x, lift);
    let scale = b.r;
    let stacked = false;
    if (arriving) {
      const hop = clamp01((state.phaseTime - ARRIVE.stackAt + HOP) / HOP);
      stacked = state.snowman.radii.length > state.round;
      if (hop > 0 && !stacked) {
        const r = this.snowman.target(state, state.round, p);
        p2.copy(this.ball.position);
        const k = hop * hop * (3 - 2 * hop) * 0.35 + hop * 0.65;
        const peak = Math.max(p.y, p2.y) + 3.2;
        this.ball.position.lerpVectors(p2, p, k);
        const u = 1 - hop;
        this.ball.position.y = u * u * p2.y + 2 * u * hop * (2 * peak - (p.y + p2.y) / 2) + hop * hop * p.y;
        scale = b.r + (r - b.r) * hop;
        this.ballRot.premultiply(q.setFromAxisAngle(axis.set(-1, 0, 0), dt * 7));
      }
    }
    const sq = b.bump * 0.22 * Math.cos((1 - b.bump) * 14) + b.heave * -0.05;
    this.ball.visible = !stacked;
    // squash along the slope, whatever the roll angle
    m.makeScale(scale * (1 + sq * 0.45), scale * (1 - sq * 0.35), scale * (1 - sq));
    this.ball.matrixAutoUpdate = false;
    this.ball.matrix.makeTranslation(this.ball.position).multiply(m).multiply(new4.makeRotationFromQuaternion(this.ballRot));
    this.ball.matrixWorldNeedsUpdate = true;
    if (!stacked) {
      m.copy(this.ball.matrix).scale(p2.setScalar(1 / scale));
      this.snowman.drawBits(this.props, m, scale, this.bits, 1);
      if (!arriving || state.phaseTime < ARRIVE.stackAt - HOP) this.stage.trails.write(0, b.s, b.x, b.r * 0.72, arriving ? 1 - smooth((state.phaseTime - 1) / 0.9) : 1);
    }
    // powder thrown up in front of the ball
    this.smear += dt * Math.min(1, b.vs / 11) * 26;
    while (this.smear > 1) {
      this.smear--;
      const side = Math.random() < 0.5 ? -1 : 1;
      place(p, b.s + b.r * 0.35, b.x + side * b.r * rnd(0.45, 0.75), 0.15);
      this.parts.emit('puff', p.x, p.y, p.z, side * rnd(1, 2.6), rnd(1, 2.6), -b.vs * 0.55, rnd(0.4, 0.75), rnd(0.12, 0.26) * (0.8 + b.r * 0.35), 7, SNOW);
    }

    // ---- the grown-up
    const bear = this.chars[0];
    bear.mesh.visible = true;
    const small = 1 - smooth((b.r - 0.9) / 1.1); // beside a small ball, behind a big one
    bear.mesh.scale.setScalar(bear.size * (0.96 - 0.16 * small));
    const yaw = yawAt(b.s);
    const reach = Math.min(1.75, b.r); // where his chest meets the curve of the ball
    const back = Math.sqrt(b.r * b.r - (b.r - reach) ** 2) + 0.68 + (arriving ? smooth(state.phaseTime - 1.6) * 1.5 : 0);
    place(bear.mesh.position, b.s - back, b.x - b.vx * 0.05 - small * 0.75, 0);
    bear.mesh.rotation.set(0, PI + yaw - Math.atan2(b.vx, Math.max(4, b.vs)) * 0.7 - small * 0.35, 0);
    bear.speed = clamp01(b.vs / 11);
    bear.mode = arriving && state.phaseTime > 1.8 ? 'cheer' : 'push';
    bear.look = 0;
    bear.update(dt);

    // ---- the kids
    const kidSize = 1.12 + 0.17 * Math.max(0, this.focusR - 0.9); // the camera backs off as the ball grows
    for (const k of KIDS) {
      const s = state.sleds[k], c = this.chars[k + 1], sled = this.sleds[k];
      c.mesh.visible = sled.visible = s.present;
      if (!s.present) continue;
      place(sled.position, s.s, s.x, s.h);
      const lean = clamp01(Math.abs(s.vx) / 9) * Math.sign(s.vx);
      const onRamp = !s.airborne && s.h > 0.03;
      const pitch = s.airborne ? THREE.MathUtils.clamp(s.vh * 0.045, -0.4, 0.45) : onRamp ? 0.27 : 0;
      const w = s.wobble * Math.sin(this.t * 26) * 0.3;
      sled.scale.setScalar(kidSize);
      // the model faces +z, so downhill is a half turn; nose up is then -x
      sled.rotation.set(s.spin - (pitch + pitchAt(s.s)), PI + yawAt(s.s) - lean * 0.42, lean * 0.24 + w);
      // somersault about the middle of sled and rider, not about the runners
      sled.position.y += 0.7 * kidSize * (1 - Math.cos(s.spin));
      sled.position.z -= 0.7 * kidSize * Math.sin(s.spin);
      if (s.turbo > 0.1 && Math.random() < dt * 60 * s.turbo) {
        place(p, s.s - 0.8, s.x, s.h + 0.4);
        this.parts.emit('spark', p.x + rnd(-0.4, 0.4), p.y, p.z, rnd(-1, 1), rnd(0, 2), -b.vs * 0.2, 0.45, rnd(0.14, 0.24), 3, GOLD);
      }
      c.mesh.scale.setScalar(c.size * kidSize);
      c.mesh.position.copy(sled.position);
      m.makeRotationFromEuler(sled.rotation);
      c.mesh.position.add(p.set(0, 0.32 * kidSize, -0.11 * kidSize).applyMatrix4(m));
      c.mesh.rotation.copy(sled.rotation);
      c.mode = 'sled';
      c.speed = clamp01(b.vs / 11);
      c.lean = -lean;
      if (s.airborne) c.joy = Math.max(c.joy, 0.12);
      if (arriving && state.phaseTime > 1.9) c.joy = 0.2;
      if (s.wobble > c.wobble) c.wobble = s.wobble;
      // glance back at the grown-up now and then, so we see their faces
      const g = (state.time * 0.23 + k * 0.5) % 1;
      c.look = g < 0.2 || c.joy > 0.2 ? (k ? -1 : 1) * -2.0 : 0;
      c.update(dt);
      this.stage.trails.write(k + 1, s.s - 0.6, s.x, 0.5, s.h > 0.05 ? 0 : 1);
      if (!s.airborne && Math.abs(s.vx) > 4 && Math.random() < dt * 40) {
        place(p, s.s - 0.6, s.x - Math.sign(s.vx) * 0.5, 0.1);
        this.parts.emit('puff', p.x, p.y, p.z, Math.sign(s.vx) * rnd(1, 3), rnd(1, 2.4), -b.vs * 0.4, 0.5, rnd(0.1, 0.2), 7, SNOW);
      }
      // a soft contact shadow keeps flying sleds readable
      place(p, s.s, s.x, 0.13);
      this.props.fx.add(p, 1.35 - Math.min(0.5, s.h * 0.12), KID_FX[k], s.h > 0.3 ? 0.75 : 0.35, s.h > 0.3 ? 1 : 0, 0.4, true);
      // latest treasures ride behind the kid
      const n = Math.min(4, s.bag.length);
      for (let i = 0; i < n; i++) {
        p.set((i % 2 ? 0.24 : -0.24), 0.62 + Math.floor(i / 2) * 0.42, -0.82).multiplyScalar(kidSize / 1.12).applyMatrix4(m).add(sled.position);
        this.props.items[s.bag[s.bag.length - 1 - i]].add(p, 0, sled.rotation.y + PI + (i - 1.5) * 0.3, 0, 0.42 * kidSize / 1.12);
      }
    }

    // ---- camera
    const k = 1 - Math.exp(-3.2 * dt);
    let cx = b.x * 0.62, cn = 0.62;
    for (const s of state.sleds) if (s.present) { cx += s.x * 0.19; cn += 0.19; }
    this.focusX += (cx / cn - this.focusX) * k;
    this.focusR += (b.r - this.focusR) * k;
    if (arriving && state.phaseTime > 1.1) {
      this.arriveShot(state, dt);
      return;
    }
    // glides through bumps and stops instead of jerking with the ball
    this.focusV += (b.vs - this.focusV) * (1 - Math.exp(-5 * dt));
    this.focusS += this.focusV * dt;
    this.focusS += (b.s - this.focusS) * (1 - Math.exp(-4 * dt));
    place(p, this.focusS, this.focusX, 0);
    p.y = worldY(this.focusS, 0) + this.focusR * 0.9;
    this.rig.begin();
    place(p2, b.s, b.x, b.r);
    this.rig.subject(p2, b.r);
    for (const s of state.sleds) if (s.present) this.rig.subject(place(p2, s.s, s.x + s.vx * 0.22, s.h + 1), 1.3);
    this.rig.subject(place(p2, b.s - back, b.x, 1.0), 1.1);
    this.rig.chase(p, yawAt(this.focusS + 8) * 0.75, 0.262, -0.46, 10.5 + this.focusR * 2.4, dt);
    this.camS = -this.rig.camera.position.z;
    place(this.focus, b.s + 19, b.x * 0.4, 0);
  }

  private arriveShot(state: GameState, dt: number) {
    place(look, CLEAR_S - 3, 0, 2.6);
    place(eye, ROUND_LENGTH - 5.5, 0, 0);
    eye.y = look.y + 4.6;
    this.rig.shot(eye, look, 2.2 + state.phaseTime * 0.4, dt);
    this.camS = -this.rig.camera.position.z;
    place(this.focus, CLEAR_S - 2, 0, 0);
  }

  /** decorate and party: everyone round the snowman */
  private clearing(state: GameState, dt: number) {
    const party = state.phase === 'party';
    const H = Math.max(5, this.snowman.height || 5);
    const beat = state.phaseTime * BEAT;
    this.ball.visible = false;
    const spots: [number, number][] = [[-3.7, 2.6], [-5.6, -1.3], [5.6, -1.3]];
    for (let i = 0; i < 3; i++) {
      const c = this.chars[i];
      const kid = i - 1;
      const here = i === 0 || state.sleds[kid].present;
      c.mesh.visible = here;
      if (!here) { this.sleds[kid].visible = false; continue; }
      const [x, ds] = spots[i];
      place(c.mesh.position, CLEAR_S + ds, x, 0);
      c.speed = 0; c.lean = 0; c.beat = beat; c.look = 0;
      c.mesh.scale.setScalar(c.size * (i ? 1.35 : 1.2));
      if (party) {
        c.mesh.rotation.set(0, -Math.sign(x) * 0.22, 0);
        c.mode = state.phaseTime > 1.3 ? 'dance' : 'cheer';
      } else {
        // three quarters: faces stay visible while they work on the snowman
        c.mesh.rotation.set(0, -Math.sign(x) * (i ? 0.62 : 0.5), 0);
        c.mode = i ? (state.sleds[kid].bag.length ? 'reach' : 'stand') : 'reach';
        if (i) c.look = -Math.sign(x) * (0.15 + 0.35 * clamp01(Math.sin(state.time * 0.8 + i)));
      }
      c.update(dt);
      if (i) {
        const sled = this.sleds[kid];
        sled.visible = true;
        place(sled.position, CLEAR_S + 1.4, x * 1.4, 0);
        sled.rotation.set(0, Math.sign(x) * -0.7, 0);
        sled.scale.setScalar(1.2);
      }
    }

    if (!party) this.bags(state, dt);
    else {
      for (const g of this.ghosts) g.visible = false;
      this.fireworks(dt);
    }

    place(look, CLEAR_S, 0, H * (party ? 0.66 : 0.6));
    const back = Math.max(12.2, H * 1.85) + (party ? 1.4 : 0);
    const sway = party ? Math.sin(state.phaseTime * 0.35) * 3.2 : Math.sin(state.phaseTime * 0.3) * 0.25;
    place(eye, CLEAR_S - back, sway, 0);
    eye.y = place(p, CLEAR_S, 0, 0).y + H * 0.5 + 0.9;
    this.rig.shot(eye, look, 1.8, dt);
    this.camS = -this.rig.camera.position.z;
    place(this.focus, CLEAR_S + 3, 0, 0);
  }

  /** Pushes two cursors sideways, just far enough to read both. Each keeps its side while they are close. */
  private separate(state: GameState, dt: number) {
    const [a, b] = state.snowman.cursor;
    const both = this.ghosts[0].visible && this.ghosts[1].visible;
    const W = 1.5, r = this.snowman.height * 0.2;
    const dx = (b.x - a.x) * r, dy = (b.v - a.v) * this.snowman.height;
    const need = both ? Math.sqrt(Math.max(0, W * W - dy * dy)) : 0;
    if (need === 0 || Math.abs(dx) > need) this.blueSide = dx >= 0 ? -1 : 1;
    const push = Math.max(0, need + dx * this.blueSide) / 2;
    this.apart += (push * this.blueSide - this.apart) * (1 - Math.exp(-10 * dt));
  }

  private bags(state: GameState, dt: number) {
    this.separate(state, dt);
    for (const k of KIDS) {
      const s = state.sleds[k], ghost = this.ghosts[k];
      const alone = !state.sleds[0].present && !state.sleds[1].present;
      ghost.visible = (s.present || alone) && s.bag.length > 0;
      if (!ghost.visible) continue;
      const cur = state.snowman.cursor[k];
      const kind = s.bag[0];
      const size = this.snowman.cursor(cur.x, cur.v, kind, p, q);
      const pulse = 1 + 0.07 * Math.sin(this.t * 6 + k);
      const nudge = k ? -this.apart : this.apart;
      if (Math.abs(nudge) > 0.08) { // a dot on the exact spot
        look.copy(p); look.z += 0.35;
        this.props.fx.add(look, 0.2, KID_FX[k], 0.95, 1, 1);
      }
      p.x += nudge; p.z += Math.abs(nudge) * 0.55;
      ghost.geometry = this.props.itemGeo[kind];
      ghost.position.copy(p); ghost.quaternion.copy(q); ghost.scale.setScalar(size * pulse);
      p.z += 0.45;
      this.props.rings[k].add(p, 0, 0, 0, 0.9 * pulse);
      p.z -= 0.35;
      this.props.fx.add(p, 1.75, KID_FX[k], 0.6);

      // the rest of the bag floats above the kid, the next thing biggest and first
      const side = k ? 1 : -1;
      place(p2, CLEAR_S - 1.3, side * 5.75, 0);
      const baseY = p2.y + this.chars[k + 1].height * 1.35;
      const n = s.bag.length;
      p.set(p2.x, baseY + 0.95 + 0.06 * Math.sin(this.t * 3), p2.z);
      this.props.items[kind].add(p, 0, 0.4 * Math.sin(this.t * 1.6), 0, 0.95);
      this.props.rings[k].add(p, 0, 0, 0, 0.92);
      this.props.fx.add(p, 1.5, KID_FX[k], 0.7);
      for (let i = 1; i < n; i++) {
        const row = Math.floor((i - 1) / 3), c = (i - 1) % 3;
        const inRow = Math.min(3, n - 1 - row * 3);
        p.set(p2.x + (c - (inRow - 1) / 2) * 0.98, baseY + 2.35 + row * 0.95 + 0.05 * Math.sin(this.t * 2.6 + i), p2.z);
        this.props.items[s.bag[i]].add(p, 0, 0.3 * Math.sin(this.t * 1.4 + i), 0, 0.74);
        this.props.fx.add(p, 0.8, KID_FX[k], 0.8);
      }
      // little steps from the kid's hands to the cursor
      p.set(p2.x - side * 0.6, p2.y + 1.5, p2.z + 0.6);
      for (let i = 0; i < 6; i++) {
        const u = (i + (this.t * 1.4) % 1) / 6;
        look.lerpVectors(p, ghost.position, u);
        look.y += Math.sin(u * PI) * 0.9; look.z += 0.8 * Math.sin(u * PI) + 0.3;
        this.props.fx.add(look, 0.17, KID_FX[k], 0.95 * Math.sin(u * PI), 1, 1);
      }
    }
  }

  private fireworks(dt: number) {
    this.nextRocket -= dt;
    if (this.nextRocket > 0) return;
    this.nextRocket = rnd(0.45, 0.95);
    place(p, CLEAR_S + rnd(20, 30), rnd(-17, 17), rnd(13, 20));
    const c = TINTS[Math.floor(Math.random() * TINTS.length)];
    this.parts.shell('spark', p, 64, rnd(12, 17), 1.9, 0.32, c);
    this.parts.shell('spark', p, 24, 6, 1.4, 0.26, TINTS[1]);
    this.stage.flash = 1;
    // confetti over the dancers
    place(p, CLEAR_S - 1, rnd(-5, 5), 8.5);
    for (let i = 0; i < 9; i++) this.parts.emit('spark', p.x + rnd(-2, 2), p.y + rnd(-0.5, 0.5), p.z + rnd(-1, 2), rnd(-1, 1), rnd(-0.5, 1), rnd(-1, 1), 2.6, 0.11, 2.2, TINTS[i % 6], 0, 1.4);
  }

  private updateFlies(state: GameState, dt: number) {
    for (const f of this.flies) {
      if (!f.on) continue;
      f.t += dt / 0.55;
      const s = state.sleds[f.kid];
      if (s.present) place(p2, s.s, s.x, s.h + 1.9); else place(p2, state.ball.s, state.ball.x, state.ball.r * 2);
      if (f.t >= 1) {
        f.on = false;
        this.parts.burst('star', p2, 6, 2.5, 4, 0.6, 0.16, 8, GOLD, 0.2, 0, -state.ball.vs * 0.8);
        continue;
      }
      const u = f.t;
      p.lerpVectors(f.from, p2, u * u);
      p.y += Math.sin(u * PI) * 2.6;
      const size = 1 + 0.75 * Math.sin(u * PI) - 0.45 * u;
      this.props.items[f.kind].add(p, 0, u * 9, 0, size);
      this.props.fx.add(p, 2 * size, KID_FX[f.kid], 0.8);
      this.props.fx.add(p, 1.7 * size, FX.white, 0.5 * (1 - u), 2, 0, false, u * 4);
    }
  }

  // ----------------------------------------------------------------- events

  private event(ev: GameEvent, state: GameState) {
    const run = -state.ball.vs;
    const { parts } = this;
    switch (ev.type) {
      case 'snow':
        place(p, ev.s, ev.x, 0.4);
        parts.burst('puff', p, 16, 4, 6, 0.8, 0.34, 9, SNOW, ev.r, 0, run * 0.7);
        this.chars[0].wobble = 0;
        break;
      case 'item': {
        const f = this.flies.find((o) => !o.on) ?? this.flies[0];
        f.on = true; f.kind = ev.kind; f.kid = ev.kid; f.t = 0;
        place(f.from, ev.s, ev.x, Math.max(1.2, ev.h));
        parts.burst('spark', f.from, 14, 4.5, 5, 0.6, 0.16, 6, KID_TINT[ev.kid], 0.3, 0, run * 0.7);
        if (ev.kind === 'star') parts.burst('star', f.from, 16, 5, 9, 1.1, 0.24, 11, GOLD, 0.3, 0, run * 0.7);
        this.chars[ev.kid + 1].joy = 0.55;
        break;
      }
      case 'bump':
        if (ev.who === 'ball') {
          place(p, ev.s - 0.5, ev.x, 1);
          parts.burst('puff', p, 22, 5, 6, 0.9, 0.4, 10, SNOW, 0.8);
          this.rig.shake(ev.what === 'edge' ? 0.12 : 0.24);
          this.chars[0].wobble = 0.8;
        } else {
          place(p, ev.s, ev.x, 1.4);
          parts.burst('puff', p, 14, 3, 5, 0.8, 0.28, 9, SNOW, 0.6, 0, run * 0.4);
          this.chars[ev.who + 1].wobble = 1;
        }
        if (ev.what === 'tree') { // snow slides off the branches
          place(p, ev.s, ev.x, 3);
          parts.burst('puff', p, 14, 1.8, 1.5, 1.1, 0.34, 11, SNOW, 1.1);
        }
        break;
      case 'heave':
        place(p, state.ball.s - state.ball.r * 0.6, state.ball.x, 0.3);
        parts.burst('puff', p, 14, 6, 4, 0.7, 0.26, 9, SNOW, 0.8, 0, run * 0.9);
        break;
      case 'wallBreak':
        for (let i = 0; i < 34; i++) {
          place(p, ev.s, ev.x + rnd(-4.6, 4.6), rnd(0.3, 2.2));
          parts.emit('shard', p.x, p.y, p.z, rnd(-4, 4), rnd(4, 10), rnd(-9, 1) + run * 0.5, rnd(0.9, 1.5), rnd(0.35, 0.85), 17, ICE);
        }
        place(p, ev.s, ev.x, 1);
        parts.burst('puff', p, 14, 7, 6, 0.9, 0.36, 9, SNOW, 2.5, 0, run * 0.9);
        parts.burst('star', p, 14, 6, 10, 1.2, 0.26, 11, GOLD, 2, 0, run * 0.7);
        this.rig.shake(0.3);
        break;
      case 'bell': {
        const gate = state.things.find((t) => t.type === 'gate' && Math.abs(t.s - ev.s) < 1);
        if (gate) this.props.ringBell(gate.id * 2 + ev.kid);
        place(p, ev.s - 0.8, ev.x, 4.2);
        parts.burst('star', p, 16, 6, 6, 1.2, 0.24, 7, GOLD, 0.4, 0, run * 0.4);
        parts.burst('spark', p, 18, 7, 6, 0.9, 0.2, 5, KID_TINT[ev.kid], 0.4, 0, run * 0.4);
        this.chars[ev.kid + 1].joy = 0.8;
        break;
      }
      case 'gateOpen':
        for (let i = -4; i <= 4; i++) {
          place(p, ev.s, i * 2.4, rnd(0.4, 3));
          parts.burst('puff', p, 4, 3, 4, 1, 0.4, 8, SNOW, 0.8);
          parts.burst('star', p, 3, 3, 8, 1.2, 0.24, 9, GOLD, 0.8, 0, run * 0.5);
        }
        break;
      case 'jump': case 'land': {
        const s = state.sleds[ev.kid];
        place(p, s.s, s.x, ev.type === 'jump' ? s.h : 0.1);
        const big = ev.type === 'jump' && ev.ramp;
        parts.burst('puff', p, big ? 18 : 12, 3.6, 3, 0.65, 0.26, 8, SNOW, 0.5, 0, run * 0.7);
        if (big) parts.burst('star', p, 8, 3, 5, 0.9, 0.2, 7, GOLD, 0.4, 0, run * 0.8);
        break;
      }
      case 'turbo': {
        place(p, ev.s, ev.x, 0.4);
        parts.burst('star', p, 14, 4, 5, 0.8, 0.26, 6, GOLD, 0.6, 0, run * 0.9);
        parts.burst('puff', p, 14, 5, 3, 0.6, 0.3, 8, SNOW, 0.8, 0, run * 0.6);
        break;
      }
      case 'twinJump':
        for (const s of state.sleds) {
          place(p, s.s, s.x, s.h + 1);
          parts.burst('star', p, 34, 8, 11, 1.6, 0.32, 10, GOLD, 0.5, 0, run);
        }
        place(p, ev.s + 20, 0, 9);
        for (let i = 0; i < 3; i++) parts.shell('spark', p, 40, 6 + i * 4, 1.3, 0.2, TINTS[i * 2]);
        for (const c of this.chars) c.joy = 1.6;
        break;
      case 'stack':
        this.snowman.land();
        this.rig.shake(0.35);
        place(p, CLEAR_S, 0, 0.4 + ev.index * 2);
        parts.burst('puff', p, 46, 7, 5, 1.1, 0.5, 8, SNOW, 1.4);
        parts.burst('star', p, 22, 6, 11, 1.4, 0.28, 10, GOLD, 1.2);
        for (const c of this.chars) { c.joy = 1.6; c.jump(5); }
        break;
      case 'stick': {
        const cur = state.snowman.cursor[ev.kid];
        this.snowman.cursor(cur.x, cur.v, ev.kind, p, q);
        p.z += 0.4;
        parts.burst('star', p, 10, 3, 4, 0.8, 0.18, 8, GOLD, 0.2);
        parts.burst('spark', p, 12, 3.4, 3, 0.6, 0.14, 6, KID_TINT[ev.kid], 0.2);
        this.snowman.nudge();
        this.chars[ev.kid + 1].joy = 0.6; this.chars[ev.kid + 1].jump(4);
        break;
      }
      case 'emptyBag': {
        const c = this.chars[ev.kid + 1];
        p.copy(c.mesh.position); p.y += 1.8; p.z += 0.8;
        parts.burst('puff', p, 9, 1.6, 2.4, 0.7, 0.2, 4, SNOW, 0.3);
        c.jump(3.4);
        break;
      }
      case 'alive':
        this.snowman.nudge();
        place(p, CLEAR_S - 1.5, 0, 3);
        parts.burst('star', p, 60, 8, 12, 1.8, 0.32, 9, GOLD, 1.5);
        parts.burst('puff', p, 24, 6, 6, 1, 0.4, 7, SNOW, 1.6);
        break;
      case 'phase': break;
    }
  }

  // ------------------------------------------------------------------ admin

  resize(width: number, height: number) {
    this.w = Math.max(1, width); this.h = Math.max(1, height);
    this.apply();
  }
  setQuality(pixelRatio: number, shadows: boolean) {
    this.ratio = pixelRatio;
    if (shadows !== this.shadows) {
      this.shadows = shadows;
      this.stage.sun.castShadow = shadows; // the light count changes, so programs follow by themselves
    }
    this.apply();
  }
  private apply() {
    this.renderer.setPixelRatio(this.ratio);
    this.renderer.setSize(this.w, this.h, false);
    this.rig.camera.aspect = this.w / this.h;
    this.rig.camera.updateProjectionMatrix();
    this.overlay.resize(this.w / this.h);
  }
  stats() { return { drawCalls: this.renderer.info.render.calls, triangles: this.renderer.info.render.triangles }; }
  /** development only */
  get debug() { return { ...this.renderer.info.memory, programs: this.renderer.info.programs?.length ?? 0 }; }

  dispose() {
    for (const s of this.shades.flat()) s.dispose();
    for (const c of this.cast.values()) { c.mesh.geometry.dispose(); c.mesh.skeleton.dispose(); }
    for (const g of this.own) g.dispose();
    this.seats.mesh.dispose();
    this.snowman.dispose();
    this.props.dispose();
    this.stage.dispose();
    this.overlay.dispose();
    this.renderer.dispose();
  }
}
const new4 = new THREE.Matrix4();
