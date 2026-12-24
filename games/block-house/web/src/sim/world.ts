/** What every part of the simulation shares: the state, this tick's events and private memory. */
import type { Rng } from '@shared/rng.ts';
import { KIDS, LOADS_CREATURE, LOADS_PER_DAY, YARD, BUILD_MIN_Z, type Building, type GameEvent, type GameState, type KidIndex, type Part, type SeatInput, type Walker } from '../contract.ts';
import { clamp, dist } from './util.ts';

export const NEUTRAL: SeatInput = { x: 0, y: 0, a: false, aPressed: false, startPressed: false };

export interface KidMemory { cooldown: number; repeat: number; placeIn: number; lastBoulderHit: number; tickled: number; dirX: number; dirZ: number }
export interface World {
  s: GameState;
  rng: Rng;
  events: GameEvent[];
  nextId: number;
  /** Seats somebody holds this tick. The wolf works for the children who are missing. */
  held: [boolean, boolean, boolean];
  /** The wolf may help the children who are here. */
  helper: boolean;
  /** Cells of today per part, in building order. */
  todo: Record<Part, number[]>;
  kids: [KidMemory, KidMemory];
  grownup: { swayV: number; aim: number; wait: number; flashIn: number; tickled: number };
  wolf: { bag: number; kid: KidIndex; hitIn: number; placeIn: number };
  rushIn: number; aloneFor: number; completeFor: number;
  spawnIn: number; spawned: number;
  choice: { shown: number[]; flick: number[]; moved: boolean[]; cycleIn: number[]; order: number[][] };
  gifts: number;
  smash: { kx: number; kz: number; hitIn: number; coolIn: [number, number, number]; helpIn: [number, number]; slowIn: number; offIn: number; crumbleIn: number; over: number; stars: number };
}

export const emit = (w: World, e: GameEvent): void => { w.events.push(e); };
export const site = (w: World): Building => (w.s.phase === 'build' ? w.s.creature : w.s.house);
export const minZ = (w: World): number => (w.s.phase === 'build' || w.s.phase === 'choose' ? BUILD_MIN_Z : YARD.minZ);
export const loads = (w: World): number => (w.s.phase === 'build' ? LOADS_CREATURE : LOADS_PER_DAY);
export const pieces = (w: World): number => (w.s.phase === 'build' ? 2 : 3);

export function sortTodo(w: World): void {
  const todo: World['todo'] = { kid0: [], kid1: [], piece0: [], piece1: [], piece2: [], gift: [] };
  const b = site(w), day = w.s.phase === 'build' ? 0 : w.s.round;
  b.plan.forEach((c, i) => { if (c.day === day) todo[c.part].push(i); });
  w.todo = todo;
}

type By = Extract<GameEvent, { type: 'place' }>['by'];
export function placeCells(w: World, cells: number[], by: By, from: { x: number; y: number; z: number }): void {
  const b = site(w), fresh = cells.filter((i) => !b.built[i]);
  for (const i of fresh) b.built[i] = true;
  emit(w, { type: 'place', by, creature: w.s.phase === 'build', cells: fresh, x: from.x, y: from.y, z: from.z });
}

/** One load of a child's blocks grows their half of the building. */
export function deliver(w: World, kid: KidIndex, by: By, from: { x: number; y: number; z: number }): void {
  const k = w.s.kids[kid], n = loads(w), list = w.todo[`kid${kid}`];
  if (k.delivered >= n) return;
  const cells = list.slice(Math.floor((k.delivered * list.length) / n), Math.floor(((k.delivered + 1) * list.length) / n));
  k.delivered++;
  placeCells(w, cells, by, from);
}

/** How far the children's part is, 0..1. */
export const progress = (w: World): number => (w.s.kids[0].delivered + w.s.kids[1].delivered) / (2 * loads(w));
export const kidsDone = (w: World): boolean => KIDS.every((k) => w.s.kids[k].delivered >= loads(w));

/** Keeps feet in the yard and out of trees and rocks. */
export function keepIn(w: World, p: { x: number; z: number }, r: number): void {
  for (const n of w.s.nodes) {
    if (n.gone) continue;
    const d = dist(p, n), min = n.r + r;
    if (d >= min) continue;
    const dx = d > 1e-4 ? (p.x - n.x) / d : 0, dz = d > 1e-4 ? (p.z - n.z) / d : 1;
    p.x = n.x + dx * min; p.z = n.z + dz * min;
  }
  p.x = clamp(p.x, YARD.minX, YARD.maxX);
  p.z = clamp(p.z, minZ(w), YARD.maxZ);
}

export function act(a: Walker, action: Walker['action']): void { a.action = action; a.actionTime = 0; }
