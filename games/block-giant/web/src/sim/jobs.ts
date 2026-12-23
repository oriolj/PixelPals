import { JOBS, KIDS } from '../contract.ts';
import { approach, ease } from './util.ts';
import { TASK } from './tuning.ts';
import { currentTarget } from './hands.ts';
import { enter, stepOf, taskOf, walkLimit, type World } from './world.ts';

export function startTask(w: World): void {
  enter(w, 'task');
  startStep(w, 0);
}

function startStep(w: World, index: number): void {
  const s = w.state, { job } = s;
  Object.assign(job, { step: index, t: 0, legs: [0, 0], hand: 0, startS: s.giant.s });
  w.finished = w.pending = 0;
  w.hands.targetTime = 0;
  for (const kid of KIDS) w.kids[kid].idle = 0;
  job.target = currentTarget(w);
  w.events.push({ type: 'step', task: taskOf(s), step: index });
  if (stepOf(s)?.id === 'throw') w.events.push({ type: 'throw' });
}

/** Runs after legs and hands. */
export function stepJob(w: World, dt: number): void {
  const s = w.state, { job } = s, step = stepOf(s);
  if (!step) return;
  job.t += dt;
  const ready = step.walk !== undefined ? s.giant.s >= walkLimit(s)
    : step.secs !== undefined ? job.t >= step.secs
    : KIDS.every((k) => job.legs[k] >= (step.legs?.[k] ?? 0)) && job.hand >= (step.hands?.length ?? 0);
  if (!ready || s.giant.sit > 0) return;
  w.finished += dt;
  if (step.legs || step.hands ? w.finished < TASK.settle : false) return;
  if (job.step + 1 < JOBS[taskOf(s)].length) return startStep(w, job.step + 1);
  w.events.push({ type: 'taskDone', task: taskOf(s) });
  job.target = null;
  s.leg++;
  enter(w, 'walk');
}

export function turnGiant(w: World, dt: number): void {
  const { giant } = w.state;
  const yaw = stepOf(w.state)?.yaw ?? 0;
  giant.yaw += (yaw - giant.yaw) * ease(TASK.yawRate, dt);
  giant.yaw = approach(giant.yaw, yaw, 0.05 * dt);
}
