import { createRng } from '@shared/rng.ts';
import {
  CASTLE, KIDS, LEGS, TICK,
  type GameState, type Inputs, type Kid, type KidIndex, type Present, type Sim,
} from '../contract.ts';
import { stepAnimals } from './animals.ts';
import { botInputs } from './bot.ts';
import { stepFlights, stepHelper } from './build.ts';
import { stepCart } from './cart.ts';
import { setPhase, stepFinale } from './finale.ts';
import { carry, nearCart, stepKid, takeGem } from './kids.ts';
import { buildLayout } from './layout.ts';
import { GUST_TIME, GUSTS, WAKE_SECONDS } from './tuning.ts';
import { approach } from './util.ts';
import { fillGround, groundAt, putGround, read, type World } from './world.ts';

export const createSim = (seed: number, present: Present, helper = true): Sim & Seats => {
  const w = createWorld(Number.isFinite(seed) ? seed : 1, [...present], helper);
  w.events.push({ type: 'phase', phase: 'travel' }, { type: 'arrive', island: 0 });
  return {
    state: w.state,
    step(inputs) { return step(w, inputs); },
    seat(present) { seat(w, present); },
  };
};
/** Who has a seat now; call it whenever it may have changed. */
export interface Seats { seat(present: readonly boolean[]): void }

export type Moment = 'meadow' | 'sheep' | 'waterfall' | 'snow' | 'grove' | 'dragon' | 'wake' | 'spring' | 'castle' | 'slide' | 'party';
const REACHED: Record<Moment, (s: GameState) => boolean> = {
  meadow: () => true,
  sheep: (s) => s.leg === 1,
  waterfall: (s) => s.leg === 2,
  snow: (s) => s.leg === 3,
  grove: (s) => s.leg === 4,
  dragon: (s) => s.leg === 4 && s.legTime > 12,
  wake: (s) => s.leg === 5,
  spring: (s) => s.leg === 5 && s.legTime > 6,
  castle: (s) => s.phase === 'treasure',
  slide: (s) => s.phase === 'slide',
  party: (s) => s.phase === 'party',
};
export const MOMENTS = Object.keys(REACHED) as Moment[];
/** A run played by the bot up to a moment, so everything before it is real. */
export function startAt(seed: number, present: Present, moment: Moment, helper = true): Sim & Seats {
  const sim = createSim(seed, present, helper);
  for (let i = 0; i < (20 * 60) / TICK && !REACHED[moment](sim.state); i++) sim.step(botInputs(sim.state, present));
  return sim;
}

function newKid(present: boolean, i: KidIndex, isle: { cx: number; cz: number; top: number }): Kid {
  return {
    present, x: isle.cx - 1 + i * 1.5, y: isle.top, z: isle.cz + (i ? 2.4 : -2.4), vx: 0, vy: 0, vz: 0, face: 0, mode: 'walk', modeTime: 0,
    air: false, act: null, actTime: 9, stack: [], hint: null, gems: 0,
  };
}

function createWorld(seed: number, present: Present, helper: boolean): World {
  const rng = createRng(seed), { layout, gems, stars } = buildLayout(rng), home = layout.islands[0], pen = layout.islands[1];
  const kids: [Kid, Kid] = [newKid(present[1], 0, home), newKid(present[2], 1, home)];
  const cart = { x: home.cx - 4, y: home.top, z: home.cz };
  const state: GameState = {
    seed, time: 0, phase: 'travel', phaseTime: 0, leg: 0, legTime: 0, layout,
    cart: {
      ...cart, vx: 0, vy: 0, vz: 0, heading: Math.PI / 2, roll: 0, tilt: 0, hop: 0, brake: false, mode: 'walk', modeTime: 0,
      grownup: { x: cart.x - 1.55, y: cart.y, z: cart.z, face: Math.PI / 2 }, help: 0,
    },
    kids, gems, stars, flights: [],
    animals: [0, 1, 2, 3].map((i) => ({ x: pen.cx + (i - 1.5) * 3, y: pen.top, z: pen.cz + (i % 2 ? 2.7 : -2.7), face: i, mode: 'graze', speed: 0, hop: 0 })),
    helper: { x: cart.x, y: 4, z: -2, here: helper || !(present[1] || present[2]), active: false, face: Math.PI / 2, block: null },
    gust: { phase: 'calm', dir: 1, strength: 0, time: 0 },
    dragon: { mode: 'asleep', modeTime: 0, tickle: 0 },
    treasure: 0, clock: 0, slide: { t: 0, lean: [0, 0, 0], twirl: [0, 0, 0] }, done: false,
  };
  const memory = (k: Kid) => ({ edge: 0, auto: 0, sinceA: 9, hold: 0, arc: null, safe: { x: k.x, y: k.y, z: k.z }, mined: 0, placedAt: -99 });
  const w: World = {
    state, present, helper, rng, events: [], ground: new Map(), flying: [], ids: 0, kids: [memory(kids[0]), memory(kids[1])],
    cart: { idle: 0, stuck: 0, best: cart.x, falls: 0, lost: false, arc: null, row: Math.floor(cart.x), shake: 0, bump: 0 },
    comboAt: -99, helperWait: 0, helperBlock: 0, gustWait: 4, trail: [], fireworkWait: 0.5, rockets: 0, stripes: [3, 1, 5], sheepCall: false, atCastle: false,
  };
  fillGround(w);
  return w;
}

/** Seats fill and empty in the middle of a run: a cloud brings a child to the cart. */
function seat(w: World, present: readonly boolean[]): void {
  const { state: s } = w, c = s.cart;
  w.present[0] = !!present[0];
  for (const i of KIDS) {
    const k = s.kids[i], here = !!present[i + 1];
    if (k.present === here) continue;
    w.present[i + 1] = k.present = here;
    k.hint = null;
    k.stack = [];
    w.flying = w.flying.filter((f) => f.kid !== i); // what was on its way to them
    if (s.phase === 'slide') continue;
    if (!here) { k.mode = 'walk'; k.air = false; continue; }
    Object.assign(k, { x: c.x - 3, y: c.y + 6, z: c.z + (i ? 2 : -2) });
    carry(w, i, nearCart(w, i));
  }
}

function step(w: World, raw: Inputs): ReturnType<Sim['step']> {
  const { state: s } = w, dt = TICK;
  const inputs = [read(raw, 0), read(raw, 1), read(raw, 2)];
  s.time += dt;
  s.phaseTime += dt;
  s.legTime += dt;
  if (s.phase === 'travel') s.clock += dt;
  stepGust(w, dt);
  const leg = s.leg;
  stepCart(w, inputs[0], dt);
  if (s.leg !== leg) onArrive(w, leg);
  for (const i of KIDS) stepKid(w, i, inputs[i + 1], dt);
  stepFlights(w, dt);
  stepHelper(w, dt);
  stepDragon(w, dt);
  stepAnimals(w, dt);
  stars(w);
  castle(w);
  stepFinale(w, inputs, dt);
  const { events } = w;
  w.events = [];
  return events;
}

function onArrive(w: World, from: number): void {
  // What was not picked up comes along by itself, so both children always have the same.
  for (const g of w.state.gems) if (!g.taken && g.leg === from) takeGem(w, g.kid, g);
}

function castle(w: World): void {
  const { state: s } = w, isle = s.layout.islands[CASTLE];
  if (s.phase !== 'travel' || s.leg !== LEGS - 1 || s.cart.x < isle.x0 || s.cart.mode !== 'walk') return;
  if (!w.atCastle) {
    w.atCastle = true;
    w.events.push({ type: 'arrive', island: CASTLE });
    onArrive(w, LEGS - 1);
  }
  if (s.cart.x > isle.x0 + 9.5 && s.kids.every((k) => !k.present || k.mode === 'walk')) setPhase(w, 'treasure');
}

function stars(w: World): void {
  const { state: s } = w;
  if (s.phase !== 'travel') return;
  const near = (b: { x: number; y: number; z: number }, star: { x: number; y: number; z: number }, r: number): boolean =>
    Math.hypot(b.x - star.x, b.z - star.z) < r && Math.abs(b.y + 0.8 - star.y) < 2;
  for (const star of s.stars) {
    if (star.taken || star.leg < s.leg - 1 || star.leg > s.leg + 1) continue;
    if (!near(s.cart, star, 1.35) && !s.kids.some((k) => k.present && near(k, star, 1))) continue;
    star.taken = true;
    s.treasure++;
    w.events.push({ type: 'star', x: star.x, y: star.y, z: star.z });
  }
}

function stepGust(w: World, dt: number): void {
  const { state: s } = w, g = s.gust, strength = s.phase === 'travel' ? GUSTS[s.leg] : 0;
  g.time += dt;
  if (g.phase === 'calm') {
    w.gustWait -= dt;
    const onBridge = !!groundAt(w, s.cart.x, s.cart.z)?.row;
    if (w.gustWait > 0 || !strength || !onBridge) return;
    Object.assign(g, { phase: 'warn', time: 0, dir: w.rng() < 0.5 ? -1 : 1, strength });
    w.events.push({ type: 'gust', phase: 'warn', dir: g.dir });
  } else if (g.phase === 'warn' && g.time > GUST_TIME.warn) {
    g.phase = 'blow';
    g.time = 0;
    w.events.push({ type: 'gust', phase: 'blow', dir: g.dir });
  } else if (g.phase === 'blow' && g.time > GUST_TIME.blow) {
    g.phase = 'calm';
    g.time = 0;
    w.gustWait = GUST_TIME.calmMin + w.rng() * GUST_TIME.calmMore;
  }
}

function stepDragon(w: World, dt: number): void {
  const { state: s } = w, d = s.dragon;
  const go = (mode: typeof d.mode): void => {
    d.mode = mode;
    d.modeTime = 0;
    w.events.push({ type: 'dragon', mode });
  };
  d.modeTime += dt;
  d.tickle = approach(d.tickle, 0, dt * 1.5);
  if (d.mode === 'asleep' && s.leg === 5 && s.legTime > 1.2) {
    // Its back is no road any more. Whoever is still on it gets a cloud.
    const back = s.layout.bridges[4], isle = s.layout.islands[5];
    for (const row of back.routes[0].rows) for (const c of row.cells) putGround(w, c.x, c.z, null);
    for (const i of KIDS) {
      const k = s.kids[i];
      if (k.present && k.mode === 'walk' && k.x < isle.x0) carry(w, i, { x: isle.x0 + 3, y: isle.top, z: isle.cz + (i ? 2.2 : -2.2) });
    }
    go('waking');
  } else if (d.mode === 'waking' && d.modeTime > WAKE_SECONDS) go('flying');
  else if (d.mode === 'flying' && s.phase === 'party') go('party');
}
