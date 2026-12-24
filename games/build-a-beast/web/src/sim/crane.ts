/** The grown-up's half of building: the turntable and the big pieces. */
import { TABLE_H } from '../contract.ts';
import { emptyCells, progress } from './cells.ts';
import { CRANE, TURN } from './tuning.ts';
import { approach, clamp, wrap } from './util.ts';
import { figureOf, modelOf, newCrane, voxelAt, type World } from './world.ts';

export function dealPieces(w: World): void {
  const parts = modelOf(w).parts;
  w.pieces = parts.flatMap((p, part) => (p.special ? [part] : []))
    .sort((a, b) => parts[a].pivot[1] - parts[b].pivot[1])
    .map((part) => ({ part, yaw: (w.rng() < 0.5 ? -1 : 1) * (0.7 + w.rng() * 1.6) }));
  w.state.crane = newCrane();
}

/** Nobody there, or somebody who has put the pad down. */
const alone = (w: World): boolean => !w.here[0] || w.quiet[0] > TURN.autoAfter;

export function turnTable(w: World, dt: number, goal: number | null): void {
  const { state } = w;
  let want = w.inputs[0].x * TURN.speed;
  if (goal !== null) want = clamp(wrap(goal - state.turn) * 2.5, -TURN.speed, TURN.speed);
  state.spin = approach(state.spin, want, (Math.abs(want) > 0.05 ? TURN.accel : TURN.drag) * dt);
  state.turn += state.spin * dt;
}

/** The turn that brings the emptiest side to the front. */
function emptySide(w: World): number | null {
  const { voxels } = modelOf(w);
  let x = 0, z = 0;
  for (const i of emptyCells(w)) { x += voxels[i].x; z += voxels[i].z; }
  return Math.hypot(x, z) < 6 ? null : -Math.atan2(x, z);
}

export function updateCrane(w: World, dt: number): void {
  const { state, events } = w, c = state.crane, press = w.inputs[0].aPressed;
  const helping = c.phase === 'hang' && (c.tries >= CRANE.helpTries || c.time > CRANE.helpAfter);
  const goal = c.phase === 'hang' && (alone(w) || helping) ? c.yaw : alone(w) && c.phase === 'idle' ? emptySide(w) : null;
  if (c.phase === 'hang' && goal !== null) w.helped = true;
  turnTable(w, dt, goal);
  c.time += dt;
  const off = Math.abs(wrap(state.turn - c.yaw));
  const swing = Math.sin(c.time * CRANE.swaySpeed[state.index]) * CRANE.sway[state.index];
  const phase = (p: typeof c.phase) => { c.phase = p; c.time = 0; };

  if (c.phase === 'idle') {
    if (press) events.push({ type: 'horn' });
    const total = modelOf(w).parts.filter((p) => p.special).length;
    if (w.pieces.length && state.phaseTime > 3 && progress(w) >= (CRANE.at[total]?.[total - w.pieces.length] ?? 0.5)) {
      const next = w.pieces.shift()!;
      Object.assign(c, { part: next.part, yaw: state.turn + next.yaw, tries: 0, sway: 0, lift: CRANE.highLift });
      w.helped = false;
      phase('bring');
      events.push({ type: 'craneBring', part: c.part });
    }
  } else if (c.phase === 'bring') {
    const t = Math.min(1, c.time / CRANE.bring);
    c.lift = CRANE.highLift + (CRANE.lift - CRANE.highLift) * t * (2 - t);
    if (press) events.push({ type: 'horn' });
    if (t >= 1) phase('hang');
  } else if (c.phase === 'hang') {
    c.sway = swing;
    const itself = alone(w) ? c.time > CRANE.soloDelay : c.time > CRANE.autoDropAfter;
    if (press || (itself && off < CRANE.perfectYaw && Math.abs(c.sway) < CRANE.perfectSway)) {
      phase('drop');
      events.push({ type: 'craneDrop' });
    }
  } else if (c.phase === 'drop') {
    const t = Math.min(1, c.time / CRANE.drop);
    c.lift = CRANE.lift * (1 - t * t);
    if (t >= 1) land(w, off);
  } else {
    const t = Math.min(1, c.time / CRANE.bounce);
    c.lift = CRANE.lift * (1 - (1 - t) * (1 - t)) + 1.5 * (1 - t);
    c.sway *= 1 - 4 * dt;
    if (t >= 1) phase('hang');
  }
  c.fit = c.part < 0 ? 0 : clamp(1.15 - off / 1.3, 0, 1) * clamp(1.15 - Math.abs(c.sway) / 3, 0, 1);
}

function land(w: World, off: number): void {
  const { state, events } = w, c = state.crane, model = modelOf(w), figure = figureOf(w);
  c.tries++;
  const fits = (off < CRANE.okYaw && Math.abs(c.sway) < CRANE.okSway) || c.tries > CRANE.helpTries;
  if (!fits) {
    c.phase = 'bounce';
    c.time = 0;
    events.push({ type: 'craneBounce' });
    return;
  }
  const at = { x: 0, y: 0, z: 0 };
  let n = 0;
  model.voxels.forEach((v, i) => {
    if (v.part !== c.part) return;
    figure.cells[i] = 2;
    const p = voxelAt(v, state.turn);
    at.x += p.x; at.y += p.y; at.z += p.z; n++;
  });
  const perfect = off < CRANE.perfectYaw && Math.abs(c.sway) < CRANE.perfectSway;
  if (perfect) state.stars += 3;
  events.push({ type: 'craneLand', perfect, own: !w.helped, x: at.x / n, y: n ? at.y / n : TABLE_H, z: at.z / n });
  state.crane = newCrane();
}
