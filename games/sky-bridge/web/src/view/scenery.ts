/** What hangs in the air around the road: puffy clouds far below and little islands far behind. */
import * as THREE from 'three';
import type { BlockSwarm } from '@shared/blocks/contract.ts';
import { PARTY, type GameState } from '../contract.ts';
import { Batch, hash } from './paint.ts';

/** Round puffs on a common floor, the biggest near the middle, like the clouds of the kit's sky: x, y, z, width. */
const PUFFS = [[-0.42, 0, 0.05, 0.34], [-0.2, 0.06, -0.08, 0.5], [0.08, 0.11, 0, 0.62], [0.34, 0.03, 0.08, 0.44], [0.5, -0.02, -0.04, 0.26]];
/** The columns of a little island, from the middle out; the hem of the grass hangs over the soil. */
const PLUS = [[0, 0], [1, 0], [-1, 0], [0, 1], [0, -1]], CORNERS = [[1, 1], [-1, 1], [1, -1], [-1, -1]];

/** Written once per run: nothing here ever comes between the camera and the road. */
export class Scenery {
  private puffs: Batch;
  constructor(home: THREE.Object3D, s: GameState, blocks: BlockSwarm) {
    const { islands } = s.layout, end = islands[PARTY];
    this.puffs = new Batch(home, new THREE.SphereGeometry(0.5, 14, 9), 320, false, 0);
    this.puffs.mesh.castShadow = this.puffs.mesh.receiveShadow = false;
    this.puffs.begin();
    for (let i = 0, x = -30; x < end.x1 + 40; i++, x += 7.5) {
      const floor = (x > end.x0 - 45 ? Math.min(0, end.top) : 0) - 17 - hash(i, 2) * 8;
      const z = -34 + hash(i, 1) * 58, w = 8 + hash(i, 3) * 7, flip = hash(i, 8) < 0.5 ? -1 : 1;
      for (const [dx, dy, dz, d] of PUFFS) this.puffs.add('#ffffff', x + dx * w * flip, floor + dy * w, z + dz * w, d * w, d * w * 0.72, d * w * 0.85, 0, 0, 0, 0.12);
    }
    this.puffs.end();
    for (let i = 0, x = 6; x < end.x0 - 20; i++, x += 21 + hash(i, 4) * 12) {
      const z = -27 - hash(i, 5) * 16, y = -7 + hash(i, 6) * 6 + (x > islands[5].x0 ? 6 : 0), b = 1.3 + hash(i, 7) * 0.7;
      const layer = (block: 'grass' | 'dirt' | 'stone', columns: number[][], down: number): void => { for (const [cx, cz] of columns) blocks.add(block, x + cx * b, y - down * b, z + cz * b, b); };
      layer('grass', PLUS, 0);
      layer('grass', CORNERS.slice(i % 3), 0);
      layer('dirt', PLUS, 1);
      layer('stone', PLUS.slice(0, 1 + (i % 2)), 2);
      blocks.add('wood', x + b * 0.3, y + b * 0.5 + 0.4, z, 0.8);
      blocks.add('leaves', x + b * 0.3, y + b * 0.5 + 1.6, z, 1.9, 0, i, 0);
      blocks.add('leaves', x + b * 0.3 - 0.5, y + b * 0.5 + 2.5, z + 0.3, 1.2, 0, i + 1, 0);
    }
  }
  dispose(): void { this.puffs.dispose(); }
}
