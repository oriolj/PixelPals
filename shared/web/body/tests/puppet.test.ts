import { expect, it } from 'vitest';
import { JOINTS, type Body, type Joint, type JointName } from '../contract.ts';
import { HIPS, Puppet, TOY_LEGS } from '../puppet.ts';
import { scriptedBody, type Puppeteer } from '../scripted.ts';

const FPS = 25;
/** Plays a movement at the tracker's pace; returns every pose. */
function play(seconds: number, move: (t: number) => Puppeteer, change: (b: Body) => Body = (b) => b) {
  const puppet = new Puppet(1, 3);
  return Array.from({ length: seconds * FPS }, (_, i) => {
    const pose = puppet.update(change(scriptedBody(move(i / FPS), 1, 3)), i / FPS)!;
    return { ...pose, joints: structuredClone(pose.joints) };
  });
}
const jumps = (poses: { jumped: boolean }[]) => poses.filter((p) => p.jumped).length;
const hop = (t: number, from: number, high = 0.5, long = 0.45) => (t > from && t < from + long ? high * Math.sin(((t - from) / long) * Math.PI) : 0);
const eachJoint = (b: Body, change: (j: Joint, n: JointName) => Joint): Body => ({ ...b, ...Object.fromEntries(JOINTS.map((n) => [n, change(b[n], n)])) });
/** The same movement seen as a smaller person, further away. */
const small = (b: Body) => eachJoint(b, (j) => ({ ...j, x: 0.5 + (j.x - 0.5) * 0.5, y: 0.7 + (j.y - 0.7) * 0.5 }));

it('a child and an adult doing the same get the same pose', () => {
  const move = (t: number) => ({ right: { x: 0.6, y: 0.8 }, lift: hop(t, 1) });
  const big = play(2, move), little = play(2, move, small);
  big.forEach((p, i) => {
    expect(little[i].joints.rightHand.x).toBeCloseTo(p.joints.rightHand.x, 5);
    expect(little[i].joints.rightHand.y).toBeCloseTo(p.joints.rightHand.y, 5);
  });
  expect(jumps(little)).toBe(1);
});

it('one hop is one jump, and three are three', () => {
  expect(jumps(play(3, (t) => ({ lift: hop(t, 1) })))).toBe(1);
  expect(jumps(play(5, (t) => ({ lift: hop(t, 1) + hop(t, 2) + hop(t, 3) })))).toBe(3);
});

it('crouching and standing up, walking nearer and waving are not jumps', () => {
  expect(jumps(play(6, (t) => ({ lift: t > 1 && t < 4 ? -0.5 * Math.min(1, (t - 1) * 3, (4 - t) * 3) : 0 })))).toBe(0);
  expect(jumps(play(6, (t) => ({ lift: t * 0.12 })))).toBe(0);
  expect(jumps(play(4, (t) => ({ left: { x: Math.sin(t * 9), y: 1 }, step: Math.sin(t * 3) * 0.5 })))).toBe(0);
});

it('stands with feet on the ground, also when the legs cannot be seen', () => {
  const desk = (b: Body): Body => ({ ...b, ...Object.fromEntries((['leftHip', 'rightHip', 'leftKnee', 'rightKnee', 'leftFoot', 'rightFoot'] as const).map((n) => [n, { x: 0, y: 0, sure: 0.1 }])) });
  for (const poses of [play(2, () => ({})), play(2, () => ({}), desk)]) {
    const { joints } = poses.at(-1)!;
    expect(joints.leftFoot.y).toBeLessThan(0.1);
    expect(joints.leftHip.y).toBeCloseTo(HIPS * TOY_LEGS, 1);
  }
});

it('short legs stand on the ground too, and lift off it in a jump', () => {
  const short = (b: Body): Body => { const hip = b.leftHip.y; return eachJoint(b, (j, n) => (/Knee|Foot/.test(n) ? { ...j, y: hip + (j.y - hip) * 0.6 } : j)); };
  const poses = play(2, (t) => ({ lift: hop(t, 1) }), short);
  expect(poses[20].joints.leftFoot.y).toBeLessThan(0.05);
  expect(Math.max(...poses.map((p) => p.joints.leftFoot.y))).toBeGreaterThan(0.3);
});

it('a hand that is lost for a moment stays where it was', () => {
  const puppet = new Puppet(0, 1), up = scriptedBody({ right: { x: 0.2, y: 1 } }, 0, 1), blurred = { ...up, rightHand: { x: 0, y: 0, sure: 0.1 } };
  const high = puppet.update(up, 0)!.joints.rightHand.y;
  expect(puppet.update({ ...blurred }, 0.04)!.joints.rightHand.y).toBeCloseTo(high);
  for (let t = 0.3; t < 2; t += 0.04) puppet.update({ ...blurred }, t);
  expect(puppet.update({ ...blurred }, 2)!.joints.rightHand.y).toBeLessThan(high - 1);
});

it('somebody the camera lost is still there, but does not count', () => {
  const puppet = new Puppet(0, 1);
  expect(puppet.update(scriptedBody({}, 0, 1), 0)!.seen).toBe(true);
  expect(puppet.update(null, 0.1)!.seen).toBe(true);
  expect(puppet.update(null, 0.4)!.seen).toBe(false);
});

it('forgives a short loss, forgets a long one, and says a jump once', () => {
  const puppet = new Puppet(0, 1), body = scriptedBody({}, 0, 1);
  expect(puppet.update(body, 0)).not.toBeNull();
  expect(puppet.update(null, 0.5)).not.toBeNull();
  expect(puppet.update(null, 0.8)).toBeNull();
  puppet.update(body, 1);
  const up = scriptedBody({ lift: 0.5 }, 0, 1);
  expect(puppet.update(up, 1.1)!.jumped).toBe(true);
  expect(puppet.update(up, 1.12)!.jumped).toBe(false); // the same body again
});

it('hands up means both, above the head', () => {
  const up = { x: 0, y: 1 };
  expect(play(1, () => ({ left: up, right: up })).at(-1)!.handsUp).toBe(true);
  expect(play(1, () => ({ left: up })).at(-1)!.handsUp).toBe(false);
});
