/** Size 0: cat, snail, duck, penguin (60-100 blocks). */
import type { Model } from '../contract.ts';
import { Builder } from './builder.ts';

export function cat(): Model {
  const b = new Builder();
  b.box([-1, 1], [1, 2], [-3, 0], 'orange').paint([-1, 1], 2, -1, 'yellow').paint([-1, 1], 2, -3, 'yellow');
  b.part('legsA', 'legA', [0, 1, -1]).box(-1, 0, 0, 'white').box(1, 0, -3, 'white');
  b.part('legsB', 'legB', [0, 1, -1]).box(1, 0, 0, 'white').box(-1, 0, -3, 'white');
  b.part('face', 'head', [0, 2, 1]).box([-2, 2], [2, 4], [1, 3], 'orange')
    .paint([-1, 1], 2, 3, 'white').paint([-1, 1], 3, 3, 'white').paint(0, 3, 3, 'pink')
    .paintPair(1, 4, 3, 'black').paintPair(2, 4, 3, 'white'); // the eyes go on in the piece above
  b.part('ears', 'head', [0, 2, 1], true).box([-2, 2], 5, [1, 3], 'orange').paint(0, 5, [1, 3], 'yellow').paintPair([1, 2], 5, 3, 'white')
    .pair(2, 6, 2, 'orange').pair(2, 7, 2, 'orange').pair(2, 6, 3, 'pink');
  b.part('tail', 'tail', [0, 2.5, -3.5], true).box(0, 2, [-5, -4], 'orange').box(0, [3, 6], -5, 'orange')
    .paint(0, 4, -5, 'yellow').paint(0, 6, -5, 'white');
  return b.build({
    id: 'cat', size: 0, gait: 'walk', trick: 'confetti', mouth: [0, 2.8, 4],
    riders: [[0, 6, 2], [-1, 3, -1.5], [1, 3, -1.5]],
  });
}

export function snail(): Model {
  const b = new Builder();
  b.box([-1, 1], 0, [-3, 4], 'yellow').box(0, 0, -4, 'yellow');
  b.part('shell', 'none', [0, 1, -1]).box([-1, 1], [1, 3], [-3, 1], 'purple').cut([-1, 1], 1, -3).cut([-1, 1], 1, 1);
  b.part('shellTop', 'none', [0, 4, -1], true).box([-1, 1], 4, [-3, 1], 'purple').box([-1, 1], 5, [-2, 0], 'purple');
  for (const x of [-1, 1]) { // the swirl
    b.paint(x, 3, [-1, 0], 'pink').paint(x, 2, [-2, 0], 'pink').paint(x, 3, -2, 'pink').paint(x, 4, [-2, 0], 'pink').paint(x, 3, -1, 'red');
  }
  b.part('head', 'head', [0, 1, 3.5], true).box([-1, 1], [1, 2], [3, 4], 'yellow').paint(0, 1, 4, 'red')
    .paintPair(1, 1, 4, 'pink').pair(1, 3, 4, 'yellow').pair(1, 4, 4, 'black').pair(1, 5, 4, 'white').pair(2, 4, 4, 'white');
  return b.build({
    id: 'snail', size: 0, gait: 'slide', trick: 'bubbles', mouth: [0, 1.6, 5],
    riders: [[0, 6, -2], [-1, 6, 0], [1, 6, 0]],
  });
}

export function duck(): Model {
  const b = new Builder();
  b.box([-2, 2], [1, 2], [-2, 2], 'yellow', 'xz').box([-1, 1], 3, [-2, 2], 'yellow');
  b.part('tail', 'tail', [0, 2.5, -2.5], true).box([-1, 1], [2, 3], -3, 'yellow').box(0, [3, 4], -4, 'yellow').paint(0, 4, -4, 'white');
  b.part('footL', 'legA', [-1, 1, 0]).box(-1, 0, [0, 1], 'orange');
  b.part('footR', 'legB', [1, 1, 0]).box(1, 0, [0, 1], 'orange');
  b.part('wingL', 'wingL', [-2.5, 3, 0]).box(-3, 2, [-2, 0], 'white').box(-3, 3, [-2, 0], 'white');
  b.part('wingR', 'wingR', [2.5, 3, 0]).box(3, 2, [-2, 0], 'white').box(3, 3, [-2, 0], 'white');
  b.part('head', 'head', [0, 4, 1], true).box([-1, 1], [4, 6], [0, 2], 'yellow').paintPair(1, 6, 2, 'black').paintPair(1, 6, 1, 'white').box([-1, 1], 5, 3, 'orange').box(0, 5, 4, 'orange');
  return b.build({
    id: 'duck', size: 0, gait: 'walk', trick: 'hearts', mouth: [0, 5.5, 5],
    riders: [[0, 7, 1], [-1, 4, -2], [1, 4, -2]],
  });
}

export function penguin(): Model {
  const b = new Builder();
  b.box([-2, 2], [1, 3], [-1, 1], 'black', 'xz').paint([-1, 1], [1, 3], 1, 'white');
  b.part('footL', 'legA', [-1, 1, 0]).box(-1, 0, [0, 2], 'orange');
  b.part('footR', 'legB', [1, 1, 0]).box(1, 0, [0, 2], 'orange');
  b.part('flipperL', 'wingL', [-2.5, 4, 0]).box(-3, [1, 3], 0, 'black');
  b.part('flipperR', 'wingR', [2.5, 4, 0]).box(3, [1, 3], 0, 'black');
  b.part('head', 'head', [0, 4, 0]).box([-2, 2], [4, 6], [-1, 1], 'black').paint([-2, 2], [4, 6], 1, 'white')
    .paintPair(1, 6, 1, 'black').box([-1, 1], 5, 2, 'orange');
  b.part('hat', 'head', [0, 4, 0], true).box([-2, 2], 7, [-1, 1], 'red').box(0, 8, 0, 'white');
  b.part('backpack', 'none', [0, 2, -2], true).box([-1, 1], [2, 4], -2, 'blue').paint(0, 3, -2, 'yellow');
  return b.build({
    id: 'penguin', size: 0, gait: 'hop', trick: 'snow', mouth: [0, 5.5, 3],
    riders: [[0, 5, -2], [-1.5, 8, 0], [1.5, 8, 0]],
  });
}
