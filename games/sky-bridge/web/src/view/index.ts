/** Everything on screen: the block kit's stage, one Run per game, the join scene. Reads the state, never writes it. */
import * as THREE from 'three';
import type { BlockStage, BlockSwarm, BlockWorld, Crumbs, JoinScene } from '@shared/blocks/contract.ts';
import { kit } from '@shared/blocks/index.ts';
import { CASTLE, PARTY, type CreateView, type GameEvent, type GameState } from '../contract.ts';
import { Bridges } from './bridge.ts';
import { Camera } from './camera.ts';
import { drawCart } from './cart.ts';
import { drawFlags } from './castle.ts';
import { Depth } from './depth.ts';
import { Dragon } from './dragon.ts';
import { Effects } from './effects.ts';
import { drawHints } from './hints.ts';
import { drawIslands, drawProps, fillIslands, type Falls } from './islands.ts';
import { Overlay } from './overlay.ts';
import { clamp, mix, Paint, smooth } from './paint.ts';
import { People } from './people.ts';
import { Rainbow } from './rainbow.ts';
import { Scenery } from './scenery.ts';

/** Time of day when the cart is in the middle of each island: morning, noon, sunset, stars; the party sees the sun rise. */
const HOURS = [0.32, 0.4, 0.5, 0.58, 0.68, 0.752, 0.93, 1.32];
function hour(s: GameState): number {
  const isles = s.layout.islands;
  if (s.phase === 'party') return mix(1.285, HOURS[PARTY], smooth(s.phaseTime / 25));
  if (s.phase === 'slide') return mix(1.17, 1.285, smooth(s.slide.t * 1.9));
  if (s.phase === 'treasure') return mix(0.93, 0.95, smooth(s.phaseTime / 5));
  let i = 0;
  while (i < CASTLE - 1 && s.cart.x > isles[i + 1].cx) i++;
  const way = clamp((s.cart.x - isles[i].cx) / (isles[i + 1].cx - isles[i].cx));
  // the grey half hour of dusk passes while the big spring throws them up
  return mix(HOURS[i], HOURS[i + 1], i === CASTLE - 1 ? smooth((way - 0.46) / 0.36) : way);
}

/** What belongs to one game and is thrown away with it. */
class Run {
  readonly world: BlockWorld;
  readonly bridges: Bridges; readonly dragon: Dragon; readonly rainbow: Rainbow; readonly falls: Falls | null;
  private props: BlockSwarm; private solids: Paint; private scenery: Scenery; readonly blocks = kit.createSwarm(260);
  constructor(readonly state: GameState, home: THREE.Object3D) {
    const { islands, slide } = state.layout;
    this.world = kit.createWorld();
    home.add(this.world.object);
    this.falls = fillIslands(this.world, islands);
    this.props = kit.createSwarm(1000);
    this.solids = new Paint(home, 0);
    this.props.object.renderOrder = this.blocks.object.renderOrder = 0; // they hide people: the silhouettes must know
    home.add(this.props.object, this.blocks.object);
    this.props.begin(); this.solids.begin();
    drawProps(islands, this.props, this.solids);
    this.scenery = new Scenery(home, state, this.props);
    this.props.end(); this.solids.end();
    this.bridges = new Bridges(this.world);
    this.dragon = new Dragon(state);
    this.rainbow = new Rainbow(home, slide);
  }
  dispose(): void { this.world.dispose(); this.props.dispose(); this.blocks.dispose(); this.solids.dispose(); this.scenery.dispose(); this.rainbow.dispose(); }
}

export const createView: CreateView = (canvas) => {
  const stage: BlockStage = kit.createStage(canvas);
  const game = new THREE.Group(), overlay = new Overlay(), camera = new Camera();
  stage.scene.add(game);
  const join: JoinScene = kit.createJoinScene(stage, 'own');
  if (!join.object.parent) stage.scene.add(join.object);
  const paint = new Paint(game), blocks = kit.createSwarm(700), crumbs: Crumbs = kit.createCrumbs(700);
  const depth = new Depth(game);
  game.add(blocks.object, crumbs.object);
  const people = new People(stage, game), effects = new Effects(crumbs);

  let run: Run | null = null, time = 0, fade = 0, pause = 0, screen: 'join' | 'game' | null = null, sky = 0;
  let stats: Record<string, number> = { drawCalls: 0, triangles: 0 }, drawn = -1;

  function show(next: 'join' | 'game'): void {
    if (screen === next) return;
    if (screen) fade = 1;
    screen = next;
    game.visible = next === 'game';
    join.object.visible = next === 'join';
    camera.cut();
  }
  /** Thirty simulated frames in a row need no thirty pictures: a skip only draws now and then. */
  function present(dt: number): void {
    fade = Math.max(0, fade - dt * 2.2);
    const now = performance.now();
    if (dt > 0 && now - drawn < 3) return;
    stage.render();
    const o = stage.stats();
    stats = { ...o, drawCalls: o.drawCalls ?? o.calls ?? 0, triangles: o.triangles ?? 0 };
    overlay.render(stage.renderer, smooth(fade), smooth(pause));
    drawn = performance.now();
  }
  function start(state: GameState): void {
    if (run) { run.dispose(); fade = 1; }
    run = new Run(state, game);
    people.reset(); effects.reset();
    sky = hour(state);
    camera.cut();
  }

  return {
    renderJoin(seats, go, dt) {
      show('join');
      if (run) { run.dispose(); run = null; }
      pause = 0;
      time += dt;
      join.show(seats, go, dt);
      stage.sky.setTime(0.36);
      stage.sky.update(dt);
      present(dt);
    },
    renderGame(state: GameState, events: GameEvent[], dt, paused) {
      show('game');
      if (run?.state !== state) start(state);
      const r = run!, step = paused ? 0 : dt;
      time += step;
      pause = clamp(pause + (paused ? dt : -dt) * 7);
      for (const e of events) if (e.type === 'launch') r.bridges.launch(state.time);
      effects.events(state, events);
      people.events(state, events);

      blocks.begin(); r.blocks.begin(); paint.begin();
      drawIslands(state, r.falls, r.blocks, paint, time);
      r.bridges.draw(state, r.blocks, paint, time);
      r.dragon.update(state, step, time);
      r.dragon.draw(state, r.blocks, paint, time);
      drawCart(state, paint, time);
      r.rainbow.draw(state, paint, time);
      if (state.cart.x > state.layout.islands[CASTLE].x0 - 50 && state.phase !== 'party') drawFlags(state.layout.islands[CASTLE], paint, time);
      for (const f of state.flights) {
        const from = f.t < 0.15 ? 0.55 + f.t * 3 : 1;
        blocks.add(f.block, f.x, f.y, f.z, from, f.t * 6.283, f.t * 3.14, 0, f.gold ? 0.6 : 0.15);
      }
      people.update(state, blocks, paint, step, time);
      drawHints(state, paint, time);
      effects.draw(state, paint, step, time);
      blocks.end(); r.blocks.end(); paint.end();
      crumbs.update(step);
      r.world.update(step);

      camera.update(stage.camera, state, r.dragon.face, step, effects.jolt, time);
      sky += (hour(state) - sky) * (1 - Math.exp(-step * 1.5));
      stage.sky.setTime(sky % 1);
      stage.sky.focus(camera.focus.x, camera.focus.y, camera.focus.z, clamp(camera.distance * 0.8, 16, 30));
      stage.sky.update(step);
      depth.update(stage.scene.fog as THREE.Fog);
      present(dt);
    },
    resize(width, height) { stage.resize(width, height); overlay.resize(width / height); },
    setQuality(ratio, shadows) { stage.setQuality(ratio, shadows); },
    stats: () => stats,
  };
};
