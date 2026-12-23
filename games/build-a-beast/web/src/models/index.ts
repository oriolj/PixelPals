/** The twelve figures, as pure data. See MODEL SPACE in ../contract.ts. */
import type { Model, ModelId } from '../contract.ts';
import { cat, duck, penguin, snail } from './small.ts';
import { digger, elephant, rocket, whale } from './medium.ts';
import { dinosaur, dragon, giraffe, octopus } from './large.ts';

export const MODELS: Record<ModelId, Model> = {
  cat: cat(), snail: snail(), duck: duck(), penguin: penguin(),
  whale: whale(), rocket: rocket(), digger: digger(), elephant: elephant(),
  dragon: dragon(), dinosaur: dinosaur(), octopus: octopus(), giraffe: giraffe(),
};
