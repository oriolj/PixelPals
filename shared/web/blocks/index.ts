/** The block kit (README.md). Import only this file: `import { kit } from '@shared/blocks/index.ts'`. */
import { createActor } from './actors.ts';
import type { Kit } from './contract.ts';
import { createCrumbs } from './crumbs.ts';
import { createJoinScene } from './join.ts';
import { createStage } from './stage.ts';
import { createSwarm } from './swarm.ts';
import { createWorld } from './world.ts';
import { createXRay } from './xray.ts';

export * from './contract.ts';
export { paceOf } from './actors.ts';

export const kit: Kit = {
  createStage, createWorld, createSwarm, createCrumbs, createJoinScene,
  createActor: (id) => createActor(id), // whoever the seat's player chose, see actors.ts
  createXRay: () => createXRay(),
  castFromUrl: () => 'own',
};
