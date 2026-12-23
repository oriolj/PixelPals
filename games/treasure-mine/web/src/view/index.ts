/** The Three.js view of Treasure Mine. Reads GameState and events, owns every pixel. */
import * as THREE from 'three';
import { kit, SEAT_COLORS } from '@shared/blocks/index.ts';
import { PARTY_BPM, STRIDE, type GameEvent, type GameState, type JoinSeat, type Phase, type View } from '../contract.ts';
import { Crew, type Ctx } from './crew.ts';
import { Dig } from './dig.ts';
import { Boxes, clamp01, ease, Halos, num, Polished, Rig } from './gfx.ts';
import { Minerals } from './minerals.ts';
import { Overlay } from './overlay.ts';
import { RideScene } from './ride.ts';
import { RoomScene } from './room.ts';

export function createView(canvas: HTMLCanvasElement): View { return new MineView(canvas); }

type Screen = 'none' | 'join' | 'dig' | 'ride' | 'room';
const screenOf = (p: Phase): Screen => (p === 'dig' || p === 'descend' ? 'dig' : p === 'ride' ? 'ride' : 'room');

class MineView implements View {
  private stage;
  private join;
  private dig = new Dig();
  private ride: RideScene;
  private room = new RoomScene();
  private overlay = new Overlay();
  private c: Ctx;
  private screen: Screen = 'none';
  private state: GameState | null = null;
  private deep = 0;

  constructor(canvas: HTMLCanvasElement) {
    const stage = this.stage = kit.createStage(canvas), { scene } = stage;
    const pens = { solid: new Boxes(4200), bright: new Boxes(1100, true), halos: new Halos(460), gems: new Minerals(130), gold: new Polished(260) };
    const crumbs = kit.createCrumbs(700);
    const lights = [0, 1, 2, 3, 4].map(() => { const l = new THREE.PointLight('#ffffff', 0, 20, 1.6); scene.add(l); return l; });
    this.join = kit.createJoinScene(stage, 'own');
    this.ride = new RideScene();
    this.c = { stage, crew: new Crew(stage), pens, crumbs, rig: new Rig(stage.camera), lights, t: 0 };
    scene.add(this.join.object, this.dig.mine.object, this.ride.object, this.room.object, crumbs.object, this.overlay.object);
    for (const p of Object.values(pens)) scene.add(p.object);
  }

  private show(screen: Screen): void {
    if (screen === this.screen) return;
    this.screen = screen;
    this.join.object.visible = screen === 'join';
    this.dig.mine.object.visible = screen === 'dig';
    this.ride.object.visible = screen === 'ride';
    this.room.object.visible = screen === 'room';
    const plain = screen === 'join';
    for (const p of Object.values(this.c.pens)) p.object.visible = !plain;
    this.c.crumbs.object.visible = !plain;
    for (const l of this.c.lights) l.intensity = 0;
    if (plain) this.c.crew.hide();
    this.c.rig.cut();
    this.overlay.close = 1;
  }

  renderJoin(seats: [JoinSeat, JoinSeat, JoinSeat], go: number, dt: number): void {
    const { stage } = this;
    if (this.screen !== 'join') {
      this.show('join');
      this.state = null;
      stage.camera.fov = 40; stage.camera.up.set(0, 1, 0); stage.camera.updateProjectionMatrix();
      stage.sky.setCave(0); stage.sky.setTime(0.4);
    }
    this.join.show(seats, num(go), dt);
    stage.sky.update(dt);
    this.overlay.update(false, dt);
    stage.render();
  }

  renderGame(s: GameState, events: GameEvent[], dt: number, paused: boolean): void {
    const { c, stage } = this, { pens, crew } = c;
    if (!(dt >= 0)) dt = 0;
    const fresh = s !== this.state;
    this.state = s;
    this.show(screenOf(s.phase));
    const move = paused ? 0 : s.slow > 0 ? dt * 0.35 : dt; // slow motion after a blast
    c.t += move;
    crew.begin();
    for (const p of Object.values(pens)) p.begin();
    for (const l of c.lights) l.intensity = 0;
    const beat = s.phase === 'party' ? (s.phaseTime * PARTY_BPM) / 60 : c.t * 2;
    let cave = 1, time = 0.42;
    if (this.screen === 'dig') {
      this.dig.events(c, s, events);
      this.dig.draw(c, s, move);
      const y = Math.max(s.cart.y, s.kids[0].y, s.kids[1].y);
      cave = 0.15 + 0.85 * clamp01((num(y) - 1) / (STRIDE * 2 - 2));
    } else if (this.screen === 'ride') {
      this.ride.events(c, s, events);
      cave = this.ride.draw(c, s, move);
    } else {
      this.room.events(c, s, events);
      this.room.draw(c, s, move, beat);
      cave = 0.75; time = 0.5;
    }
    for (const e of events) if (e.type === 'pop') c.crumbs.confetti((e.seat - 1) * 4, 5, 6, 34), c.crumbs.burst({ x: (e.seat === 0 ? 0 : e.seat === 1 ? -5 : 5), y: 3, z: 6, color: SEAT_COLORS[e.seat], count: 16, speed: 6 });
    this.deep = fresh ? cave : this.deep + (cave - this.deep) * ease(2, move);
    stage.sky.setCave(this.deep);
    stage.sky.setTime(time);
    stage.sky.update(move);
    for (const p of Object.values(pens)) p.end();
    crew.end(move, beat);
    c.crumbs.update(move);
    this.overlay.update(paused, dt);
    stage.render();
  }

  resize(width: number, height: number): void { this.stage.resize(width, height); this.overlay.resize(width / Math.max(1, height)); }
  setQuality(pixelRatio: number, shadows: boolean): void { this.stage.setQuality(pixelRatio, shadows); }
  stats(): Record<string, number> { return this.stage.stats(); }
}
