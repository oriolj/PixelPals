/** Every number that shapes the feel. Blocks, seconds, radians. */

export const BUILD = {
  rowSpeed: 2 / 1.2,       // the whole row of crates in 1.2 s
  stickDead: 0.15, crateRate: 7, // a free stick lets the nearest crate pull the builder in
  minGap: 0.2, holdEvery: 0.45,
  autoEvery: 1.5,          // an empty or resting seat
  restAfter: 5,
  helpAfter: 9, helpEvery: 2.5, // for a kid who moves but never presses
  tossFade: 0.3,
  endWait: 1,
};

export const HOOK = {
  speedX: 2.4, speedY: 1.8, accel: 5,
  period: 2.2, damping: 1.3,
  fit: 1.3, fitGrow: 0.05, // radius, and how much it grows per second on the same piece
  bounce: 0.7,
  restAfter: 10,
  autoDrop: 7,             // the game itself lets go about this long after the piece appeared
  magnetFrom: 14, magnetFull: 20, dropsAlone: 23,
};

export const WALK = {
  long: 1.4, short: 0.55, jump: 2.7,
  jumpWindow: 0.15,        // both legs lifted within this
  hurried: 0.25,           // the other leg sooner than this makes a short step
  maxSpeed: 4.5, pull: 3.2, rate: 9, maxPending: 4.2,
  brake: 3, creep: 0.8,    // slowing down for a station
  hop: 1.7,                // height of a jump
  footX: 1.4,
  nudgeRate: 2.2, nudgeHome: 0.4,
  stickRate: 12,
};

export const LEG = {
  restAfter: 5,
  answer: 0.5, answerMin: 0.27, // an empty leg answers the other one this much later
  alone: 0.9,              // and goes by itself when there is nothing to answer
  kickWait: 1,
};

export const GROOVE = { even: 0.3, rise: 0.12, fall: 0.18, quietAfter: 1.3, quietFall: 0.25 };

export const LEAN = {
  tip: 0.3, damping: 1.2,  // gently unstable
  stomp: 0.3, calm: 0.75,  // push of one stomp, and how much of it the groove takes away
  pull: 1.5,               // the grown-up's aim
  selfPull: 3,             // balancing by itself
  sitGap: 12, held: 0.85,  // no bump this soon after the last one: the lean stops here
  homeRate: 3,
  sitTap: 0.25,            // a stomp on its bottom shortens the sit
};

export const HANDS = {
  stickRate: 9, cursor: 1.8,
  reach: 0.35, growAfter: 8, grow: 0.05,
  magnetAfter: 12, magnetRate: 0.5, aloneAfter: 20,
  catchReach: 0.5, lampReach: 0.5,
  restAfter: 10, autoSpeed: 1.6, autoAfter: 1.2, autoNear: 0.12,
  gripFade: 0.25,
  swayRate: 0.9,
};

export const ROAD = {
  first: 6, afterStation: 22, beforeStation: 5,
  padX: 2.2, padReach: 4, padPassed: 2,
  puddles: 2, puddleR: 1.3,
};

export const TASK = { settle: 0.7, yawRate: 4.5 };
export const NIGHT = { stars: 12, autoEvery: 2.6 };
