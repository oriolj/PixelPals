/** The whole game: pure, seeded, 60 Hz. */
import { createRng } from '@shared/rng.ts';
import {
  D, H, PARTY_SECONDS, RUN_SECONDS, STARS, SUPER_MAX, TAIL_NODES, TICK, W,
  type GameEvent, type GameState, type Inputs, type Present, type SeatInput, type Setting, type Sim, type Weapon,
} from '../contract.ts';
import { bodyVolumes, moveTail } from './body.ts';
import { buildCity } from './city.ts';
import { createSpecials } from './specials.ts';
import { CHUNKS, idx } from './grid.ts';
import { createDebris, createRubble, Physics } from './physics.ts';
import { T } from './tuning.ts';

export const START = { x: 106, z: 240 };
/** Walking away it turns a shoulder to us, so the snout and the tail still show. */
const lean = (heading: number) => 0.6 * Math.max(0, -Math.cos(heading));
const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));
const axis = (v: number | undefined) => (Number.isFinite(v) ? clamp(v!, -1, 1) : 0);
const weapon = (x: number): Weapon => ({ present: true, cx: x, cz: START.z - 16, tx: x, ty: 1, tz: START.z - 16, locked: false, cooldown: 0, beam: 0, idle: 0, destroyed: 0, shots: 0, power: 0, full: 0, mega: 0, supers: 0, superDestroyed: 0 });

export function createSim(seed: number, present: Present, setting: Setting): Sim {
  const rng = createRng(seed);
  const { info, ...city } = buildCity(rng);
  const state: GameState = {
    phase: 'play', time: 0, partyTime: 0, done: false, present: [...present] as Present, setting,
    ...city, versions: new Uint32Array(CHUNKS).fill(1),
    bodies: [], debris: createDebris(T.debrisMax), rubble: createRubble(T.rubbleMax),
    mecha: { x: START.x, z: START.z, heading: Math.PI, face: Math.PI + 0.6, speed: 0, walk: 0, stomp: 0, swipe: 0, charge: 0, tail: new Float32Array(TAIL_NODES * 2) },
    weapons: [weapon(START.x - 10), weapon(START.x + 10)], missiles: [],
    destroyed: 0, stars: 0, clearedAt: null, earned: 0, slow: 0,
    rocket: null, wheel: null, flood: null, geyser: null, show: null, fuse: null, blackout: null,
  };
  const physics = new Physics(state, info, rng);
  const events = () => physics.events;
  const specials = createSpecials(state, physics, rng);
  state.mecha.face = state.mecha.heading + lean(state.mecha.heading);
  moveTail(state.mecha, 1, true);
  let tick = 0, counted = 0, chargeWait = 0, partyWait = 0, laserOn = false;

  /** The child's cursor snaps to the nearest thing still standing. */
  function snap(w: Weapon): void {
    w.locked = false;
    const cx = Math.floor(w.cx), cz = Math.floor(w.cz);
    for (let r = 0; r <= T.snapRadius && !w.locked; r++) {
      let best = Infinity;
      for (let dz = -r; dz <= r; dz++) for (let dx = -r; dx <= r; dx += Math.abs(dz) === r ? 1 : 2 * r || 1) {
        const x = cx + dx, z = cz + dz;
        if (x < 0 || x >= W || z < 0 || z >= D || dx * dx + dz * dz >= best) continue;
        let top = -1;
        for (let y = H - 1; y >= 0; y--) if (state.vox[idx(x, y, z)]) { top = y; break; }
        if (top < 0) continue;
        let y = Math.min(top, Math.max(1, Math.floor(top * 0.4)));
        while (y > 0 && !state.vox[idx(x, y, z)]) y--;
        while (!state.vox[idx(x, y, z)]) y++;
        best = dx * dx + dz * dz;
        w.tx = x + 0.5; w.ty = y + 0.5; w.tz = z + 0.5; w.locked = true;
      }
    }
    if (!w.locked) { w.tx = w.cx; w.ty = 0.5; w.tz = w.cz; }
  }

  function fireMissile(n: 0 | 1): void {
    const w = state.weapons[n], m = state.mecha;
    const sx = m.x - Math.cos(m.heading) * 8, sy = 12.5, sz = m.z + Math.sin(m.heading) * 8; // the rack on its left shoulder
    state.missiles.push({ x: sx, y: sy, z: sz, sx, sy, sz, tx: w.tx, ty: w.ty, tz: w.tz, t: 0, dur: T.missileFlight, owner: n, big: false });
    w.cooldown = T.missileEvery; w.shots++;
    charge(n, T.powerShot);
    events().push({ type: 'missile', owner: n });
  }

  function charge(n: 0 | 1, amount: number): void {
    const w = state.weapons[n];
    if (w.power >= 1 || w.mega > 0 || state.missiles.some((s) => s.big && s.owner === n)) return;
    w.power = Math.min(1, w.power + amount);
    if (w.power >= 1) events().push({ type: 'ready', owner: n });
  }

  /** The same super for both: a bomb that takes a district, or a beam that sweeps one. */
  function unleash(n: 0 | 1): void {
    const w = state.weapons[n], m = state.mecha;
    w.power = 0; w.full = 0; w.supers++; spent[n] = 0;
    events().push({ type: 'super', owner: n, x: w.tx, y: w.ty, z: w.tz });
    state.slow = Math.max(state.slow, T.superSlow);
    if (n === 1) { w.mega = T.megaTime; aim = { x: w.tx, z: w.tz }; return; }
    state.missiles.push({ x: m.x, y: 16, z: m.z, sx: m.x, sy: 16, sz: m.z, tx: w.tx, ty: 2, tz: w.tz, t: 0, dur: 1.3, owner: 0, big: true });
  }

  /** The mega laser rakes an arc through the target; 24 bites of it. */
  let aim = { x: 0, z: 0 };
  function sweep(): void {
    const w = state.weapons[1], m = state.mecha;
    if (w.mega <= 0) return;
    const before = w.mega;
    w.mega = Math.max(0, w.mega - TICK);
    const f = 1 - w.mega / T.megaTime;
    const dx = aim.x - m.x, dz = aim.z - m.z, far = Math.max(14, Math.hypot(dx, dz)), a = Math.atan2(dx, dz) + (f - 0.5) * 1.8;
    w.tx = m.x + Math.sin(a) * far; w.tz = m.z + Math.cos(a) * far; w.ty = 3;
    if (w.mega <= 0) topUp(1, aim.x, aim.z);
    if (Math.floor((before / T.megaTime) * 24) === Math.floor((w.mega / T.megaTime) * 24)) return;
    // half at the target, half nearer and farther, so the whole fan is raked
    let got = 0;
    const each = SUPER_MAX / 24;
    for (const k of [1, 0.66, 1.3]) if (got < each) got += physics.blast(m.x + Math.sin(a) * far * k, 3, m.z + Math.cos(a) * far * k, 5, Math.ceil(each - got), 15);
    credit(1, got);
    events().push({ type: 'boom', x: w.tx, y: 3, z: w.tz, size: 1.4 });
  }

  function credit(n: 0 | 1, got: number): void {
    const w = state.weapons[n];
    w.destroyed += got; w.superDestroyed += got; spent[n] += got;
  }
  /** Whatever a super did not find where it went comes off the buildings round about, so both bite alike. */
  function topUp(n: 0 | 1, x: number, z: number): void {
    const left = Math.round(SUPER_MAX - spent[n]);
    if (left > 0) credit(n, physics.blast(x, 4, z, 30, left, 24));
  }
  const spent = [0, 0];

  function weapons(inputs: Inputs): void {
    const m = state.mecha;
    for (const n of [0, 1] as const) {
      const w = state.weapons[n], seat = n + 1, i = inputs[seat];
      w.present = state.present[seat];
      const x = axis(i?.x), y = axis(i?.y);
      const playing = !!i && (i.a || i.aPressed || Math.hypot(x, y) > 0.15);
      w.idle = playing ? 0 : w.idle + TICK;
      w.cooldown = Math.max(0, w.cooldown - TICK);
      w.beam = Math.max(0, w.beam - TICK);
      const auto = !w.present || !i || w.idle > T.idleAfter;
      if (Math.hypot(x, y) > 0.15) { w.cx += x * T.cursorSpeed * TICK; w.cz += y * T.cursorSpeed * TICK; }
      // an idle cursor drifts beside the mecha, never far from the picture
      else if (auto) { w.cx += (m.x + (n ? 12 : -12) - w.cx) * TICK; w.cz += (m.z - 14 - w.cz) * TICK; }
      const dx = w.cx - m.x, dz = w.cz - m.z, l = Math.hypot(dx, dz);
      if (l > T.cursorRange) { w.cx = m.x + (dx / l) * T.cursorRange; w.cz = m.z + (dz / l) * T.cursorRange; }
      w.cx = clamp(w.cx, 1, W - 2); w.cz = clamp(w.cz, 1, D - 2);
      if ((tick + n * 3) % 6 === 0 && w.mega <= 0) snap(w);
      charge(n, T.powerIdle * TICK);
      if (w.power >= 1) {
        // a press lets it off; left alone it goes by itself
        w.full += TICK;
        if ((i?.aPressed && w.full > 0.3) || w.full > (auto ? 1.5 : T.superWait)) { if (i?.aPressed) w.idle = 0; unleash(n); continue; }
      }
      if (n === 1 && w.mega > 0) continue;
      let fire = !!i && (i.a || i.aPressed);
      if (i?.aPressed) w.idle = 0;
      if (auto && w.locked) fire ||= (tick + n * 33) % Math.round((w.present && i ? T.idleEvery : T.absentEvery) * 60) === 0;
      if (!fire) continue;
      if (n === 0) { if (w.cooldown <= 0) fireMissile(n); }
      else { if (w.beam <= 0) w.shots++; w.beam = T.laserHold; }
    }
    sweep();
    const laser = state.weapons[1];
    if (laser.beam > 0 !== laserOn) { laserOn = laser.beam > 0; events().push({ type: 'laser', on: laserOn }); }
    if (laserOn) charge(1, T.powerBeam * TICK);
    if (laserOn && tick % T.laserEvery === 0 && laser.mega <= 0) {
      laser.destroyed += physics.blast(laser.tx, laser.ty, laser.tz, T.laserRadius, T.laserMax, 8);
      snap(laser);
    }
    for (let k = state.missiles.length - 1; k >= 0; k--) {
      const s = state.missiles[k];
      s.t += TICK;
      const f = Math.min(1, s.t / s.dur);
      s.x = s.sx + (s.tx - s.sx) * f;
      s.y = s.sy + (s.ty - s.sy) * f + Math.sin(f * Math.PI) * (s.big ? 22 : 9);
      s.z = s.sz + (s.tz - s.sz) * f;
      if (f < 1) continue;
      state.missiles.splice(k, 1);
      const w = state.weapons[s.owner];
      if (s.big) {
        credit(s.owner, physics.blast(s.tx, 3, s.tz, T.superRadius, SUPER_MAX, 19));
        topUp(s.owner, s.tx, s.tz);
        physics.kick(s.tx, s.tz, T.superRadius + 4, 120);
        state.slow = Math.max(state.slow, T.superSlow * 0.7);
        events().push({ type: 'boom', x: s.tx, y: 3, z: s.tz, size: 6 });
      } else {
        w.destroyed += physics.blast(s.tx, s.ty, s.tz, T.missileRadius, T.missileMax, 12);
        events().push({ type: 'boom', x: s.tx, y: s.ty, z: s.tz, size: 1 });
      }
      snap(state.weapons[s.owner]);
    }
  }

  /** Without a driver the mecha wanders towards whatever is still standing nearby. */
  function autopilot(): SeatInput {
    const m = state.mecha;
    let best: { x: number; z: number } | null = null, score = 0;
    for (const s of state.structures) {
      if (s.kind === 'deck' || s.alive < 40) continue;
      const x = (s.x0 + s.x1) / 2, z = (s.z0 + s.z1) / 2, v = s.alive / (100 + (x - m.x) ** 2 + (z - m.z) ** 2);
      if (v > score) { score = v; best = { x, z }; }
    }
    const dx = best ? best.x - m.x : 0, dz = best ? best.z - m.z : 0, l = Math.hypot(dx, dz) || 1;
    return { x: (dx / l) * 0.6, y: (dz / l) * 0.6, a: false, aPressed: l < 8 && tick % 90 === 0, bPressed: false };
  }

  function drive(input: SeatInput | null): void {
    const m = state.mecha;
    const i = state.present[0] && input ? input : autopilot();
    let x = axis(i.x), y = axis(i.y);
    const l = Math.hypot(x, y);
    if (l > 1) { x /= l; y /= l; }
    const moving = l > 0.15;
    chargeWait -= TICK;
    if (moving) {
      const want = Math.atan2(x, y);
      m.heading += Math.atan2(Math.sin(want - m.heading), Math.cos(want - m.heading)) * Math.min(1, TICK * 9);
    }
    if (i.aPressed && m.stomp <= 0) m.stomp = T.stompTime;
    if (i.bPressed) {
      if (moving && chargeWait <= 0) { m.charge = T.chargeTime; chargeWait = T.chargeCooldown; events().push({ type: 'charge' }); }
      else if (!moving && m.swipe <= 0) { m.swipe = T.swipeTime; events().push({ type: 'swipe' }); }
    }
    let speed = moving ? Math.min(1, l) * T.mechaSpeed : 0;
    if (m.charge > 0) { m.charge -= TICK; speed = T.chargeSpeed; }
    m.speed = speed;
    if (speed) {
      m.x = clamp(m.x + Math.sin(m.heading) * speed * TICK, 5, W - 5);
      m.z = clamp(m.z + Math.cos(m.heading) * speed * TICK, 5, D - 5);
      const before = m.walk;
      m.walk += speed * TICK;
      if (Math.floor(m.walk / 4) !== Math.floor(before / 4)) events().push({ type: 'step' });
    }
    // charging ploughs a wider road than the body itself
    if (m.charge > 0 && tick % 3 === 0) for (const y of [2, 7]) physics.blast(m.x + Math.sin(m.heading) * 6, y, m.z + Math.cos(m.heading) * 6, 6, 80, 16, 14);
    if (m.stomp > 0) {
      const before = m.stomp, at = T.stompTime - T.stompAt;
      m.stomp -= TICK;
      if (before > at && m.stomp <= at) {
        for (let k = 0; k < 8; k++) physics.blast(m.x + Math.sin(k * 0.785) * T.stompRadius * 0.62, 1, m.z + Math.cos(k * 0.785) * T.stompRadius * 0.62, 3.6, T.stompMax / 8, 13, 4);
        physics.kick(m.x, m.z, T.stompRadius + 3, 90);
        events().push({ type: 'stomp', x: m.x, z: m.z });
      }
    }
    if (m.swipe > 0) {
      const before = m.swipe;
      m.swipe -= TICK;
      // the tail goes round: one bite of the circle at a time
      const f = 1 - m.swipe / T.swipeTime, was = 1 - before / T.swipeTime;
      for (let k = Math.floor(was * 14); k < Math.floor(f * 14) && k < 14; k++) {
        const a = m.heading + Math.PI + (k / 14) * Math.PI * 2;
        physics.blast(m.x + Math.sin(a) * (T.swipeRadius - 3), 2.5, m.z + Math.cos(a) * (T.swipeRadius - 3), 3.6, T.swipeMax / 14, 17, 7);
      }
    }
  }

  /** Turns the body, drags the tail, and empties the space they take. */
  function solid(): void {
    const m = state.mecha;
    const spin = m.swipe > 0 ? (1 - m.swipe / T.swipeTime) * Math.PI * 2 : 0;
    m.face = m.heading + (state.phase === 'party' ? 0 : lean(m.heading)) + spin;
    moveTail(m, TICK, m.swipe > 0);
    physics.carve(bodyVolumes(m), m.x, m.z);
  }

  function party(inputs: Inputs): void {
    state.partyTime += TICK;
    partyWait -= TICK;
    const m = state.mecha;
    m.speed = 0; m.charge = m.swipe = 0; m.stomp = Math.max(0, m.stomp - TICK);
    m.heading += Math.atan2(Math.sin(-m.heading), Math.cos(-m.heading)) * TICK * 3; // turns to the family
    const boom = (seat: number) => events().push({ type: 'firework', x: m.x + (rng() - 0.5) * 40 + (seat === 1 ? -9 : seat === 2 ? 9 : 0), y: 14 + rng() * 12, z: m.z - 8 - rng() * 14, color: seat });
    if (partyWait <= 0) { partyWait = 0.55; boom(Math.floor(rng() * 3)); }
    for (const seat of [0, 1, 2]) if (inputs[seat]?.aPressed) boom(seat);
    if (state.partyTime >= PARTY_SECONDS) state.done = true;
  }

  return {
    state,
    step(inputs: Inputs): GameEvent[] {
      physics.events = [];
      if (state.done) return [];
      tick++;
      if (state.phase === 'play') {
        state.time += TICK;
        drive(inputs[0]);
        weapons(inputs);
      } else party(inputs);
      solid();
      specials.step(TICK);
      physics.step(TICK);
      const share = state.destroyed / state.total;
      while (state.stars < STARS.length && share >= STARS[state.stars]) events().push({ type: 'star', n: ++state.stars });
      if (state.phase === 'play' && state.clearedAt === null) {
        if (state.present[0] && inputs[0]) state.earned += state.destroyed - counted;
        counted = state.destroyed;
        if (share >= T.early) state.clearedAt = state.time;
      }
      if (state.phase === 'play' && (state.time >= RUN_SECONDS || (state.time >= T.runMin && state.clearedAt !== null))) {
        state.phase = 'party';
        state.missiles.length = 0;
        for (const w of state.weapons) w.beam = w.mega = w.power = 0;
        if (laserOn) { laserOn = false; events().push({ type: 'laser', on: false }); }
        events().push({ type: 'party' });
      }
      return physics.events;
    },
  };
}
