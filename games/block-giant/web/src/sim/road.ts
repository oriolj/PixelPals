import {
  KIDS, LAMPS, PADS, TASK_COUNT, roadX, stationS,
  type KidIndex, type Lamp, type Pad, type Puddle,
} from '../contract.ts';
import type { Rng } from '@shared/rng.ts';
import { ROAD, WALK } from './tuning.ts';
import { sideOf } from './util.ts';
import type { World } from './world.ts';

/** Everything along the way, clear of the stations and of the jobs that spill onto the road. */
export function buildRoad(rng: Rng): { pads: Pad[]; lamps: Lamp[]; puddles: Puddle[] } {
  const pads: Pad[] = [], lamps: Lamp[] = [], puddles: Puddle[] = [];
  let side = rng() < 0.5 ? -1 : 1;
  for (let segment = 0; segment <= TASK_COUNT; segment++) {
    const from = segment === 0 ? ROAD.first : stationS(segment - 1) + ROAD.afterStation;
    const length = stationS(segment) - ROAD.beforeStation - from;
    for (let i = 0; i < PADS; i++) {
      const s = from + (length * (i + 0.5)) / PADS + (rng() - 0.5);
      for (const kid of KIDS) {
        pads.push({ id: pads.length, kid, s, x: roadX(s) + sideOf(kid) * (ROAD.padX + rng() * 0.5), open: -1 });
      }
    }
    for (let i = 0; i < LAMPS; i++) {
      // Either out to the side or up in the corner: both are easy with arrow keys too.
      const high = rng() < 0.6;
      const ax = side * (high ? 0.5 + rng() * 0.3 : 0.6 + rng() * 0.2);
      const s = from + (length * (i + 0.8)) / LAMPS;
      lamps.push({ id: lamps.length, s, ax, ay: high ? 0.45 + rng() * 0.35 : 0.1 + rng() * 0.15, lit: -1 });
      side = -side;
    }
    for (let i = 0; i < ROAD.puddles; i++) {
      const s = from + (length * (i + 0.2 + rng() * 0.6)) / ROAD.puddles;
      puddles.push({ id: puddles.length, s, x: roadX(s) + (rng() * 2 - 1) * 2.6, r: ROAD.puddleR });
    }
  }
  return { pads, lamps, puddles };
}

/** A foot lands: this kid's next flower opens, puddles splash. */
export function treadOn(w: World, kid: KidIndex): void {
  const { giant, pads, puddles } = w.state;
  const pad = pads.find((p) => p.kid === kid && p.open < 0);
  if (pad && Math.abs(pad.s - giant.s) <= ROAD.padReach) bloom(w, pad);
  const x = footX(w, kid);
  for (const p of puddles) {
    if (Math.hypot(p.x - x, p.s - giant.s) < p.r + 0.8) w.events.push({ type: 'splash', kid, x: p.x, s: p.s });
  }
}

export const footX = (w: World, kid: KidIndex) => w.state.giant.x + sideOf(kid) * WALK.footX;

/** What was walked past opens and lights by itself. */
export function passThings(w: World): void {
  const { giant, pads, lamps, time } = w.state;
  for (const pad of pads) if (pad.open < 0 && giant.s > pad.s + ROAD.padPassed) bloom(w, pad);
  for (const lamp of lamps) {
    if (lamp.lit >= 0 || giant.s <= lamp.s) continue;
    lamp.lit = time;
    w.events.push({ type: 'lamp', x: lamp.ax, y: lamp.ay, s: lamp.s, missed: true });
  }
}

function bloom(w: World, pad: Pad): void {
  pad.open = w.state.time;
  w.events.push({ type: 'bloom', kid: pad.kid, x: pad.x, s: pad.s });
}
