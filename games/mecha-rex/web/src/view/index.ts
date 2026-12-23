/** Everything on screen. Reads state and events, writes neither. */
import * as THREE from 'three';
import { kit } from '@shared/blocks/index.ts';
import { W, type GameEvent, type GameState, type JoinSeatView, type Setting } from '../contract.ts';
import { createCityMesh } from './citymesh.ts';
import { createEffects } from './effects.ts';
import { createExtras } from './extras.ts';
import { createHud } from './hud.ts';
import { createLoose } from './loose.ts';
import { createMecha } from './mecha.ts';
import { MOODS } from './moods.ts';
import { LIGHT } from './palette.ts';
import { createScenery } from './scenery.ts';
import { createTargets } from './targets.ts';

const PITCH = 0.5;

export function createView(canvas: HTMLCanvasElement) {
  const stage = kit.createStage(canvas);
  const { scene, camera } = stage;
  const world = new THREE.Group();
  const city = createCityMesh(), loose = createLoose(), mecha = createMecha(), effects = createEffects(), targets = createTargets(), extras = createExtras();
  world.add(city.object, loose.object, mecha.object, effects.object, targets.object, extras.object);
  const join = kit.createJoinScene(stage, 'own');
  const hud = createHud();
  scene.add(world, join.object);
  let setting: Setting | null = null, scenery = createScenery(MOODS.sunset);
  world.add(scenery.object);

  const look = new THREE.Vector3(), want = new THREE.Vector3(), from = new THREE.Vector3();
  let dist = 62, shake = 0, clock = 0, fresh = true, city0: Uint8Array | null = null, width = 1280, height = 720;

  function useSetting(next: Setting): void {
    if (next === setting) return;
    setting = next;
    const mood = MOODS[next];
    scenery.dispose();
    scenery = createScenery(mood);
    world.add(scenery.object);
    LIGHT.night.value = mood.night;
    LIGHT.neon.value = mood.neon;
  }

  function film(state: GameState, dt: number): void {
    const m = state.mecha, party = state.phase === 'party';
    // look a little ahead of the mecha, and open up to keep both targets in
    let spread = 0;
    for (const w of state.weapons) spread = Math.max(spread, Math.abs(w.tx - m.x) * 0.75, (m.z - w.tz) * 0.8, (w.tz - m.z) * 2);
    const zoom = party ? 58 : Math.min(86, 66 + Math.max(0, spread - 18) * 1.1);
    want.set(THREE.MathUtils.clamp(m.x, 24, W - 24), 7, m.z - 5);
    const k = fresh ? 1 : 1 - Math.exp(-3 * dt);
    look.lerp(want, k);
    dist += (zoom - dist) * (fresh ? 1 : 1 - Math.exp(-1.4 * dt));
    fresh = false;
    shake = Math.max(0, shake - dt * 2.4);
    const a = shake * shake * 1.3;
    const yaw = party ? Math.sin(state.partyTime * 0.18) * 0.16 : 0, pitch = party ? 0.4 : PITCH;
    camera.position.set(look.x + Math.sin(yaw) * Math.cos(pitch) * dist, look.y + Math.sin(pitch) * dist, look.z + Math.cos(yaw) * Math.cos(pitch) * dist);
    camera.lookAt(look);
    camera.position.x += Math.sin(clock * 53) * a;
    camera.position.y += Math.sin(clock * 67) * a;
    // the picture is shifted down a little, so the horizon and its mountain stay in sight
    camera.setViewOffset(width, height, 0, -height * (party ? 0.18 : 0.23), width, height);
  }

  /** One picture per turn of the browser, however many frames a capture skipped through. */
  let waiting: GameState | null = null, frames = 0;
  function flush(): void {
    const state = waiting;
    waiting = null;
    if (!state) return;
    city.update(state, frames > 1 ? 99 : 2);
    loose.update(state);
    frames = 0;
    stage.render();
  }

  return {
    resize(w: number, h: number): void { width = w; height = h; stage.resize(w, h); },
    setQuality: (pixelRatio: number, shadows: boolean) => stage.setQuality(pixelRatio, shadows),
    stats: () => stage.stats(),
    renderJoin(seats: readonly JoinSeatView[], go: number, chosen: Setting, dt: number): void {
      useSetting(chosen);
      world.visible = false;
      join.object.visible = true;
      camera.clearViewOffset();
      fresh = true;
      waiting = null;
      join.show(seats, go, dt);
      hud.update(null, chosen, false, seats[0].joined);
      stage.render();
    },
    renderGame(state: GameState, events: readonly GameEvent[], dt: number, paused: boolean): void {
      useSetting(state.setting);
      world.visible = true;
      join.object.visible = false;
      const step = paused ? 0 : dt;
      clock += step;
      if (state.vox !== city0) { city0 = state.vox; effects.clear(); fresh = true; }
      for (const e of events) {
        effects.handle(e);
        if (e.type === 'boom') shake = Math.min(1.3, shake + 0.12 * e.size);
        else if (e.type === 'super' || e.type === 'special') shake = 1;
        else if (e.type === 'stomp') shake = 1;
        else if (e.type === 'collapse') { shake = Math.min(1, shake + Math.min(0.55, e.size / 700)); scenery.balloon(e.x, e.y, e.z, e.size > 300 ? 4 : 2); }
      }
      // slow motion stretches the dust and the splashes too
      const soft = state.slow > 0 ? step * 0.45 : step;
      mecha.update(state, step);
      scenery.update(state, events, soft, (x, z) => effects.splash(x, z));
      effects.update(state, soft, (out, side) => mecha.point(out, 'eye').add(from.set(side * 1.3 * Math.cos(state.mecha.face), 0.25, -side * 1.3 * Math.sin(state.mecha.face))));
      film(state, step);
      targets.update(state, camera, step);
      LIGHT.see.value.set(state.mecha.x, state.mecha.z, state.phase === 'play' ? 1 : 0);
      extras.update(state, step);
      const b = state.blackout;
      LIGHT.out.value.set(b?.x ?? 0, b?.z ?? 0, b?.r ?? 0);
      const mood = MOODS[state.setting];
      stage.sky.setTime(mood.time);
      stage.sky.focus(look.x, 0, look.z - 6, 46);
      stage.sky.update(step);
      const fog = scene.fog as THREE.Fog;
      fog.color.set(mood.fog); fog.near = dist + 45; fog.far = dist + 230;
      hud.update(state, state.setting, paused, true);
      if (!waiting) queueMicrotask(flush);
      waiting = state;
      frames++;
    },
  };
}
