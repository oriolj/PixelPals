/**
 * What an avatar looks like: the few things that make somebody say "that's me". Plain data, so that it can come from
 * the camera (look/), from a seed, or from a test. Colours are '#rrggbb'. Nothing here says who somebody is, and it is
 * never stored: it lives as long as the player stands there.
 */
export interface Look {
  skin: string;
  hair: string;
  hairStyle: 'none' | 'short' | 'long' | 'curly';
  hat: 'none' | 'cap' | 'beanie';
  hatColor: string;
  glasses: boolean;
  /** In the hair's colour. */
  beard: 'none' | 'moustache' | 'beard';
  top: string;
  sleeves: 'short' | 'long';
  /** A dress or a skirt: the bottom's colour, over the legs. */
  skirt: boolean;
  bottom: string;
  trousers: 'short' | 'long';
  shoes: string;
  /** How wide the body is for its height: 0.85 slim, 1 usual, 1.25 broad. Kept mild on purpose: a likeness, not a joke. */
  build: number;
  /** A child: bigger head for the body. (Leg length is not here: the puppet measures it all the time.) */
  child: boolean;
}

export const PLAIN: Look = {
  skin: '#e8b48c', hair: '#5a3a26', hairStyle: 'short', hat: 'none', hatColor: '#d9483b', glasses: false, beard: 'none',
  top: '#3fa7ff', sleeves: 'short', skirt: false, bottom: '#34406b', trousers: 'long', shoes: '#f2f2f2', build: 1, child: false,
};

/** Somebody to be while the camera has not looked yet, and for keyboard players, bots and tests. */
export function randomLook(rng: () => number): Look {
  const pick = <T,>(...from: T[]): T => from[Math.floor(rng() * from.length)];
  const grownup = rng() < 0.4;
  return {
    skin: pick('#f6d3b8', '#eab891', '#d29a6c', '#a86f47', '#7b4b2e', '#54331f'),
    hair: pick('#2a1c16', '#5a3a26', '#8a5a33', '#d9a94e', '#b5532a', '#9b9ba3'),
    hairStyle: pick('short', 'short', 'long', 'curly'),
    hat: pick('none', 'none', 'cap', 'beanie'), hatColor: pick('#d9483b', '#2f7fd1', '#f2b632', '#3f9b6c', '#7a52b3'),
    glasses: rng() < 0.3, beard: grownup ? pick('none', 'beard', 'moustache') : 'none',
    top: pick('#ef6a5a', '#3f8fe0', '#f4c542', '#5bb97c', '#a06cd5', '#f5f1e8', '#f08fb4'), sleeves: pick('short', 'long'),
    skirt: rng() < 0.2, bottom: pick('#34406b', '#4a4a55', '#8b6b4a', '#c95d7b', '#2f6f73'), trousers: pick('long', 'short'),
    shoes: pick('#f2f2f2', '#e0483e', '#33353f', '#2f9e8f'), build: 0.9 + rng() * 0.3, child: !grownup,
  };
}
