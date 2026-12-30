/**
 * What an avatar looks like: the few things that make somebody say "that's me". Plain data, so that it can come from
 * the camera (look/), from a seed, or from a test. Colours are '#rrggbb'. Nothing here says who somebody is, and it is
 * never stored: it lives as long as the player stands there.
 */
export interface Look {
  skin: string;
  hair: string;
  /** `sides`: bald on top, short hair round the back and over the ears. */
  hairStyle: 'none' | 'sides' | 'short' | 'long' | 'curly';
  hat: 'none' | 'cap' | 'beanie';
  hatColor: string;
  glasses: boolean;
  frames: 'round' | 'square';
  /** `goatee`: round the mouth and on the chin only. */
  beard: 'none' | 'moustache' | 'goatee' | 'beard';
  /** Beards are often not the hair's colour, and a bald head has none. The eyebrows have this one too when there is no hair. */
  beardColor: string;
  top: string;
  /** `zip`: open or closed all the way down; `halfzip`: from a high collar to the chest; `shirt`: a collar and buttons. */
  topStyle: 'tee' | 'sweater' | 'halfzip' | 'zip' | 'hoodie' | 'shirt';
  /** Worn open over the top, which then shows down the middle: with a collar that stands up, or with a hood. The sleeves are its own. */
  over: 'none' | 'jacket' | 'hoodie';
  overColor: string;
  /** A tube of cloth round the neck, or a scarf. */
  neck: 'none' | 'buff' | 'scarf';
  neckColor: string;
  /** `up`: long ones pushed up to the elbows. */ sleeves: 'short' | 'long' | 'up';
  /** A dress or a skirt: the bottom's colour, over the legs. */
  skirt: boolean;
  bottom: string;
  trousers: 'short' | 'long';
  shoes: string;
  /** How wide the body is for its height: 0.85 slim, 1 usual, 1.25 broad. Kept mild on purpose: a likeness, not a joke. */
  build: number;
  /** Younger: a bigger, rounder head for the body, bigger eyes. (Leg length is not here: the puppet measures it all the time.) */
  age: Age;
}

/** Up to 6, 7 to 12, 13 to 17, older. Narrower ones cannot be told apart in a face: see docs/body-games.md. */
export const AGES = ['little', 'kid', 'teen', 'adult'] as const;
export type Age = (typeof AGES)[number];
export const isChild = (age?: Age) => age === 'little' || age === 'kid';

export const PLAIN: Look = {
  skin: '#e8b48c', hair: '#5a3a26', hairStyle: 'short', hat: 'none', hatColor: '#d9483b', glasses: false, frames: 'round',
  beard: 'none', beardColor: '#5a3a26', top: '#3fa7ff', topStyle: 'tee', over: 'none', overColor: '#34457a', neck: 'none', neckColor: '#7d828a', sleeves: 'short', skirt: false, bottom: '#34406b', trousers: 'long', shoes: '#f2f2f2', build: 1, age: 'adult',
};

/** Somebody to be while the camera has not looked yet, and for keyboard players, bots and tests. */
export function randomLook(rng: () => number): Look {
  const pick = <T,>(...from: T[]): T => from[Math.floor(rng() * from.length)];
  const age = pick(...AGES), grownup = age === 'adult', hair = pick('#2a1c16', '#5a3a26', '#8a5a33', '#d9a94e', '#b5532a', '#9b9ba3');
  return {
    skin: pick('#f6d3b8', '#eab891', '#d29a6c', '#a86f47', '#7b4b2e', '#54331f'),
    hair, beardColor: hair, hairStyle: grownup ? pick('short', 'long', 'curly', 'sides', 'none') : pick('short', 'short', 'long', 'curly'),
    hat: pick('none', 'none', 'cap', 'beanie'), hatColor: pick('#d9483b', '#2f7fd1', '#f2b632', '#3f9b6c', '#7a52b3'),
    glasses: rng() < 0.3, frames: pick('round', 'square'), beard: grownup ? pick('none', 'beard', 'goatee', 'moustache') : 'none',
    topStyle: pick('tee', 'tee', 'sweater', 'halfzip', 'zip', 'hoodie', 'shirt'), neck: pick('none', 'none', 'none', 'buff', 'scarf'), neckColor: pick('#d9483b', '#2f7fd1', '#f2b632', '#4a4a55'),
    top: pick('#ef6a5a', '#3f8fe0', '#f4c542', '#5bb97c', '#a06cd5', '#f5f1e8', '#f08fb4'), sleeves: pick('short', 'long', 'up'),
    over: pick('none', 'none', 'none', 'none', 'jacket', 'hoodie'), overColor: pick('#34457a', '#4a4a55', '#d9483b', '#2f6b45', '#7d828a'),
    skirt: rng() < 0.2, bottom: pick('#34406b', '#4a4a55', '#8b6b4a', '#c95d7b', '#2f6f73'), trousers: pick('long', 'short'),
    shoes: pick('#f2f2f2', '#e0483e', '#33353f', '#2f9e8f'), build: 0.9 + rng() * 0.3, age,
  };
}
