/** The Three.js view of Build a Beast. Reads GameState and events, owns every pixel. */
import { kit, type JoinScene } from '@shared/blocks/index.ts';
import type { CreateView, GameEvent, GameState, JoinSeat, View } from '../contract.ts';
import { Context } from './context.ts';
import { RideScene } from './ride.ts';
import { groundPlane } from './scenery.ts';
import { Workshop } from './workshop.ts';

export const createView: CreateView = (canvas) => new GameView(canvas);

/** What the picture is about; a new one starts with a cut and an opening wipe. */
const sceneOf = (s: GameState) => `${s.phase === 'build' || s.phase === 'decorate' || s.phase === 'wake' ? 'yard' : s.phase}${s.index}`;

class GameView implements View {
  private c: Context;
  private yard: Workshop;
  private ride: RideScene;
  private join: JoinScene;
  private state: GameState | null = null;
  private scene = '';
  private aspect = 16 / 9;

  constructor(canvas: HTMLCanvasElement) {
    const c = this.c = new Context(canvas), plane = groundPlane(c.game);
    this.yard = new Workshop(c);
    this.ride = new RideScene(c, plane);
    this.join = kit.createJoinScene(c.stage, kit.castFromUrl());
    if (!this.join.object.parent) c.stage.scene.add(this.join.object);
    c.game.visible = false;
  }

  renderJoin(seats: [JoinSeat, JoinSeat, JoinSeat], go: number, dt: number): void {
    const { c } = this;
    if (this.scene !== 'join') {
      if (this.scene) c.overlay.open();
      this.scene = 'join'; this.state = null;
      c.game.visible = false; this.join.object.visible = true;
      c.parts.clear();
    }
    this.join.show(seats, go, dt);
    this.finish(dt, false);
  }

  renderGame(state: GameState, events: GameEvent[], dt: number, paused: boolean): void {
    const { c } = this, scene = sceneOf(state), cut = state !== this.state || scene !== this.scene;
    const step = paused ? 0 : dt, yard = scene.startsWith('yard');
    c.t += step;
    c.syncBeasts(state);
    if (cut) {
      if (this.scene) c.overlay.open();
      this.state = state; this.scene = scene;
      c.game.visible = true; this.join.object.visible = false;
      c.workshop.visible = yard;
      c.parts.clear();
      this.yard.reset(); this.ride.reset();
      if (yard) this.ride.hide();
      c.stage.sky.setTime(0.42);
    }
    c.solid.begin(); c.glow.begin(); c.swarm.begin();
    if (yard) { this.yard.events(state, events); this.yard.draw(state, step, cut); }
    else { this.ride.events(state, events); this.ride.draw(state, step, cut); }
    c.parts.update(step, yard ? 0 : state.phase === 'parade' ? -state.ride.speed : state.ride.speed);
    const { x, z } = c.stage.camera.position;
    c.parts.draw(c.solid, c.glow, yard ? 0 : Math.atan2(x - c.beasts[state.index].root.position.x, z));
    c.solid.end(); c.glow.end(); c.swarm.end();
    this.finish(step, paused, dt);
  }
  private finish(dt: number, paused: boolean, real = dt): void {
    const { stage, overlay } = this.c;
    if (this.scene !== 'join') stage.sky.update(dt); // the join scene moves its own sky
    overlay.update(real, this.aspect, paused);
    stage.render();
  }

  resize(width: number, height: number): void { this.aspect = width / Math.max(1, height); this.c.stage.resize(width, height); }
  setQuality(pixelRatio: number, shadows: boolean): void { this.c.stage.setQuality(pixelRatio, shadows); }
  stats(): Record<string, number> { return this.c.stage.stats(); }
}
