/** Every number worth turning. Units: blocks, seconds. */
export const KID = {
  speed: 5.4, accel: 34, radius: 0.35, hop: 6.2, gravity: 21,
  reachPlace: 6.5,      // how far a block is thrown
  reachHeap: 2.7, reachPlay: 2.0,
  repeat: 0.27,         // holding A keeps going at this pace
  minGap: 0.09,
  edgeHold: 1.0,        // pushing against a rim this long before stepping off it
  autoWalk: 1.1,        // a press with nothing in reach walks towards the job for this long
};
export const FLIGHT = { cell: 0.48, pass: 0.75, gold: 0.7, helper: 0.4 };
export const COMBO = { window: 0.6, gap: 3, gold: 2 };
export const TOY_KICK = { spring: 13, geyser: 11.5, mushroom: 9.5, bell: 0, snowman: 0 } as const;
export const CART = {
  accel: 8.5, drag: 1.5, iceDrag: 0.45, brake: 7, max: 5.6, radius: 0.8,
  bumpSpeed: 3.1, kick: 1.5, camber: 0.8, gust: 3.6, teeter: 2.6, margin: 0.2,
  pusher: 1.55,         // the grown-up walks this far behind
  autoSpeed: 3.3,
  idleAfter: 6, stuckAfter: 8,
};
/** Wind per leg. */
export const GUSTS = [0, 0.7, 1, 0.9, 0.5, 0.9];
export const GUST_TIME = { warn: 1.1, blow: 1.3, calmMin: 4.5, calmMore: 3 };
/** The helper bird keeps the bridge at least this far along: (legTime - wait) / span, by how many children play. */
export const HELP_BY_KIDS = [{ wait: 3, span: 32 }, { wait: 14, span: 42 }, { wait: 22, span: 42 }];
/** Seconds on the crew's clock for a block the bird laid: about what it saves. Without it an idle crew would beat a busy one. */
export const HELPER_COSTS = 1;
export const FALL = { depth: 6, back: 1.35 };
export const LAUNCH_SECONDS = 2.6;
export const WAKE_SECONDS = 4;
export const GEMS_PER_ISLAND = 3;
