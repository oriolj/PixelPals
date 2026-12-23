/** The wild ride: curves that throw the cart outward, forks, gems on both walls, bouncy mushrooms. */
import { createRng, shuffled } from '@shared/rng.ts';
import {
  KIDS, MINERALS, TICK, type GameState, type KidIndex, type Ride, type RideFork, type RideGem, type RideSegment, type RideThing, type SeatInput, type Zone,
} from '../contract.ts';
import { T } from './tuning.ts';
import { clamp, toward, type Emit } from './util.ts';

/** Where each stretch of scenery begins; the first three come after a fork. */
const FORKS = [125, 270, 415];
const SKY = 560;

export function createRide(seed: number): Ride {
  const rng = createRng(seed ^ 0x71de);
  const [a, b] = shuffled<Zone>(['mushrooms', 'lake'], rng);
  const [c, d] = shuffled<Zone>(['crystals', 'kingdom'], rng);
  // The last fork offers what the first two did not show; which that is, is known when they are taken.
  const forks: RideFork[] = [
    { s: FORKS[0], left: a, right: b, chosen: 0 }, { s: FORKS[1], left: c, right: d, chosen: 0 }, { s: FORKS[2], left: b, right: d, chosen: 0 },
  ];
  const segments: RideSegment[] = [];
  let turn = rng() < 0.5 ? 1 : -1;
  for (let s = 0; s < T.ride.length;) {
    const stop = [...FORKS, SKY, T.ride.length].find((e) => e > s)!;
    const length = Math.min(20 + Math.floor(rng() * 14), stop - s);
    const rest = stop - s - length < 12 ? stop - s : length;
    const straight = s === 0 || stop - s === rest && stop !== T.ride.length; // calm just before a fork
    turn = -turn;
    segments.push({
      s, length: rest, zone: 'burrow', curve: straight ? 0 : turn * (0.018 + rng() * 0.02),
      slope: s === 0 ? 0 : s >= SKY ? -0.1 - rng() * 0.12 : (rng() < 0.55 ? -1 : 1) * (0.08 + rng() * 0.14),
    });
    s += rest;
  }
  const ride: Ride = {
    length: T.ride.length, s: 0, speed: 4, x: 0, vx: 0, lean: 0, tilt: 0, hop: 0, segments, forks, gems: [], things: [], reach: [0, 0],
  };
  paint(ride);
  layOut(ride, rng);
  return ride;
}

/** Give every segment the scenery of the fork before it (the left one while nobody has chosen). */
function paint(ride: Ride): void {
  for (const seg of ride.segments) {
    const fork = ride.forks.findLast((f) => f.s <= seg.s);
    seg.zone = seg.s >= SKY ? 'sky' : fork ? (fork.chosen > 0 ? fork.right : fork.left) : 'burrow';
  }
}

function layOut(ride: Ride, rng: () => number): void {
  const gems: RideGem[] = [], things: RideThing[] = [];
  let id = 0;
  for (let s = T.ride.firstGem; s < ride.length - 14;) { // little runs with a rest between them
    const run = 2 + Math.floor(rng() * 3), h = 0.8 + rng();
    for (let i = 0; i < run && s < ride.length - 14; i++, s += 10) {
      const gem = MINERALS[Math.floor(rng() * MINERALS.length)];
      for (const kid of KIDS) gems.push({ id: id++, s, kid, gem, h: clamp(h + i * 0.3, 0.6, 2.4), state: 'ahead', at: -1 });
    }
    s += 14;
  }
  for (let s = 20; s < ride.length - 20; s += 5) {
    if (ride.forks.some((f) => Math.abs(f.s - s) < 14)) continue;
    if (rng() < 0.2) { things.push({ id: id++, type: 'bumper', s, x: rng() < 0.5 ? -0.55 : 0.55, hit: -1 }); s += 10; continue; }
    if (rng() < 0.6) { // a line of stars that drifts across the track
      let x = rng() * 1.2 - 0.6;
      const drift = (rng() - 0.5) * 0.3;
      for (let i = 0; i < 4; i++, s += 4) { things.push({ id: id++, type: 'star', s, x, hit: -1 }); x = clamp(x + drift, -0.75, 0.75); }
    }
  }
  ride.gems = gems;
  ride.things = things.filter((t) => t.s < ride.length - 8);
}

export interface RideMemory { vh: number; cooldown: [number, number]; held: [number, number]; segment: number }
export const createRideMemory = (): RideMemory => ({ vh: 0, cooldown: [0, 0], held: [0, 0], segment: 0 });
export const segmentAt = (ride: Ride, s: number): RideSegment => ride.segments.findLast((g) => g.s <= s) ?? ride.segments[0];

/** Returns true at the end of the line. */
export function stepRide(s: GameState, m: RideMemory, inputs: readonly SeatInput[], emit: Emit): boolean {
  const ride = s.ride, R = T.ride;
  const seg = segmentAt(ride, ride.s);
  ride.lean = toward(ride.lean, inputs[0].x, 7 * TICK);
  const push = ride.lean * R.steer - seg.curve * ride.speed * R.force * 1.6 - ride.vx * R.drag;
  if (ride.hop <= 0) ride.vx += push * TICK;
  ride.x += ride.vx * TICK;
  if (Math.abs(ride.x) > 1) { ride.x = Math.sign(ride.x); ride.vx *= -0.15; }
  const edge = Math.abs(ride.x) > 0.85 ? Math.sign(ride.x) : 0;
  ride.tilt = toward(ride.tilt, edge * 0.8 + ride.lean * 0.15, 3 * TICK);
  const target = R.base + R.balanced * (1 - Math.abs(ride.x)) - seg.slope * R.slope;
  ride.speed = toward(ride.speed, target, 4 * TICK);
  const from = ride.s;
  ride.s = Math.min(ride.length, ride.s + ride.speed * TICK);

  const index = ride.segments.indexOf(segmentAt(ride, ride.s));
  if (index !== m.segment) {
    m.segment = index;
    if (seg.slope > ride.segments[index].slope + 0.16) { m.vh = 5; emit({ type: 'crest' }); }
  }
  for (const f of ride.forks) if (!f.chosen && from < f.s && ride.s >= f.s) takeFork(ride, f, emit);
  for (const t of ride.things) {
    if (t.hit >= 0 || t.s < from || t.s >= ride.s) continue;
    if (Math.abs(t.x - ride.x) > (t.type === 'star' ? 0.32 : 0.3) || ride.hop > 1) continue;
    t.hit = s.time;
    if (t.type === 'star') { s.stars++; emit({ type: 'star', s: t.s, x: t.x }); }
    else { m.vh = 8; ride.vx = -Math.sign(t.x) * 1.6; emit({ type: 'bumper', s: t.s, x: t.x }); }
  }
  if (m.vh !== 0 || ride.hop > 0) {
    m.vh -= R.gravity * TICK;
    ride.hop += m.vh * TICK;
    if (ride.hop <= 0) { ride.hop = 0; m.vh = 0; }
  }
  for (const k of KIDS) grab(s, m, k, inputs[k + 1], emit);
  return ride.s >= ride.length;
}

function takeFork(ride: Ride, f: RideFork, emit: Emit): void {
  f.chosen = ride.x < 0 ? -1 : 1;
  const [first, second, last] = ride.forks;
  if (!last.chosen) { // what has not been seen yet
    last.left = first.chosen > 0 ? first.left : first.right;
    last.right = second.chosen > 0 ? second.left : second.right;
  }
  paint(ride);
  // The chosen tunnel really bends that way.
  const after = ride.segments.find((g) => g.s >= f.s);
  if (after) after.curve = f.chosen * 0.03;
  emit({ type: 'fork', side: f.chosen, zone: f.chosen > 0 ? f.right : f.left });
}

function grab(s: GameState, m: RideMemory, kid: KidIndex, input: SeatInput, emit: Emit): void {
  const ride = s.ride, window = ride.speed * T.ride.window;
  ride.reach[kid] = toward(ride.reach[kid], 0, TICK / 0.35);
  m.cooldown[kid] -= TICK;
  if (input.aPressed && m.cooldown[kid] <= 0) {
    m.cooldown[kid] = T.ride.reachCooldown;
    ride.reach[kid] = 1;
    const gem = ride.gems.find((g) => g.kid === kid && g.state === 'ahead' && Math.abs(g.s - ride.s) < window);
    if (gem) take(s, gem, 'grabbed', emit);
    else emit({ type: 'reach', kid });
  }
  for (const g of ride.gems) if (g.kid === kid && g.state === 'ahead' && g.s < ride.s - window) take(s, g, 'netted', emit);
}
function take(s: GameState, g: RideGem, state: 'grabbed' | 'netted', emit: Emit): void {
  g.state = state;
  g.at = s.time;
  s.banked[g.kid]++;
  if (state === 'grabbed') s.stars++;
  emit({ type: state === 'grabbed' ? 'grab' : 'net', kid: g.kid, gem: g.gem, s: g.s });
}
/** Whatever hangs past the end of the line still belongs to its child. */
export function sweep(s: GameState, emit: Emit): void {
  for (const g of s.ride.gems) if (g.state === 'ahead') take(s, g, 'netted', emit);
}
