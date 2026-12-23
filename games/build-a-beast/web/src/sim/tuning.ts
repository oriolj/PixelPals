/** Every number of the game. Seconds, units, radians. Arrays are per figure (0..2). */
export const BUILD = {
  cubesPerKid: [14, 18, 22],     // every child gets exactly this many
  onFloor: 3,                    // cubes of one child lying around at once
  spawnFirst: 0.6, spawnSoon: 0.8, spawnEvery: 2.3, // the first two come soon, then a steady rain
  fallFrom: 13, gravity: 30,
  silly: 0.16,                   // chance of a cube in a colour the figure does not have
  stripeShare: 0.08,             // at most this share of a figure keeps a wrong colour
  stripeMinColour: 18,           // only big areas get stripes: never an eye or a beak
  bonusCount: 6,
};
export const KID = {
  speed: 9, accel: 60, radius: 0.6,
  grab: 3.2,                     // A picks up the nearest own cube within this
  autoGrab: 1.5, autoGrabTime: 0.9, // standing on a cube picks it up without A
  reach: 2.6,                    // this close to the turntable the cube opens by itself
  callStep: 4, callTime: 0.35,
  carryLimit: 7,                 // a child who carries and stops: the cube leaves by itself
  hopSpeed: 7, hopGravity: 26,
};
/** How long a cube waits before it jumps by itself: with a child who is busy elsewhere, and with nobody. */
export const IMPATIENT = {
  busy: 8, absent: 3, wiggle: 1,
  idle: 4, idleAfter: 2,         // after two in a row that jumped alone the child is just watching
};
export const FLIGHT = { gap: 0.11, time: 0.55, backTime: 0.95, arc: 3.2, backArc: 7 };
export const TURN = { speed: 1.7, accel: 6, drag: 3.5, autoAfter: 6 };
export const CRANE = {
  /** Share of the small blocks in place when piece k of n comes. */
  at: { 1: [0.4], 2: [0.3, 0.7], 3: [0.2, 0.5, 0.8] } as Record<number, number[]>,
  bring: 1.6, highLift: 14, lift: 4.5, drop: 0.32, bounce: 0.8,
  sway: [2.6, 3.2, 3.8], swaySpeed: [1.7, 2, 2.3],
  okYaw: 0.5, okSway: 1.5, perfectYaw: 0.22, perfectSway: 0.65,
  helpTries: 2, helpAfter: 14, autoDropAfter: 22, // after this the crane helps, then does it alone
  soloDelay: 2.5,                                 // without a grown-up: a look at the piece first
};
export const DECORATE = { max: 60, idle: 15, minStart: 1.5, cursorSpeed: 1.1, cooldown: 0.14, perSeat: 16, paintRadius: 1.8 };
export const RIDE = {
  speed: 14, length: 448, first: 45, last: 25,   // no targets in the first and last units
  targets: 12,                                   // per child
  steer: 40, maxVx: 11, drag: 4, half: 6,        // the beast is wide: its middle stays within this
  jump: 11, gravity: 27,
  behind: 3, ahead: 26,                          // a trick reaches targets in this window
  duetWindow: 0.4, duetRest: 0.9,
  starX: 2.6, starS: 1.6, starH: 1.5,
  puddles: 5,
};
export const PARADE = { speed: 5, startAfter: 4, pressAfter: 35, max: 60 };
