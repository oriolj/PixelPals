/** Build a Beast as a pure, seeded, 60 Hz simulation. */
import { createRng } from '@shared/rng.ts';
import { FIGURES, KIDS, TICK, WAKE, type CreateSim, type Phase, type Present, type Seat, type Sim } from '../contract.ts';
import { updateFlights } from './cells.ts';
import { dealPieces, turnTable, updateCrane } from './crane.ts';
import { aim, pointAt, stick, updateDecorate } from './decorate.ts';
import { startRide, updateParade, updateRide } from './ride.ts';
import { dealCubes, hopKid, moveKid, updateWorkshop } from './workshop.ts';
import { createWorld, enter, figureOf, newFigure, newRide, readInputs, type World } from './world.ts';

function startBuild(w: World, index: number): void {
  const { state } = w;
  enter(w, 'build', index);
  if (!state.figures[index]) state.figures.push(newFigure(w.lineup[index]));
  state.turn = state.spin = 0;
  state.ride = newRide();
  dealCubes(w);
  dealPieces(w);
}
function startDecorate(w: World): void {
  enter(w, 'decorate');
  for (const c of w.state.cursors) aim(w, c);
}
function startParade(w: World): void {
  enter(w, 'parade');
  w.state.ride = newRide();
}

function updateBuild(w: World): void {
  const { state } = w;
  updateWorkshop(w, TICK);
  updateFlights(w, TICK);
  updateCrane(w, TICK);
  if (!figureOf(w).cells.every((c) => c === 2)) return;
  state.cubes = [];
  state.flights = [];
  for (const k of state.kids) Object.assign(k, { carrying: -1, target: -1, cheer: 1 });
  state.stars += 5;
  w.events.push({ type: 'complete', index: state.index });
  if (state.index === FIGURES - 1) startDecorate(w); else enter(w, 'wake');
}

function updateWake(w: World): void {
  const { state } = w, before = state.phaseTime - TICK;
  turnTable(w, TICK, 0);
  for (const kid of KIDS) moveKid(w, kid, TICK);
  w.inputs.forEach((i, seat) => {
    if (!i.aPressed) return;
    if (seat > 0) hopKid(w, (seat - 1) as 0 | 1);
    w.events.push({ type: 'cheer', seat: seat as Seat });
  });
  if (before < WAKE.aliveAt && state.phaseTime >= WAKE.aliveAt) w.events.push({ type: 'alive', model: figureOf(w).model });
  if (state.phaseTime < WAKE.end) return;
  enter(w, 'ride');
  startRide(w);
}

function simOf(w: World): Sim {
  const { state } = w;
  return {
    state,
    step(inputs) {
      if (!state.done) {
        readInputs(w, inputs, TICK);
        state.time += TICK;
        state.phaseTime += TICK;
        if (state.phase === 'build') updateBuild(w);
        else if (state.phase === 'decorate') { if (updateDecorate(w, TICK)) enter(w, 'wake'); }
        else if (state.phase === 'wake') updateWake(w);
        else if (state.phase === 'ride') { if (updateRide(w, TICK)) { if (state.index < FIGURES - 1) startBuild(w, state.index + 1); else startParade(w); } }
        else updateParade(w, TICK);
      }
      const events = w.events;
      w.events = [];
      return events;
    },
  };
}

export const createSim: CreateSim = (seed, present) => startAt(seed, present, 'build', 0);

/** Start anywhere, with what came before finished: demos, captures and tests. */
export function startAt(seed: number, present: Present, phase: Phase, index: number): Sim {
  const w = createWorld(seed, [...present], createRng(seed)), { state } = w;
  if (phase === 'decorate' || phase === 'parade') index = FIGURES - 1;
  for (let i = 0; i <= index; i++) {
    if (!state.figures[i]) state.figures.push(newFigure(w.lineup[i]));
    if (i < index || phase !== 'build') state.figures[i].cells.fill(2);
  }
  state.index = index;
  if (index === FIGURES - 1 && phase !== 'build' && phase !== 'decorate') {
    for (let i = 0; i < 12; i++) {
      const kind = w.bags[0][i % w.bags[0].length];
      stick(w, (1 + (i % 2)) as Seat, pointAt(w, w.rng() * 1.6 - 0.8, w.rng(), kind), kind);
    }
    w.events = [];
  }
  if (phase === 'build') startBuild(w, index);
  else if (phase === 'decorate') startDecorate(w);
  else if (phase === 'parade') startParade(w);
  else { enter(w, phase, index); if (phase === 'ride') startRide(w); }
  return simOf(w);
}
