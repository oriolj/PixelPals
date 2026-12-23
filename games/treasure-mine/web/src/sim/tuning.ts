/** Every number of the simulation. Cells and seconds, except the ride (blocks and seconds). */
export const T = {
  kid: {
    half: 0.3, height: 0.8, speed: 2.9, swim: 2.5, accel: 26, gravity: 22, jump: 7, flap: 4.2,
    lift: 3.1, softFall: 4.6, longFall: 1.3, reach: 0.14,
    stroke: 0.3, whackCooldown: 0.42, whackPower: 4, buffer: 0.3, align: 5,
  },
  cart: { max: 4.4, accel: 7, brake: 9, coast: 2.2, lay: 0.45, beat: 0.42, drill: 0.16, bumpAt: 2.4 },
  gem: { popTime: 0.35, speed: 7, bankRange: 1.6, bankGap: 0.13, patience: 8, hop: 7 },
  animal: { speed: 5, gap: 0.75 },
  kidLight: 1.35,
  /** A shy find starts to sparkle when nobody has found anything for this long. */
  hintAfter: 6,
  mole: { from: 32, every: 2, idle: 9.5, dig: 0.7, stay: 1.8 },
  gateOpens: 2.2,
  /** Then a moment to see the fossil come alive. */
  admire: 0.4,
  /** Seconds between two finds that jump out by themselves when the gate opens. */
  sweep: 0.13,
  blast: { fuse: 1.7, chainFuse: 0.34, push: 8, toss: 5, tumble: 0.9, soot: 4, slow: 0.45, slowEvery: 1.6, fly: 0.62 },
  ride: {
    length: 740, base: 8.8, balanced: 3.2, slope: 6, steer: 7, force: 8, drag: 2.4,
    window: 0.34, reachCooldown: 0.2, firstGem: 26, gravity: 26,
  },
  room: { from: 1.2, cooldown: 0.16, repeat: 0.24, holdAfter: 0.35, lazy: 1.4, auto: 0.6, autoGrownup: 2.1, admire: 2.6 },
  party: { bossFrom: 12, anyFrom: 20, end: 25 },
} as const;
