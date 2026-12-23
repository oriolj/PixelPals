/** The silly creature: a front from one animal, a back from another, on wheels, paws or springs. */
import type { Block, Cell, Creature, CreatureKind, Part, Under } from '../contract.ts';

type Put = (block: Block, x: number, y: number, z: number) => void;
const SKIN: Record<CreatureKind, [body: Block, belly: Block]> = {
  dragon: ['green', 'yellow'], duck: ['yellow', 'white'], snail: ['pink', 'white'],
  bus: ['red', 'white'], whale: ['blue', 'white'], cat: ['orange', 'white'],
};
const fill = (put: Put, b: Block, x0: number, x1: number, y0: number, y1: number, z0: number, z1: number): void => {
  for (let x = x0; x <= x1; x++) for (let y = y0; y <= y1; y++) for (let z = z0; z <= z1; z++) put(b, x, y, z);
};
/** An eye on each side of the head. */
const eyes = (put: Put, x: number, y: number): void => { for (const z of [-2, 1]) { put('white', x, y, z); put('black', x + 1, y, z); } };

/** The first block on a spot stays, so details come before the big boxes. */
const FRONT: Record<CreatureKind, (put: Put) => void> = {
  dragon(put) {
    eyes(put, 3, 6);
    for (const z of [-2, 1]) put('yellow', 3, 7, z);
    fill(put, 'red', 5, 5, 4, 4, -1, 0);
    fill(put, 'green', 3, 5, 5, 6, -2, 1);
    fill(put, 'green', 3, 3, 2, 4, -1, 0);
  },
  duck(put) {
    eyes(put, 3, 5);
    fill(put, 'orange', 5, 6, 4, 4, -2, 1);
    fill(put, 'yellow', 3, 4, 4, 6, -2, 1);
    fill(put, 'white', 4, 4, 2, 3, -1, 0);
  },
  snail(put) {
    for (const z of [-2, 1]) { put('purple', 4, 5, z); put('black', 5, 6, z); put('white', 4, 6, z); }
    fill(put, 'red', 5, 5, 3, 3, -1, 0);
    fill(put, 'pink', 4, 5, 2, 4, -2, 1);
  },
  bus(put) {
    for (const z of [-2, 1]) put('lamp', 5, 2, z);
    fill(put, 'glass', 4, 4, 4, 5, -2, 1);
    fill(put, 'white', 5, 5, 2, 2, -1, 0);
    fill(put, 'red', 4, 4, 2, 3, -2, 1);
    fill(put, 'red', 3, 4, 6, 6, -2, 1);
  },
  whale(put) {
    eyes(put, 4, 3);
    fill(put, 'white', 4, 5, 2, 2, -2, 1);
    fill(put, 'blue', 4, 5, 3, 4, -2, 1);
    fill(put, 'blue', 4, 4, 5, 5, -1, 0);
    put('cloud', 4, 6, -1); put('cloud', 4, 6, 0); put('cloud', 4, 7, -2); put('cloud', 4, 7, 1);
  },
  cat(put) {
    eyes(put, 3, 5);
    for (const z of [-2, 1]) put('pink', 3, 7, z);
    fill(put, 'pink', 6, 6, 5, 5, -1, 0);
    fill(put, 'white', 5, 5, 4, 4, -2, 1);
    fill(put, 'orange', 3, 5, 4, 6, -2, 1);
  },
};
const BACK: Record<CreatureKind, (put: Put) => void> = {
  dragon(put) {
    fill(put, 'yellow', -5, -5, 4, 4, -1, 0); put('yellow', -7, 4, 0);
    fill(put, 'green', -6, -5, 3, 3, -1, 0); put('green', -7, 3, 0);
    for (const z of [-3, 2]) for (let x = -3; x <= -2; x++) { put('yellow', x, 4, z); put('green', x, 3, z); } // little wings
  },
  duck(put) {
    fill(put, 'yellow', -5, -5, 3, 4, -2, 1); fill(put, 'white', -6, -6, 4, 5, -1, 0);
    for (const z of [-3, 2]) fill(put, 'white', -3, -1, 3, 3, z, z);
  },
  snail(put) {
    for (let x = -7; x <= -3; x++) for (let y = 2; y <= 6; y++) {
      const ring = Math.max(Math.abs(x + 5), Math.abs(y - 4));
      if (ring === 2 && Math.abs(x + 5) === 2 && Math.abs(y - 4) === 2) continue;
      if (x < -4 || y > 3) fill(put, ring === 1 ? 'white' : 'purple', x, x, y, y, -1, 0);
    }
  },
  bus(put) {
    for (const z of [-2, 1]) put('orange', -5, 3, z);
    fill(put, 'glass', -5, -5, 4, 5, -2, 1); fill(put, 'red', -5, -5, 2, 3, -2, 1); fill(put, 'red', -5, -4, 6, 6, -2, 1);
    put('black', -6, 2, 0);
  },
  whale(put) {
    fill(put, 'blue', -5, -5, 3, 3, -1, 0); fill(put, 'blue', -6, -6, 4, 4, -1, 0);
    fill(put, 'blue', -7, -6, 5, 5, -3, -2); fill(put, 'blue', -7, -6, 5, 5, 1, 2);
  },
  cat(put) {
    for (let y = 3; y <= 7; y++) put(y % 2 ? 'orange' : 'white', -5, y, 0);
    put('orange', -6, 7, 0);
  },
};

export function designCreature(front: CreatureKind, back: CreatureKind, under: Under): Cell[] {
  const cells: Cell[] = [], taken = new Set<string>();
  const add = (part: Part, block: Block, x: number, y: number, z: number): void => {
    const key = `${x},${y},${z}`;
    if (taken.has(key)) return;
    taken.add(key);
    cells.push({ x, y, z, block, day: 0, part });
  };
  for (const x of [-3, 2]) for (const z of [-2, 1]) {
    if (under === 'wheels') for (const dx of [0, 1]) for (const y of [0, 1]) add('piece0', dx === y ? 'black' : 'white', x + dx - 1, y, z);
    if (under === 'paws') { add('piece0', 'white', x, 0, z); add('piece0', 'pink', x + 1, 0, z); add('piece0', 'white', x, 1, z); }
    if (under === 'springs') { add('piece0', 'yellow', x, 0, z); add('piece0', 'red', x, 1, z); add('piece0', 'yellow', x - 1, 0, z); }
  }
  // Two lamp hearts, and a golden rail behind the riders.
  for (const z of [-2, 1]) add('piece1', 'lamp', 0, 3, z);
  for (let z = -2; z <= 1; z++) add('piece1', 'yellow', -4, 4, z);
  FRONT[front]((b, x, y, z) => add('kid0', b, x, y, z));
  BACK[back]((b, x, y, z) => add('kid1', b, x, y, z));
  for (let x = -4; x <= 3; x++) for (let z = -2; z <= 1; z++) for (const y of [2, 3]) {
    const mine = x >= 0;
    add(mine ? 'kid0' : 'kid1', SKIN[mine ? front : back][y === 2 ? 1 : 0], x, y, z);
  }
  return cells.sort((a, b) => a.y - b.y);
}

/** Both children sit in front; then the grown-up, the wolf and a visitor. */
const SEATS = [{ x: 0, y: 4, z: 0 }, { x: 2.1, y: 4, z: -0.8 }, { x: 2.1, y: 4, z: 0.9 }, { x: -1.6, y: 4, z: -0.8 }, { x: -1.6, y: 4, z: 0.9 }];

export function newCreature(front: CreatureKind, back: CreatureKind, under: Under): Creature {
  const plan = designCreature(front, back, under);
  return {
    front, back, under, plan, built: plan.map(() => false), locked: [false, false, false],
    seats: SEATS.map((s) => ({ ...s })), x: 0, z: 0, heading: 0, speed: 0, bounce: 0, alive: false,
  };
}
