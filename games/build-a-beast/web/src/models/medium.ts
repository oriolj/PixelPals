/** Size 1: whale, rocket, digger, elephant (100-165 blocks). */
import type { Model } from '../contract.ts';
import { Builder } from './builder.ts';

export function whale(): Model {
  const b = new Builder();
  b.box([-2, 2], 0, [-1, 3], 'white', 'xz').box([-3, 3], [1, 3], [-2, 4], 'blue', 'xz').box([-2, 2], 4, [-1, 3], 'blue', 'xz')
    .paint([-3, 3], 1, [-2, 4], 'white').paint([-1, 1], 2, 4, 'white')
    .paintPair(2, 3, 4, 'black').paintPair(3, 3, 3, 'white');
  b.part('finL', 'armL', [-3.5, 2, 1]).box([-5, -4], 1, [0, 1], 'blue');
  b.part('finR', 'armR', [3.5, 2, 1]).box([4, 5], 1, [0, 1], 'blue');
  b.part('tail', 'tail', [0, 3, -2.5], true).box([-1, 1], [2, 3], -3, 'blue').box(0, [3, 4], -4, 'blue').box(0, [4, 5], -5, 'blue')
    .box([-1, 1], 6, [-6, -5], 'blue').pair([2, 3], 7, [-6, -5], 'blue').pair(2, 6, [-6, -5], 'blue');
  b.part('spout', 'flame', [0, 5, 2], true).box(0, [5, 6], 2, 'diamond').box([-1, 1], 7, 2, 'diamond').box(0, 7, [1, 3], 'diamond')
    .pair(2, [6, 7], 2, 'white');
  return b.build({
    id: 'whale', size: 1, gait: 'float', trick: 'water', mouth: [0, 8.2, 2],
    riders: [[0, 5, -1], [-2, 5, 0.4], [2, 5, 0.4]],
  });
}

export function rocket(): Model {
  const b = new Builder();
  b.box([-2, 2], [2, 7], [-2, 2], 'white', 'xz').box([-1, 1], 1, [-1, 1], 'black').paint([-2, 2], 2, [-2, 2], 'red');
  // the face looks out of a big round window
  b.paint([-1, 1], [3, 7], 2, 'blue').paintPair(2, [4, 6], 1, 'blue').paint([-1, 1], [4, 6], 2, 'diamond').paintPair(1, 6, 2, 'white').paintPair(1, 5, 2, 'black').paint(0, 4, 2, 'red')
    .paintPair(2, 5, 0, 'blue').paintPair(2, 5, -1, 'blue').paint([-1, 1], 5, -2, 'blue');
  b.box([-1, 1], [1, 4], -3, 'red').box(0, 0, -3, 'red'); // the back seat
  b.part('flame', 'flame', [0, 1, 0]).box([-1, 1], 0, [-1, 1], 'orange').paint(0, 0, [-1, 1], 'yellow').paint([-1, 1], 0, 0, 'yellow');
  b.part('nose', 'none', [0, 8, 0], true).box([-2, 2], 8, [-2, 2], 'red', 'xz').box([-1, 1], [9, 10], [-1, 1], 'red').box(0, 11, 0, 'yellow');
  for (const [name, s] of [['boosterL', -1], ['boosterR', 1]] as const) {
    b.part(name, 'none', [s * 3, 2, 0], true);
    for (const x of [s * 3, s * 4]) b.box(x, [0, 3], [-1, 0], 'red').paint(x, 0, [-1, 0], 'orange').paint(x, 3, [-1, 0], 'blue');
  }
  return b.build({
    id: 'rocket', size: 1, gait: 'fly', trick: 'stars', mouth: [0, 4.5, 3.5],
    riders: [[0, 5, -3], [-3.5, 4, -0.5], [3.5, 4, -0.5]],
  });
}

export function digger(): Model {
  const b = new Builder();
  b.box([-2, 2], [2, 3], [-4, 2], 'yellow').box([-2, 2], 1, -3, 'black').box([-2, 2], 1, 1, 'black')
    .paint([-2, 2], 2, 2, 'orange').paintPair(2, 3, 2, 'white').paint([-1, 1], 2, 2, 'red').paint([-1, 1], [2, 3], -4, 'black');
  for (const [name, x] of [['L', -3], ['R', 3]] as const) for (const [end, z] of [['Back', -3], ['Front', 1]] as const) {
    b.part(`wheel${end}${name}`, 'spin', [x, 1.5, z]).box(x, [0, 2], [z - 1, z + 1], 'black').paint(x, 1, z, 'white');
  }
  b.part('cab', 'none', [-1, 4, 0.5], true).box([-2, 0], [4, 6], [0, 1], 'yellow').box([-2, 0], 7, [0, 1], 'orange')
    .paint([-2, 0], [5, 6], 0, 'diamond').paint(-1, [5, 6], 1, 'diamond');
  for (const x of [-2, 0]) b.paint(x, 6, 1, 'white').paint(x, 5, 1, 'black');
  b.part('arm', 'scoop', [2, 4, 0], true).box(2, [4, 6], 0, 'orange').box(2, 6, [1, 3], 'orange').box(2, [4, 6], 4, 'orange')
    .box([1, 3], 3, [4, 5], 'stone').box([1, 3], 2, 5, 'stone').box(1, 2, 6, 'white').box(3, 2, 6, 'white');
  return b.build({
    id: 'digger', size: 1, gait: 'roll', trick: 'mud', mouth: [2, 4, 6],
    riders: [[-1, 8, 0.5], [-1, 4, -3], [1, 4, -3]],
  });
}

export function elephant(): Model {
  const b = new Builder();
  b.box([-2, 2], [2, 4], [-3, 2], 'stone', 'xz').paint([-2, 2], [3, 4], [-1, 0], 'red').paint([-2, 2], 2, [-1, 0], 'gold');
  b.box(0, [2, 3], -4, 'stone');
  b.part('legsA', 'legA', [0, 2, 0]).box([-2, -1], [0, 1], 1, 'stone').box([1, 2], [0, 1], -2, 'stone').paint([-2, 2], 0, [-2, 1], 'white');
  b.part('legsB', 'legB', [0, 2, 0]).box([1, 2], [0, 1], 1, 'stone').box([-2, -1], [0, 1], -2, 'stone').paint([-2, 2], 0, [-2, 1], 'white');
  b.part('head', 'head', [0, 4, 2.5]).box([-2, 2], [3, 6], [2, 4], 'stone')
    .paintPair(2, 5, 4, 'white').paintPair(1, 5, 4, 'black').pair(1, 3, 5, 'white');
  b.part('trunk', 'scoop', [0, 4.5, 4.5]).box(0, [1, 4], 5, 'stone').box(0, 1, 6, 'stone').box(0, 2, 6, 'pink');
  b.part('earL', 'wingL', [-2.5, 5, 3], true).box([-4, -3], [3, 6], 3, 'pink').box(-5, [4, 6], 3, 'stone').box([-4, -3], 7, 3, 'stone');
  b.part('earR', 'wingR', [2.5, 5, 3], true).box([3, 4], [3, 6], 3, 'pink').box(5, [4, 6], 3, 'stone').box([3, 4], 7, 3, 'stone');
  return b.build({
    id: 'elephant', size: 1, gait: 'walk', trick: 'water', mouth: [0, 3, 7],
    riders: [[0, 7, 2.5], [-1, 5, 0], [1, 5, 0]],
  });
}
