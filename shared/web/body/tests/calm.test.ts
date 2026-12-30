import { expect, it } from 'vitest';
import { createRng } from '../../rng.ts';
import { JOINTS } from '../contract.ts';
import { Puppet } from '../puppet.ts';
import { scriptedBody } from '../scripted.ts';

type Move = Parameters<typeof scriptedBody>[0];
const FPS = 25;
/** Where the right hand is drawn at every answer, for a movement seen with a trembling tracker. */
function hand(move: (t: number) => Move, seconds: number, tremble: number) {
  const puppet = new Puppet(0, 1), rng = createRng(4), noise = () => (rng() + rng() + rng() - 1.5) * 2 * tremble;
  return Array.from({ length: seconds * FPS }, (_, i) => {
    const body = scriptedBody(move(i / FPS), 0, 1);
    for (const n of JOINTS) { body[n].x += noise(); body[n].y += noise(); }
    return { ...puppet.update(body, i / FPS)!.joints.rightHand };
  });
}
const steps = (path: { x: number; y: number }[]) => path.slice(1).map((p, i) => Math.hypot(p.x - path[i].x, p.y - path[i].y));
const mean = (v: number[]) => v.reduce((a, b) => a + b, 0) / v.length;

it('an arm that is held still does not vibrate', () => {
  const still = () => ({ right: { x: 0.7, y: 0.2 } }), raw = 0.0025; // of the picture: about a hundredth of a torso
  const shown = mean(steps(hand(still, 8, raw)).slice(FPS)), torso = 0.0025 / Math.abs(scriptedBody({}, 0, 1).leftHip.y - scriptedBody({}, 0, 1).leftShoulder.y);
  expect(shown).toBeLessThan(torso * 0.6);
});

it('a quick arm is not held back', () => {
  const at = 2, path = hand((t) => ({ right: t < at ? { x: 0.7, y: -0.6 } : { x: 0.2, y: 0.95 } }), 3, 0), end = path.at(-1)!, start = path[at * FPS - 1];
  const left = (i: number) => Math.hypot(path[i].x - end.x, path[i].y - end.y) / Math.hypot(start.x - end.x, start.y - end.y);
  expect(left(at * FPS)).toBeLessThan(0.02); // the very same answer
});

it('a slow arm is followed closely, without steps', () => {
  const move = (t: number): Move => { const a = -0.8 + t * 0.4; return { right: { x: Math.cos(a), y: Math.sin(a) } }; };
  const calm = hand(move, 4, 0), v = steps(calm).slice(FPS);
  expect(Math.max(...v) / mean(v)).toBeLessThan(1.5);
});
