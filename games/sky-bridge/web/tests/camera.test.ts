import { PerspectiveCamera, Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import { createSim } from '../src/sim/index.ts';
import { Camera } from '../src/view/camera.ts';
import { ALL, bot, masher, onlyA, type Player } from './simPlay.ts';

/** Share of the time somebody who walks is out of the picture, and the longest stretch in seconds. */
function outOfSight(player: Player, seed: number): { share: number; longest: number } {
  const s = createSim(seed, ALL), cam = new PerspectiveCamera(38, 16 / 9, 0.1, 400), camera = new Camera(), face = new Vector3(), p = new Vector3();
  let out = 0, all = 0, longest = 0;
  const since = [0, 0, 0];
  for (let i = 0; i < 60 * 60 * 9 && !s.state.done; i++) {
    s.step(player(s.state, ALL));
    if (i % 2) continue;
    const b = s.state.layout.bridges[4].routes[0].rows.at(-1)!;
    face.set(s.state.dragon.mode === 'asleep' ? b.x : s.state.cart.x + 8, 3, 6);
    camera.update(cam, s.state, face, 1 / 30, 0, 0);
    cam.updateMatrixWorld();
    [s.state.cart.grownup, ...s.state.kids].forEach((who, seat) => {
      const mode = seat ? s.state.kids[seat - 1 as 0 | 1].mode : s.state.cart.mode;
      if (mode !== 'walk') { since[seat] = 0; return; }
      p.set(who.x, who.y + 1, who.z).project(cam);
      const gone = Math.abs(p.x) > 0.97 || Math.abs(p.y) > 0.97;
      all++;
      since[seat] = gone ? since[seat] + 1 / 30 : 0;
      if (gone) out++;
      longest = Math.max(longest, since[seat]);
    });
  }
  return { share: out / all, longest };
}

describe('the camera', () => {
  it('holds all three players', () => {
    for (const [name, player] of [['bot', bot], ['A', onlyA], ['mash', masher(5)]] as const) for (const seed of [1, 7]) {
      const { share, longest } = outOfSight(player, seed);
      expect(share, `${name} ${seed}, longest ${longest.toFixed(1)} s`).toBeLessThan(0.002);
      expect(longest, `${name} ${seed}`).toBeLessThan(0.7);
    }
  }, 60000);
});
