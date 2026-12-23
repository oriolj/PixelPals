/** Every number that shapes the feel. Metres, seconds, radians. */

export const HILL = {
  clearStart: 42,          // nothing before this
  clearEnd: 34,            // nothing in the last metres
  pathClear: 3.5,          // no tree or rock closer than this to the good line
  kidClear: 1.3,           // nor to the kids' lines: they meet trees only when they wander
  obstacleGap: 2.6,        // between two obstacles
  obstacleMaxX: 9,
  snowEvery: 8.5,
  itemEvery: 15,           // about one item per kid each 1.4 s, in little groups
};

export const BALL = {
  startSpeed: 4,
  easeIn: 5,               // seconds from startSpeed to cruise
  cruise: 10.3,            // m/s at the top of the round
  cruiseGain: 1.5,         // extra by the end of the round
  roundGain: 0.25,         // extra per round
  leanFast: 0.9, leanSlow: 1.4, // stick up / down
  accel: 7, brake: 6,
  sideSpeed: 6.8,
  sideRate: 3.4,           // 1/s towards the wanted side speed when small...
  sideHeavy: 0.55,         // ...divided by 1 + this * (r - start radius)
  edgeGap: 1.2,            // a sled always fits between the ball and the edge
  contact: 0.75,           // fraction of r that touches trees and rocks
  bounce: 0.25, nudge: 2.5, bumpSpeed: 2.5, bumpAgain: 0.8,
  shed: 0.94,
  ghostAfter: 2,           // leaning on the same tree this long lets the ball through
  snowGain: 0.105,         // r^2 gained per metre of heap radius
  rollGain: 0.0012,        // r^2 gained per metre rolled
  heaveBurst: 5.5, heaveCooldown: 1.5, heaveFade: 1.6, heaveBreaks: 0.15,
  wallLean: 0.8,
};

export const SLED = {
  radius: 0.6,
  maxX: 10.4,
  sideSpeed: 9.2, sideRate: 15, airRate: 9,
  beside: 2,               // rest: this far ahead of the ball's centre
  noseGap: 2.6,            // extra room when passing in front of (or behind) the ball
  shiftAhead: 5, shiftBehind: 5.5,
  followRate: 5, followSpeed: 11,
  homeAfter: 1.6, homeSpeed: 3,
  gravity: 20, jumpV: 8, rampV: 10.5,
  rampCatch: 2.5,          // lower than this over the lip still counts as using the ramp
  rampMargin: 0.7,
  buffer: 0.18, coyote: 0.15, minSpinTime: 0.35,
  clearHeight: 0.9,        // above this a sled flies over trees, rocks and walls
  magnetX: 3.4, magnetS: 3.2, magnetSpeed: 13, grab: 1.5,
  groundItemReach: 3.4,    // a hopping kid still collects what lies on the snow
  airItemReach: 1.4,
  bumpAgain: 0.6,
};

export const TURBO = {
  every: 85,               // metres between pairs of pads on the kids' lines
  halfWidth: 2, halfLength: 2,
  seconds: 2,
  burst: 3.5, extra: 6,    // m/s for the ball: at once, and while it lasts
  ahead: 4,                // metres a sled darts forward
};

export const GATE = {
  bellReach: 3.4, bellAhead: 7,
  autoBell: 13,            // an absent kid's bell rings when the ball is this close
  wait: 2.5,               // the ball waits at most this long
  openTime: 0.5, passable: 0.5,
};

export const BAG = { min: 4, max: 9 };
export const STARS = { item: 1, starItem: 3, twin: 10, wall: 3, gate: 5 };

export const COAST = 14; // metres the ball rolls on past the end of a round
/** Each stored ball relative to the one under it, so the pile looks like a snowman. */
export const PILE = { baseMin: 1.5, min: 0.62, max: 0.8 };

export const DECORATE = {
  turnSpeed: 1.7, turnRate: 6, autoTurn: 0.3,
  cursorX: 1.5, cursorV: 0.7, vMin: 0.06, vMax: 0.98,
  endAfterEmpty: 2, idleEnd: 90, hardEnd: 300, startGuard: 1,
  stickEvery: 0.6,         // a masher sees every thing land; one press waits its turn
  spotU: 0.22, spotV: 0.06,
};
export const PARTY_MIN = 6;
