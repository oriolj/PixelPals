/** Plays any seat reasonably: demos, captures, tests, and the autopilot of an empty grown-up seat. */
import { LANTERN_R, type BotInputs, type GameState, type Inputs, type KidIndex, type SeatInput } from '../contract.ts';
import { DOCK_R, LIGHT_R } from './tuning.ts';
import { clamp, dist, nearest } from './util.ts';
import { NEUTRAL } from './world.ts';

/** True for one tick in every `gap` seconds. */
const beat = (s: GameState, gap: number, shift = 0): boolean => {
  const n = Math.round((s.time + shift) * 60), every = Math.round(gap * 60);
  return n % every === 0;
};

/** A stick towards the goal, round whatever stands in between. */
function steer(s: GameState, from: { x: number; z: number }, to: { x: number; z: number }, wide: number, slow: number): { x: number; y: number } {
  const d = dist(from, to);
  if (d < 0.05) return { x: 0, y: 0 };
  let x = (to.x - from.x) / d, z = (to.z - from.z) / d;
  // Children slide along what they walk into, so a slow sway to the sides is enough for them.
  const sway = Math.sin(s.time * 1.4) * (wide > 1 ? 0.25 : d > 2 ? 0.55 : 0.1);
  [x, z] = [x + z * sway, z - x * sway];
  for (const n of wide > 1 ? s.nodes : []) {
    if (n.gone || dist(n, to) < 0.1) continue;
    const nx = n.x - from.x, nz = n.z - from.z, ahead = nx * x + nz * z;
    const off = nx * z - nz * x, room = n.r + wide;
    if (ahead < 0 || ahead > Math.min(d, 3.5) || Math.abs(off) > room) continue;
    const side = off > 0 ? -1 : 1, k = (1 - Math.abs(off) / room) * 1.6 + 0.4;
    x += z * side * k; z -= x * side * k * 0.6;
  }
  const l = Math.hypot(x, z) || 1, go = clamp(d / slow, 0.25, 1);
  return { x: (x / l) * go, y: (z / l) * go };
}

export function grownupBot(s: GameState): SeatInput {
  const g = s.grownup, c = s.crane, still = { ...NEUTRAL };
  if (s.phase === 'night') {
    const dim = [...s.lanterns].sort((a, b) => a.fuel - b.fuel)[0];
    if (dim && dim.fuel < 0.5) {
      const near = dist(g, dim) < LIGHT_R - 0.3;
      return { ...still, ...(near ? { x: 0, y: 0 } : steer(s, g, dim, 0.6, 1)), aPressed: near && beat(s, 0.3), a: near };
    }
    const v = nearest(g, s.visitors.filter((v) => v.mode === 'walk'));
    if (!v) return still;
    const near = dist(g, v) < LANTERN_R - 1.5;
    return { ...still, ...(near ? { x: 0, y: 0 } : steer(s, g, v, 0.6, 1)), aPressed: near && beat(s, 2.5) };
  }
  if ((s.phase !== 'day' && s.phase !== 'build') || s.complete || c.piece > 2) return still;
  if (c.aiming) {
    // A person's hand: it presses a moment late now and then, and misses.
    const good = Math.abs(c.sway) < c.tolerance * (Math.floor(s.time) % 3 ? 0.8 : 1.35);
    return { ...still, aPressed: good && beat(s, 0.2) };
  }
  const goal = c.holding ? c.dock : c.depot, d = dist(g, goal);
  if (!c.holding && d < 1.6) return { ...still, aPressed: c.ready && g.speed < 3 && beat(s, 0.4) };
  if (c.holding && d < DOCK_R * 0.6) return still;
  return { ...still, ...steer(s, g, goal, 1.3, 3.4) };
}

function kidBot(s: GameState, i: KidIndex): SeatInput {
  const k = s.kids[i], still = { ...NEUTRAL }, shift = i * 0.13;
  if (s.phase === 'choose') {
    const n = Math.floor(s.phaseTime / 1.2);
    return { ...still, x: s.phaseTime % 1.2 < 0.2 && n > 0 && n < 3 + i ? 1 : 0, aPressed: s.phaseTime > 5 + i && beat(s, 0.5) };
  }
  if (s.phase === 'smash') return { ...still, aPressed: beat(s, 0.7, shift) };
  if (s.phase === 'party') return { ...still, x: Math.sin(s.time * 1.3 + i * 3) * 0.25, aPressed: beat(s, 1.1 + i * 0.3) };
  const h = k.hint;
  if (!h) return { ...still, aPressed: beat(s, 1.7, shift) };
  const d = dist(k, h);
  // Every third visitor may come in, so there is always a party in the house.
  const guest = s.visitors.some((v) => dist(v, h) < 0.3 && v.look % 3 === 1);
  if (s.phase === 'night' && guest) return { ...still, aPressed: beat(s, 3, shift) && d > 3 };
  if (s.phase === 'night') return { ...still, ...(d < 1.8 ? { x: 0, y: 0 } : steer(s, k, h, 0.5, 1)), aPressed: d < 2.2 && beat(s, 0.6, shift) };
  const node = s.nodes.find((n) => !n.gone && Math.abs(n.x - h.x) < 0.01 && Math.abs(n.z - h.z) < 0.01);
  if (node && d < node.r + 0.9) return { ...still, aPressed: beat(s, 0.6, shift) };
  // A child's pace: a look around now and then.
  if ((s.time + i * 2.3) % 5 < 0.9) return still;
  return { ...still, ...steer(s, k, h, 0.5, 0.6) };
}

/** Takes a run-up, then charges at the middle of what still stands. */
function smashBot(s: GameState): SeatInput {
  const c = s.creature, up = s.house.plan.filter((_, i) => s.house.built[i]);
  if (!up.length) return NEUTRAL;
  const x = up.reduce((n, p) => n + p.x, 0) / up.length - c.x, z = up.reduce((n, p) => n + p.z, 0) / up.length - c.z;
  const d = Math.hypot(x, z) || 1, back = s.time % 6 < 0.9 && d < 9 ? -1 : 1;
  return { ...NEUTRAL, x: (x / d) * back, y: (z / d) * back, aPressed: beat(s, 1.3) };
}

export const botInputs: BotInputs = (s, present) => {
  const boss = s.phase === 'choose' ? { ...NEUTRAL, x: s.phaseTime % 2 < 0.2 && s.phaseTime > 1 ? 1 : 0, aPressed: s.phaseTime > 6 && beat(s, 0.5) }
    : s.phase === 'smash' ? smashBot(s) : s.phase === 'party' ? { ...NEUTRAL, aPressed: beat(s, 1.7) } : grownupBot(s);
  return [present[0] ? boss : null, present[1] ? kidBot(s, 0) : null, present[2] ? kidBot(s, 1) : null] as Inputs;
};
