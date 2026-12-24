/** Block House: the whole game as a pure, seeded, 60 Hz simulation. */
import { createRng } from '@shared/rng.ts';
import {
  CREATURE_AT, DAYS, KIDS, TICK,
  type CreateSim, type GameState, type Inputs, type Kid, type Phase, type Present, type SeatInput, type Sim, type Walker,
} from '../contract.ts';
import { grownupBot } from './bot.ts';
import { dropPiece, nextPiece, parkCart, stepCart } from './cart.ts';
import { newCreature } from './creatures.ts';
import { startChoose, stepChoose } from './finale.ts';
import { callWolf, stepSheep, stepWolf } from './friends.ts';
import { designHouse } from './house.ts';
import { letIn, nightOver, startNight, stepLamp, stepVisitors } from './night.ts';
import { newSmash, startParty, startSmash, stepParty, stepSmash } from './smash.ts';
import * as T from './tuning.ts';
import { sane } from './util.ts';
import { act, deliver, emit, kidsDone, loads, NEUTRAL, pieces, placeCells, sortTodo, type World } from './world.ts';
import { clearYard, dropCarried, growNodes, stepKid, stepLoose } from './yard.ts';

const walker = (present: boolean, x: number, z: number): Walker => ({ present, x, y: 0, z, facing: 0, speed: 0, action: 'walk', actionTime: 0 });

function newWorld(seed: number, present: Present, helper: boolean): World {
  const { plan, style } = designHouse(seed);
  const kid = (i: 0 | 1): Kid => ({ ...walker(present[i + 1], i ? 3 : -3, 3), carry: [], delivered: 0, hint: null });
  const memory = () => ({ cooldown: 0, repeat: 0, placeIn: 0, lastBoulderHit: -9, tickled: 0, dirX: 0, dirZ: 0 });
  const s: GameState = {
    seed, time: 0, work: 0, phase: 'day', phaseTime: 0, round: 0, clock: 0.3, complete: false,
    house: { plan, built: plan.map(() => false) }, style,
    creature: { ...newCreature('dragon', 'duck', 'wheels'), ...CREATURE_AT },
    nodes: [], loose: [],
    grownup: { ...walker(true, 0, 2.4), mode: 'cart', vx: 0, vz: 0, flash: 0 },
    kids: [kid(0), kid(1)],
    crane: { piece: 0, ready: false, depot: { x: 0, z: 8 }, dock: { x: 0, z: 1.5 }, holding: false, aiming: false, sway: 0, tolerance: T.TOLERANCE, misses: 0 },
    wolf: { x: 2.6, y: 0, z: 1.3, facing: 0, speed: 0, carry: null, carryKid: 0, happy: 0, here: helper || !present[1] || !present[2] },
    sheep: [-1, 1].map((d, id) => ({ id, x: d * 5, y: 0, z: 4.4, facing: d, speed: 0, bounce: 0 })),
    visitors: [], lanterns: [], cushions: [], guests: 0, smash: newSmash(), done: false,
  };
  return {
    s, rng: createRng(seed), events: [], nextId: 1, held: [true, true, true], helper,
    todo: { kid0: [], kid1: [], piece0: [], piece1: [], piece2: [], gift: [] },
    kids: [memory(), memory()],
    grownup: { swayV: 0, aim: 0, wait: 0, flashIn: 0, tickled: 0 },
    wolf: { bag: 0, kid: 0, hitIn: 0, placeIn: 0 },
    rushIn: 0, aloneFor: 0, completeFor: 0, spawnIn: 0, spawned: 0,
    choice: { shown: [], flick: [], moved: [], cycleIn: [], order: [] }, gifts: 0,
    smash: { kx: 0, kz: 0, hitIn: 0, coolIn: [0, 0, 0], helpIn: [0, 0], slowIn: 0, offIn: 0, crumbleIn: 0, over: 0, stars: 0 },
  };
}

function enter(w: World, phase: Phase, round = w.s.round): void {
  const { s } = w;
  s.phase = phase; s.phaseTime = 0; s.round = round; s.complete = false;
  w.completeFor = w.aloneFor = w.rushIn = 0;
  for (const k of s.kids) { k.carry = []; k.delivered = 0; k.hint = null; k.y = 0; act(k, 'walk'); }
  act(s.grownup, 'walk');
  parkCart(w);
  s.nodes = []; s.loose = [];
  s.grownup.mode = phase === 'day' || phase === 'build' ? 'cart' : 'lamp';
  if (phase !== 'night') s.lanterns = s.cushions = [];
  sortTodo(w);
  if (phase === 'day' || phase === 'build') {
    s.visitors = []; s.guests = 0;
    growNodes(w);
    nextPiece(w, 0);
  }
  if (phase === 'night') startNight(w);
  if (phase === 'morning') w.gifts = 0;
  if (phase === 'choose') {
    startChoose(w);
    KIDS.forEach((i) => Object.assign(s.kids[i], { x: i ? -4 : 4, z: 6.4, facing: Math.PI, speed: 0 })); // each by the half they choose
    Object.assign(s.grownup, { x: 0, z: 6.8, facing: Math.PI });
  }
  if (phase === 'smash') startSmash(w);
  if (phase === 'party') startParty(w);
  emit(w, { type: 'phase', phase, round: s.round });
}

/** Work that is left at the end of the time flies in by itself: the house is always finished. */
function rush(w: World, dt: number): void {
  const { s } = w;
  w.rushIn -= dt;
  if (w.rushIn > 0) return;
  w.rushIn = T.RUSH_GAP;
  const kid = [...KIDS].sort((a, b) => s.kids[a].delivered - s.kids[b].delivered)[0];
  if (s.kids[kid].delivered < loads(w)) deliver(w, kid, 'rush', { x: (kid === 1) === (s.phase === 'day') ? 7 : -7, y: 1, z: 6 });
  else if (s.crane.piece < pieces(w)) { dropPiece(w, 'rush'); w.rushIn = 0.8; }
}

function stepWork(w: World, dt: number): void {
  const { s } = w, build = s.phase === 'build';
  if (s.complete) {
    const before = w.completeFor;
    w.completeFor += dt;
    if (build && before < 1.4 && w.completeFor >= 1.4) { s.creature.alive = true; emit(w, { type: 'alive' }); }
    if (w.completeFor < T.COMPLETE_TIME) return;
    return build ? enter(w, 'smash') : s.round < DAYS - 1 ? enter(w, 'night') : enter(w, 'choose');
  }
  s.work += dt;
  const kids = kidsDone(w), crane = s.crane.piece >= pieces(w);
  if (kids && crane) {
    s.complete = true;
    clearYard(w);
    return emit(w, { type: 'complete', round: s.round, creature: build });
  }
  if (kids) w.aloneFor += dt;
  if (s.phaseTime > (build ? T.BUILD_MAX : T.DAY_MAX) || w.aloneFor > T.ALONE_MAX) rush(w, dt);
}

function stepMorning(w: World): void {
  const { s } = w, guests = s.visitors.length || 1, cells = w.todo.gift;
  // One after another, the visitors leave something on the house.
  while (w.gifts < guests && s.phaseTime > 0.8 + (w.gifts * 3.2) / guests) {
    const i = w.gifts++;
    placeCells(w, cells.slice(Math.floor((i * cells.length) / guests), Math.floor(((i + 1) * cells.length) / guests)), 'visitor', { x: i % 2 ? 1.5 : -1.5, y: 1.5, z: 1 });
  }
  if (s.phaseTime > T.MORNING_TIME) enter(w, 'day', s.round + 1);
}

function clockOf(s: GameState): number {
  const t = s.phaseTime;
  switch (s.phase) {
    case 'day': return 0.32 + 0.36 * Math.min(1, t / T.DAY_MAX) + (s.complete ? 0.02 : 0);
    case 'night': return 0.74 + 0.36 * Math.min(1, t / 5) * 0.5 + 0.18 * Math.min(1, t / T.NIGHT_MAX);
    case 'morning': return 0.2 + 0.12 * Math.min(1, t / T.MORNING_TIME);
    case 'choose': return 0.4;
    case 'build': return 0.42 + 0.1 * Math.min(1, t / T.BUILD_MAX);
    case 'smash': return 0.54 + 0.14 * Math.min(1, t / T.SMASH_MAX);
    case 'party': return 0.69 + 0.035 * Math.min(1, t / T.PARTY_TIME);
  }
}

function step(w: World, raw: Inputs): void {
  const { s } = w, dt = TICK;
  s.time += dt; s.phaseTime += dt;
  const inputs = raw.map((i) => i && { ...i, x: sane(i.x), y: sane(i.y) }) as Inputs;
  w.held = inputs.map((i) => i !== null) as World['held'];
  callWolf(w);

  if (s.phase === 'smash') { if (stepSmash(w, inputs, dt)) enter(w, 'party'); }
  else if (s.phase === 'party') stepParty(w, inputs, dt);
  else {
    const play = s.phase !== 'choose';
    const boss: SeatInput = !play ? NEUTRAL : inputs[0] ?? grownupBot(s);
    if (s.grownup.mode === 'cart') stepCart(w, s.complete ? NEUTRAL : boss, dt); else stepLamp(w, boss, dt);
    for (const i of KIDS) if (s.kids[i].present) stepKid(w, i, (play && inputs[i + 1]) || NEUTRAL, dt); else dropCarried(w, i);
    stepLoose(w, dt);
    stepWolf(w, dt);
    stepSheep(w, dt);
  }
  switch (s.phase) {
    case 'day': case 'build': stepWork(w, dt); break;
    case 'night':
      stepVisitors(w, dt);
      if (s.phaseTime > T.NIGHT_MIN && nightOver(w)) w.completeFor += dt;
      if (s.phaseTime > T.NIGHT_MAX || w.completeFor > 1.5) {
        for (const v of s.visitors) if (v.mode !== 'guest' && v.mode !== 'home') letIn(w, v); // breakfast for everybody
        enter(w, 'morning');
      }
      break;
    case 'morning': stepMorning(w); break;
    case 'choose':
      if (stepChoose(w, inputs, dt)) w.completeFor += dt;
      if (w.completeFor > 1.6) enter(w, 'build');
      break;
  }
  s.clock = clockOf(s);
}

function wrap(w: World): Sim {
  return {
    state: w.s,
    step(inputs) {
      if (!w.s.done) step(w, inputs);
      const { events } = w; // the first tick also carries what the start emitted
      w.events = [];
      return events;
    },
  };
}
export const createSim: CreateSim = (seed, present, helper = true) => {
  const w = newWorld(seed, present, helper);
  enter(w, 'day', 0);
  return wrap(w);
};

/** For demos and captures: a run that begins later, with everything before it built. */
export function startAt(seed: number, present: Present, phase: Phase, round: number, helper = true): Sim {
  const w = newWorld(seed, present, helper), { house } = w.s;

  house.plan.forEach((c, i) => {
    const today = phase === 'day' ? c.day < round : c.day <= round;
    house.built[i] = phase !== 'party' && today && (c.part !== 'gift' || c.day < round || phase === 'choose' || phase === 'build' || phase === 'smash');
  });
  if (phase === 'morning') { // everybody came in
    startNight(w);
    for (let i = 0; i < 6; i++) w.s.visitors.push({ id: 100 + i, x: 0, y: 0, z: 0, facing: 0, speed: 0, mode: 'guest', modeTime: 0, spin: 0, bounces: 0, look: i });
    w.s.guests = 6;
  }
  if (phase === 'build' || phase === 'smash' || phase === 'party') startChoose(w);
  if (phase === 'smash' || phase === 'party') w.s.creature.built.fill(true);
  enter(w, phase, round);
  return wrap(w);
}
