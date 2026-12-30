/**
 * The bubble playground's rules. No three.js, no camera: poses in, events out. Nothing can be lost.
 *   hands and heads pop bubbles · a jump pops all of yours · a Wii Remote's A throws a star from the hand that holds it ·
 *   everybody with both arms up blows the giant bubble until it bursts ·
 *   a strongman's arms make a fountain of bubbles, a scarecrow's a shower that falls on the own head ·
 *   a head that swells (../../../base/gestures.ts) pops what it touches, and all of yours when it bursts
 */
import type { Point, Pose } from '../../../puppet.ts';
import { armsUp, headSize, IDLE, type Held } from '../../../base/gestures.ts';
import { createRng } from '../../../../rng.ts';

export const TICK = 1 / 60;
/** Between the middles of two lanes, in torsos. */
export const LANE = 4.2;
export const TOP = 5.2;
const HAND = 0.32;
/** The head is drawn round a point above the nose. */
const HEAD = { r: 0.48, up: 0.25 };
const PER_PLAYER = 4;
const GIANT_SECONDS = 2.5;
const MANY = 7; // bubbles in a fountain or a shower

export type Hand = 'leftHand' | 'rightHand';
export interface Bubble { id: number; lane: number; x: number; y: number; r: number; hue: number; age: number; sway: number; /** Up, torsos a second. */ vy: number }
export interface Star { id: number; lane: number; x: number; y: number; vx: number; vy: number; age: number }
export interface Player { pose: Pose | null; hands: Record<Hand, Point> | null; head: Point | null; wand: Hand | null; nextBubble: number; held: Readonly<Held> }
export type Event =
  | { type: 'pop'; x: number; y: number; r: number; hue: number; lane: number }
  | { type: 'jump' | 'arrive' | 'strong' | 'droop'; x: number; lane: number }
  | { type: 'star'; x: number; y: number; lane: number }
  | { type: 'boom'; x: number; y: number; lane: number }
  | { type: 'giant'; x: number; y: number };
export interface State { time: number; players: Player[]; bubbles: Bubble[]; stars: Star[]; giant: number }
/** `wand`: the hand that holds a Wii Remote; `fire`: its A was pressed since the last tick. */
export interface Input { pose: Pose | null; wand: Hand | null; fire: boolean; held?: Readonly<Held> }

export const laneX = (lane: number, lanes: number): number => (lane - (lanes - 1) / 2) * LANE;

const shoulders = ({ joints }: Pose): number => (joints.leftShoulder.y + joints.rightShoulder.y) / 2;

/** Distance from p to the way a hand went since the last tick: skeletons come 25 times a second, a fast hand jumps far. */
function distance(p: Point, a: Point, b: Point): number {
  const dx = b.x - a.x, dy = b.y - a.y, long = dx * dx + dy * dy;
  const t = long ? Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / long)) : 0;
  return Math.hypot(p.x - a.x - dx * t, p.y - a.y - dy * t);
}

export function createSim(lanes: number, seed: number) {
  const rng = createRng(seed), between = (a: number, b: number) => a + (b - a) * rng();
  let ids = 0;
  const state: State = {
    time: 0, giant: 0, bubbles: [], stars: [],
    players: Array.from({ length: lanes }, () => ({ pose: null, hands: null, head: null, wand: null, nextBubble: 0, held: IDLE })),
  };

  /** `calm`: before the game and in its menus. Everybody moves, nothing appears, nothing pops. */
  function step(inputs: readonly Input[], calm = false): Event[] {
    const events: Event[] = [], { players } = state;
    state.time += TICK;
    const pop = (b: Bubble) => { b.age = -1; events.push({ type: 'pop', x: b.x, y: b.y, r: b.r, hue: b.hue, lane: b.lane }); };

    players.forEach((p, lane) => {
      const { pose, wand, fire, held = IDLE } = inputs[lane], x0 = laneX(lane, lanes);
      if (pose && !p.pose) { events.push({ type: 'arrive', x: x0, lane }); p.nextBubble = state.time + 0.5; }
      p.pose = pose;
      p.wand = wand;
      p.held = held;
      if (!pose?.seen) { p.hands = p.head = null; return; }
      const place = (at: Point): Point => ({ x: x0 + at.x, y: at.y });
      const now = { leftHand: place(pose.joints.leftHand), rightHand: place(pose.joints.rightHand) }, before = p.hands ?? now;
      const head = place({ x: pose.joints.nose.x, y: pose.joints.nose.y + HEAD.up + HEAD.r * (Math.max(1, headSize(held)) - 1) }), headBefore = p.head ?? head;
      if (!calm) for (const b of state.bubbles) {
        if (b.age < 0.3) continue; // still growing: nobody pops what they cannot see yet
        if ((['leftHand', 'rightHand'] as const).some((h) => distance(b, before[h], now[h]) < b.r + HAND)) pop(b);
        else if (distance(b, headBefore, head) < b.r + HEAD.r * headSize(held)) pop(b);
        else if (pose.jumped && b.lane === lane) pop(b);
      }
      p.hands = now;
      p.head = head;
      if (held.done === 'again') {
        events.push({ type: 'boom', x: head.x, y: head.y, lane });
        for (const b of state.bubbles) if (b.lane === lane && b.age >= 0) pop(b);
      }
      if (calm) return;
      if (held.done === 'strong' || held.done === 'droop') {
        const up = held.done === 'strong';
        events.push({ type: held.done, x: x0, lane });
        for (let i = 0; i < MANY; i++) {
          const u = (i / (MANY - 1)) * 2 - 1;
          state.bubbles.push({ id: ++ids, lane, x: x0 + u * 1.5, y: up ? 0.7 - Math.abs(u) * 0.3 : shoulders(pose) + 1.5 - between(0, 0.3), r: between(0.16, 0.3), hue: rng(), age: 0, sway: between(0, 7), vy: up ? between(1.6, 2.4) : -between(0.9, 1.5) });
        }
      }
      if (pose.jumped) events.push({ type: 'jump', x: x0 + (pose.joints.leftFoot.x + pose.joints.rightFoot.x) / 2, lane });
      if (fire && wand) {
        const hand = now[wand], elbow = place(pose.joints[wand === 'leftHand' ? 'leftElbow' : 'rightElbow']);
        const dx = hand.x - elbow.x, dy = hand.y - elbow.y, far = Math.hypot(dx, dy);
        // A hand pointing at the camera has no direction in the picture: up, then.
        const [ux, uy] = far > 0.15 ? [dx / far, dy / far] : [0, 1];
        state.stars.push({ id: ++ids, lane, x: hand.x, y: hand.y, vx: ux * 8, vy: uy * 8, age: 0 });
        events.push({ type: 'star', x: hand.x, y: hand.y, lane });
      }
      if (state.time >= p.nextBubble && state.bubbles.filter((b) => b.lane === lane && b.age >= 0).length < PER_PLAYER) {
        p.nextBubble = state.time + between(0.5, 1.1);
        // beside and above the player's own shoulders: a hand or the head has to go there, somebody who stands still pops none
        const side = rng() < 0.5 ? -1 : 1, r = between(0.24, 0.42);
        state.bubbles.push({ id: ++ids, lane, x: x0 + side * (HEAD.r + r + between(0.2, 0.75)), y: shoulders(pose) + between(-0.35, 0.45), r, hue: rng(), age: 0, sway: between(0, 7), vy: 0.2 });
      }
    });
    if (calm) { state.giant = Math.max(0, state.giant - TICK); return events; }

    for (const b of state.bubbles) {
      if (b.age < 0) continue;
      b.age += TICK;
      b.y += b.vy * TICK;
      b.x += Math.sin(state.time * 1.7 + b.sway) * 0.25 * TICK;
    }
    for (const s of state.stars) {
      s.age += TICK;
      s.vy -= 3 * TICK;
      const from = { x: s.x, y: s.y };
      s.x += s.vx * TICK;
      s.y += s.vy * TICK;
      for (const b of state.bubbles) if (b.age >= 0.3 && distance(b, from, s) < b.r + 0.2) pop(b);
    }
    state.bubbles = state.bubbles.filter((b) => b.age >= 0 && players[b.lane].pose && b.y > 0.2 && b.y < shoulders(players[b.lane].pose!) + 1.65);
    state.stars = state.stars.filter((s) => s.age < 2.5 && s.y > 0);

    const here = players.filter((p) => p.pose?.seen);
    const all = here.length > 0 && here.every((p) => armsUp(p.pose!));
    state.giant = Math.max(0, Math.min(1, state.giant + (all ? 1 : -0.6) * (TICK / GIANT_SECONDS)));
    if (state.giant >= 1) {
      state.giant = 0;
      events.push({ type: 'giant', x: 0, y: TOP - 0.6 });
      for (const b of state.bubbles) pop(b);
      state.bubbles = [];
    }
    return events;
  }
  return { state, step };
}

/**
 * Whose is a Wii Remote? The person who holds it raises that hand and presses A.
 * Returns the lane and hand held highest, among the lanes without a remote. It must be above the shoulder,
 * unless only one person can be meant.
 */
export function whoRaised(poses: readonly (Pose | null)[], taken: readonly boolean[]): { lane: number; hand: Hand } | null {
  let best = null as { lane: number; hand: Hand; up: number } | null;
  poses.forEach((pose, lane) => {
    if (!pose || taken[lane]) return;
    for (const hand of ['leftHand', 'rightHand'] as const) {
      const up = pose.joints[hand].y - pose.joints[hand === 'leftHand' ? 'leftShoulder' : 'rightShoulder'].y;
      if (!best || up > best.up) best = { lane, hand, up };
    }
  });
  const alone = poses.filter((pose, lane) => pose && !taken[lane]).length === 1;
  return best && (alone || best.up > 0) ? { lane: best.lane, hand: best.hand } : null;
}
