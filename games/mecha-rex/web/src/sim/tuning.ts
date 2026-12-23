/** Every number of the game. */
export const T = {
  mechaSpeed: 6.5, chargeSpeed: 17, chargeTime: 0.7, chargeCooldown: 1.6,
  stompTime: 0.55, stompAt: 0.2, stompRadius: 9, stompMax: 140,
  swipeTime: 0.55, swipeAt: 0.2, swipeRadius: 11, swipeMax: 170,
    cursorSpeed: 30, cursorRange: 34, snapRadius: 9,
  // Both children remove the same: 40 voxels a shot every 0.5 s = 8 voxels every 0.1 s.
  missileEvery: 0.8, missileFlight: 0.55, missileRadius: 3, missileMax: 24,
  laserHold: 0.5, laserEvery: 6, laserRadius: 3, laserMax: 3,
  idleAfter: 5, idleEvery: 3, absentEvery: 1.1,
  gravity: 26,
  // the super: about 20 s of shooting, under a minute of doing nothing
  powerIdle: 1 / 55, powerShot: 0.024, powerBeam: 0.03, superWait: 4, superRadius: 14, megaTime: 2.4, superSlow: 2.2,
  debrisMax: 1200, rubbleMax: 2800, bodyVoxMax: 2400,
  slowTime: 1.1, slowScale: 0.4, slowCooldown: 14, slowSize: 260,
  runMin: 240, early: 0.92,
};
