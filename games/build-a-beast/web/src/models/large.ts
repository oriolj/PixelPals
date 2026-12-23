/** Size 2: dragon, dinosaur, octopus, giraffe (165-250 blocks). */
import type { Model } from '../contract.ts';
import { Builder } from './builder.ts';

export function dragon(): Model {
  const b = new Builder();
  b.box([-2, 2], [2, 4], [-3, 2], 'red', 'xz').paint([-1, 1], [2, 4], 2, 'yellow').box([-1, 1], [5, 6], [1, 2], 'red').paint(0, [5, 6], 2, 'yellow');
  for (const [name, x, z] of [['legsA', -2, 1], ['legsA', 2, -2], ['legsB', 2, 1], ['legsB', -2, -2]] as const) {
    b.part(name, name === 'legsA' ? 'legA' : 'legB', [0, 2, 0]).box(x, [0, 1], z, 'red').box(x, 0, z + 1, 'yellow');
  }
  b.part('tail', 'tail', [0, 3, -3.5]).box([-1, 1], [2, 3], -4, 'red').box(0, [2, 3], -5, 'red').box(0, [3, 4], -6, 'red').box(0, [4, 5], -7, 'red')
    .box([-1, 1], 6, -7, 'yellow').box(0, 7, -7, 'yellow');
  b.part('jaw', 'head', [0, 6, 1.5]).box([-1, 1], 7, [1, 5], 'red').box([-1, 1], 7, 5, 'white').box(0, 7, 5, 'red').pair(2, 7, [1, 2], 'red');
  b.part('head', 'head', [0, 6, 1.5], true).box([-2, 2], [8, 9], [1, 2], 'red').paintPair(1, 9, 2, 'black').paintPair(2, 9, 2, 'white')
    .box([-1, 1], 8, [3, 5], 'red').paintPair(1, 8, 5, 'orange').pair(2, [10, 11], 1, 'yellow');
  for (const [name, s] of [['wingL', -1], ['wingR', 1]] as const) {
    b.part(name, name, [s * 2.5, 4.5, -1], true);
    b.box(s * 3, [4, 6], -1, 'orange').box(s * 4, [5, 7], -1, 'orange').box(s * 5, [5, 8], -1, 'orange').box(s * 6, [6, 9], -1, 'orange');
    b.paint(s * 3, 6, -1, 'purple').paint(s * 4, 7, -1, 'purple').paint(s * 5, 8, -1, 'purple').paint(s * 6, 9, -1, 'purple');
  }
  return b.build({
    id: 'dragon', size: 2, gait: 'fly', trick: 'fire', mouth: [0, 8, 6.2],
    riders: [[0, 5, -2.8], [-1, 5, -1], [1, 5, -1]],
  });
}

export function dinosaur(): Model {
  const b = new Builder();
  b.box([-2, 2], [3, 6], [-2, 1], 'green', 'xz').paint([-1, 1], [3, 6], 1, 'yellow').box([-1, 1], [3, 5], -3, 'green');
  for (const [name, s] of [['legL', -1], ['legR', 1]] as const) {
    b.part(name, s < 0 ? 'legA' : 'legB', [s * 2, 3, 0]);
    for (const x of [s, s * 2]) b.box(x, [1, 2], [-1, 0], 'green').box(x, 0, [-1, 1], 'green').box(x, 0, 2, 'white');
  }
  b.part('armL', 'armL', [-2, 5, 1.5]).box(-2, 5, [2, 3], 'green').box(-2, 4, 3, 'white');
  b.part('armR', 'armR', [2, 5, 1.5]).box(2, 5, [2, 3], 'green').box(2, 4, 3, 'white');
  b.part('jaw', 'head', [0, 7, 0]).box([-2, 2], 7, [0, 4], 'green').box([-2, 2], 8, [0, 4], 'green').paint([-2, 2], 8, [2, 4], 'white').paintPair(2, 8, 3, 'red').paintPair(1, 8, 4, 'red');
  b.part('skull', 'head', [0, 7, 0], true).box([-2, 2], 9, [0, 4], 'green').cut(-2, 9, 4).cut(2, 9, 4).box([-2, 2], 10, [0, 1], 'green')
    .paintPair(1, 10, 1, 'black').paintPair(2, 10, 1, 'white').paint(0, 10, [0, 1], 'purple');
  b.part('tail', 'tail', [0, 4, -3.5], true).box([-1, 1], [2, 4], -4, 'green').box([-1, 1], [2, 3], -5, 'green').box([-1, 1], [2, 3], -6, 'green').box(0, [3, 5], -7, 'green')
    .box(0, 5, -4, 'purple').box(0, 4, [-6, -5], 'purple');
  b.part('spikes', 'none', [0, 7, -1], true).box(0, 7, [-2, -1], 'purple').box(0, 8, -1, 'purple').box(0, [6, 7], -3, 'purple');
  return b.build({
    id: 'dinosaur', size: 2, gait: 'walk', trick: 'fire', mouth: [0, 8.5, 5.5],
    riders: [[0, 11, 0.5], [-2, 7, -1], [2, 7, -1]],
  });
}

export function octopus(): Model {
  const b = new Builder();
  b.box([-2, 2], 1, [-2, 2], 'purple').box([-3, 3], [2, 6], [-3, 3], 'purple', 'xz')
    .paintPair([1, 2], [4, 5], 3, 'white').paintPair(1, 4, 3, 'black').paint([-1, 1], 2, 3, 'red').paintPair(2, 3, 3, 'red');
  b.part('top', 'none', [0, 7, 0], true).box([-2, 2], 7, [-2, 2], 'purple', 'xz').paint(-1, 7, -1, 'pink').paint(1, 7, 1, 'pink');
  let i = 0;
  for (const s of [-1, 1]) for (const z of [-1, 1]) {
    b.part(`leg${i}`, i % 3 ? 'legB' : 'legA', [s * 2, 1.5, z * 2.5]); i++;
    b.box(s * 2, [0, 1], z * 3, 'purple').box(s * 2, 0, z * 4, 'purple').box(s * 3, 0, z * 4, 'purple').box(s * 3, 0, z * 5, 'purple').box(s * 3, 1, z * 5, 'pink');
  }
  for (const s of [-1, 1]) {
    b.part(s < 0 ? 'legL' : 'legR', s < 0 ? 'legB' : 'legA', [s * 3, 1.5, 0]).box(s * 3, [0, 1], 0, 'purple').box(s * 4, 0, 0, 'purple').box(s * 5, 0, 0, 'purple').box(s * 5, 1, 0, 'pink');
    b.part(s < 0 ? 'armL' : 'armR', s < 0 ? 'armL' : 'armR', [s * 3.5, 3.5, 0], true)
      .box(s * 4, 3, 0, 'purple').box(s * 5, 3, 0, 'purple').box(s * 5, 4, 0, 'purple').box(s * 6, [4, 6], 0, 'purple').box(s * 5, 7, 0, 'pink').box(s * 6, 7, 0, 'pink');
  }
  return b.build({
    id: 'octopus', size: 2, gait: 'float', trick: 'bubbles', mouth: [0, 2.5, 4],
    riders: [[0, 8, -1.5], [-1.5, 8, 0.5], [1.5, 8, 0.5]],
  });
}

export function giraffe(): Model {
  const b = new Builder();
  b.box([-2, 2], [3, 5], [-4, 3], 'yellow', 'xz').box([-1, 1], [6, 9], [2, 3], 'yellow').box(0, [6, 10], 1, 'wood');
  b.paintPair(2, [4, 5], [-3, -2], 'orange').paintPair(2, [3, 4], 0, 'orange').paintPair(2, 5, [1, 2], 'orange').paint([-1, 0], [4, 5], 3, 'orange').paint(1, 3, 3, 'orange')
    .paint(1, [6, 7], [2, 3], 'orange').paint(-1, [8, 9], [2, 3], 'orange').paint([-1, 1], [4, 5], -4, 'orange');
  for (const [name, x, z] of [['legsA', -2, 1], ['legsA', 2, -3], ['legsB', 2, 1], ['legsB', -2, -3]] as const) {
    b.part(name, name === 'legsA' ? 'legA' : 'legB', [0, 3, 0]).box(x, [0, 2], [z, z + 1], 'yellow').paint(x, 0, [z, z + 1], 'wood');
  }
  b.part('head', 'head', [0, 10, 2.5], true).box([-1, 1], [10, 11], [2, 3], 'yellow').box([-1, 1], 10, [4, 5], 'white').paintPair(1, 10, 5, 'pink')
    .paintPair(1, 11, 3, 'black').pair(2, 11, 3, 'white').pair([2, 3], 11, 2, 'orange').pair(1, 12, 2, 'wood');
  b.part('saddle', 'none', [0, 6, -2], true).box([-2, 2], 6, [-3, -1], 'red').paint([-2, 2], 6, -2, 'blue');
  b.part('tail', 'tail', [0, 5.5, -4.5], true).box(0, [3, 5], -5, 'yellow').box(0, [1, 2], -5, 'wood');
  return b.build({
    id: 'giraffe', size: 2, gait: 'walk', trick: 'hearts', mouth: [0, 10.5, 6.2],
    riders: [[0, 7, -3], [-1.5, 7, -1], [1.5, 7, -1]],
  });
}
