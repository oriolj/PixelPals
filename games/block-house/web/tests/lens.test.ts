import * as THREE from 'three';
import { expect, it, vi } from 'vitest';
import { createFraming } from '@shared/blocks/framing.ts';
import { TICK, type GameState } from '../src/contract.ts';
import { Lens } from '../src/view/lens.ts';
import { ALL, bot, masher, play, type Player } from './simPlay.ts';

vi.setConfig({ testTimeout: 60_000 });

/** The kit's own camera over a whole run: who leaves the picture, and how fast it moves. */
function film(seed: number, player: Player) {
  const camera = new THREE.PerspectiveCamera(38, 16 / 9, 0.5, 500), frame = createFraming(camera), lens = new Lens();
  const p = new THREE.Vector3(), before = new THREE.Vector3();
  let fresh = true, edge = 0, fastest = 0, where = '';
  const sizes: number[] = [];
  const yard = (s: GameState) => s.phase === 'day' || s.phase === 'night' || s.phase === 'morning';
  play(seed, player, ALL, (s) => {
    if (!yard(s)) { fresh = true; return; }
    // The highest a piece ever hangs.
    const spots = lens.yard(s, { on: s.crane.aiming ? 1 : 0, x: s.crane.dock.x, y: 18, z: -5 }, 14, TICK, fresh);
    frame(spots, { yaw: 0, pitch: Lens.pitch, margin: Lens.margin, minDistance: Lens.nearest, maxDistance: 60, snap: fresh }, TICK);
    camera.updateMatrixWorld();
    if (!fresh) fastest = Math.max(fastest, camera.position.distanceTo(before) / TICK);
    before.copy(camera.position);
    fresh = false;
    for (const q of [s.grownup, ...s.kids]) for (const y of [0, 2.2]) for (const dx of [-0.4, 0.4]) {
      p.set(q.x + dx, q.y + y, q.z).project(camera);
      const e = Math.max(Math.abs(p.x), Math.abs(p.y));
      if (e > edge) { edge = e; where = `${s.phase}${s.round} ${s.time.toFixed(1)} at ${q.x.toFixed(1)},${q.z.toFixed(1)}`; }
    }
    if (!s.complete && !s.crane.aiming) for (const k of s.kids) {
      const top = p.set(k.x, 2.2, k.z).project(camera).y;
      sizes.push((top - p.set(k.x, 0, k.z).project(camera).y) / 2);
    }
  });
  sizes.sort((a, b) => a - b);
  return { edge, where, fastest, size: sizes[sizes.length >> 1] };
}

it('keeps every player in the picture, close and calm', () => {
  for (const player of [bot, masher(4), masher(9)]) for (const seed of [1, 7, 11]) {
    const shot = film(seed, player);
    if (process.env.SHOW) process.stderr.write(JSON.stringify(shot) + '\n');
    expect(shot.edge, shot.where).toBeLessThan(1);
    expect(shot.fastest).toBeLessThan(20);
    expect(shot.size).toBeGreaterThan(0.13);
  }
});
