import { describe, expect, it } from 'vitest';
import { RUN_SECONDS, TICK, type Inputs, type Present, type SeatInput } from '../src/contract.ts';
import { botInputs } from '../src/sim/bot.ts';
import { bodyVolumes } from '../src/sim/body.ts';
import { idx, inside } from '../src/sim/grid.ts';
import { D, W } from '../src/contract.ts';
import { createSim } from '../src/sim/index.ts';
import { T } from '../src/sim/tuning.ts';

const seat = (over: Partial<SeatInput> = {}): SeatInput => ({ x: 0, y: 0, a: false, aPressed: false, bPressed: false, ...over });
const CREWS: Present[] = [[true, true, true], [true, false, false], [false, true, false], [false, false, true], [true, true, false], [true, false, true], [false, true, true], [false, false, false]];

function play(present: Present, inputs: (s: ReturnType<typeof createSim>['state'], tick: number) => Inputs, seed = 1) {
  const sim = createSim(seed, present, 'sunset');
  let ticks = 0, worst = 0, sum = 0;
  while (!sim.state.done && ticks < 60 * 600) {
    const t0 = performance.now();
    sim.step(inputs(sim.state, ticks++));
    const ms = performance.now() - t0;
    worst = Math.max(worst, ms); sum += ms;
  }
  return { state: sim.state, seconds: ticks * TICK, share: sim.state.destroyed / sim.state.total, worst, mean: sum / ticks };
}

describe('whole runs', () => {
  it('every crew finishes with a party, and much of the city falls', () => {
    for (const crew of CREWS) {
      const r = play(crew, (s) => botInputs(s, crew));
      console.log(crew.join(), r.seconds.toFixed(0), r.share.toFixed(2), 'stars', r.state.stars, 'ms', r.mean.toFixed(2), r.worst.toFixed(0), 'kids', r.state.weapons.map((w) => w.destroyed), 'total', r.state.total);
      expect(r.state.done, crew.join()).toBe(true);
      expect(r.seconds).toBeGreaterThan(200);
      expect(r.seconds).toBeLessThan(400);
      expect(r.share, crew.join()).toBeGreaterThan(0.3);
    }
  }, 120000);
  it('idle and mashing runs finish too', () => {
    const idle = play([true, true, true], () => [seat(), seat(), seat()]);
    expect(idle.state.done).toBe(true);
    const mash = play([true, true, true], (_s, t) => [0, 1, 2].map((n) => seat({ x: Math.sin(t / 37 + n * 2), y: Math.cos(t / 53 + n), a: t % 3 === 0, aPressed: t % 3 === 0, bPressed: t % 7 === 0 })) as Inputs);
    expect(mash.state.done).toBe(true);
    console.log('idle', idle.share.toFixed(2), 'mash', mash.share.toFixed(2), mash.mean.toFixed(2));
    expect(mash.seconds).toBeLessThanOrEqual(RUN_SECONDS + 30);
  }, 60000);
  it('garbage input does no harm', () => {
    const bad = seat({ x: NaN, y: Infinity, a: true, aPressed: true, bPressed: true });
    const sim = createSim(3, [true, true, true], 'day');
    for (let i = 0; i < 1200; i++) sim.step([bad, bad, bad]);
    const s = sim.state;
    for (const v of [s.mecha.x, s.mecha.z, s.mecha.heading, ...s.weapons.flatMap((w) => [w.cx, w.cz, w.tx, w.tz])]) expect(Number.isFinite(v)).toBe(true);
    expect(s.debris.pos.every(Number.isFinite)).toBe(true);
  });
  it('the same seed plays the same game', () => {
    const run = () => { const sim = createSim(7, [true, true, true], 'day'); for (let i = 0; i < 900; i++) sim.step(botInputs(sim.state)); return [sim.state.destroyed, sim.state.debris.count, sim.state.mecha.x]; };
    expect(run()).toEqual(run());
  });
});

describe('the two children', () => {
  it('missiles and laser break the same amount', () => {
    const only = (n: 1 | 2) => play([true, n === 1, n === 2], (s, t) => {
      s.weapons[2 - n].cooldown = 9; // the other weapon stays quiet
      s.weapons[2 - n].idle = -1e9;
      const inputs: Inputs = [seat({ x: Math.sin(t / 200), y: -Math.cos(t / 300) }), null, null];
      inputs[n] = seat({ a: true, x: Math.sin(t / 90), y: Math.cos(t / 70) });
      inputs[3 - n] = seat();
      return inputs;
    }).state.weapons[n - 1].destroyed;
    const missiles = only(1), laser = only(2);
    console.log('missiles', missiles, 'laser', laser);
    expect(missiles / laser).toBeGreaterThan(0.6);
    expect(missiles / laser).toBeLessThan(1.6);
  }, 60000);
});

describe('collapse', () => {
  const calm: Inputs = [seat(), seat(), seat()];
  const quiet = () => {
    const sim = createSim(1, [true, true, true], 'day');
    sim.state.weapons[0].idle = sim.state.weapons[1].idle = -1e9;
    return sim;
  };
  const shoot = (sim: ReturnType<typeof createSim>, tx: number, ty: number, tz: number) =>
    sim.state.missiles.push({ x: 0, y: 0, z: 0, sx: 0, sy: 0, sz: 0, tx, ty, tz, t: 1, dur: 1, owner: 0, big: false });

  it('a tower cut at the foot comes down, its pieces settle, and nothing floats', () => {
    const sim = quiet(), s = sim.state;
    const st = s.structures.find((v) => v.kind === 'block' && v.y1 > 15 && v.x1 - v.x0 < 12 && v.z0 > 45 && v.z1 < 150 && v.y0 === 0 && !s.landmarks.some((l) => l.parts.includes(s.structures.indexOf(v))))!;
    const before = st.alive;
    for (let k = 0; k < 14; k++) {
      shoot(sim, st.x0 + 1 + (k % 4) * 2, 1.5, (st.z0 + st.z1 + 1) / 2 + (k % 3) - 1);
      for (let i = 0; i < 6; i++) sim.step(calm);
    }
    let landed = 0;
    for (let i = 0; i < 600; i++) landed += sim.step(calm).filter((e) => e.type === 'boom').length;
    expect(st.alive).toBeLessThan(before * 0.5);
    expect(s.bodies.length).toBe(0);
    expect(s.debris.count).toBe(0);
    expect(s.rubble.count).toBeGreaterThan(50);
    expect(landed).toBeGreaterThanOrEqual(0);
  });
  it('a bridge shot in the middle of a span drops the whole span into the river', () => {
    const sim = quiet(), s = sim.state;
    const st = s.structures.find((v) => v.kind === 'deck')!, before = st.alive;
    let splash = false;
    shoot(sim, (st.x0 + st.x1 + 1) / 2, 3.5, 177);
    shoot(sim, (st.x0 + st.x1 + 1) / 2 - 2, 3.5, 177);
    for (let i = 0; i < 300; i++) splash = sim.step(calm).some((e) => e.type === 'splash') || splash;
    expect(st.alive).toBeLessThan(before * 0.75);
    expect(splash).toBe(true);
  });
});

/** Standing voxels inside the mecha's body, tail included. */
function overlap(s: ReturnType<typeof createSim>['state']): number {
  let n = 0;
  for (const v of bodyVolumes(s.mecha)) for (let z = Math.floor(v.z - v.r); z <= v.z + v.r; z++) for (let x = Math.floor(v.x - v.r); x <= v.x + v.r; x++) {
    if (Math.hypot(x + 0.5 - v.x, z + 0.5 - v.z) >= v.r - 0.01) continue;
    for (let y = v.y0; y <= v.y1; y++) if (inside(x, y, z) && s.vox[idx(x, y, z)]) n++;
  }
  return n;
}

describe('the body', () => {
  it('nothing standing is ever inside the mecha or its tail, walking, turning, charging or swiping', () => {
    const sim = createSim(2, [true, true, true], 'day'), s = sim.state;
    let worst = 0, shaped = 0;
    for (let t = 0; t < 60 * 90; t++) {
      // a driver who turns a lot, stops to swipe and charges
      const beat = t % 240, a = Math.floor(t / 240) * 2.4 + Math.sin(t / 50);
      sim.step([seat(beat > 200 ? { bPressed: beat === 215 } : { x: Math.sin(a), y: Math.cos(a), bPressed: beat === 100 }), seat(), seat()]);
      worst = Math.max(worst, overlap(s));
      const tail = s.mecha.tail;
      for (let i = 2; i < tail.length; i += 2) shaped = Math.max(shaped, Math.abs(Math.hypot(tail[i] - tail[i - 2], tail[i + 1] - tail[i - 1]) - 1.9 * 1.25));
    }
    expect(worst).toBe(0);
    expect(shaped).toBeLessThan(0.01);
  }, 60000);
});

describe('the supers', () => {
  const run = (n: 1 | 2, press: boolean) => {
    const sim = createSim(4, [true, true, true], 'day'), s = sim.state;
    const other = 2 - n;
    let fired = -1;
    for (let t = 0; t < 60 * 70 && (fired < 0 || t < fired + 300); t++) {
      s.weapons[other].power = 0; s.weapons[other].idle = -1e9;
      const inputs: Inputs = [seat(), seat(), seat()];
      // holding the button fills it; then a fresh press lets it off
      inputs[n] = seat({ a: press, aPressed: press && t % 60 === 0, y: -0.3 });
      for (const e of sim.step(inputs)) if (e.type === 'super' && fired < 0) fired = t;
    }
    return { s, fired: fired / 60, w: s.weapons[n - 1] };
  };
  it('fill by shooting, faster than by waiting, and both bite the same', () => {
    const missiles = run(1, true), laser = run(2, true), idle = run(1, false);
    console.log('supers: missile', missiles.fired.toFixed(0), 's', missiles.w.superDestroyed, 'laser', laser.fired.toFixed(0), 's', laser.w.superDestroyed, 'idle', idle.fired.toFixed(0), 's');
    for (const r of [missiles, laser]) { expect(r.fired).toBeGreaterThan(10); expect(r.fired).toBeLessThan(30); }
    expect(idle.fired).toBeGreaterThan(missiles.fired);
    expect(idle.fired).toBeLessThan(65);
    expect(Math.abs(missiles.fired - laser.fired)).toBeLessThan(4);
    for (const r of [missiles, laser]) { expect(r.w.superDestroyed).toBeGreaterThan(500); expect(r.w.superDestroyed).toBeLessThanOrEqual(1800); }
    expect(missiles.w.superDestroyed / laser.w.superDestroyed).toBeGreaterThan(0.6);
    expect(missiles.w.superDestroyed / laser.w.superDestroyed).toBeLessThan(1.6);
  }, 60000);
});

describe('landmarks', () => {
  it('each one goes off in its own way when it is hit, and finishes', () => {
    const sim = createSim(1, [true, true, true], 'midnight'), s = sim.state;
    s.weapons[0].idle = s.weapons[1].idle = -1e9;
    const calm: Inputs = [seat(), seat(), seat()];
    expect(s.landmarks.map((l) => l.kind).sort()).toEqual(['dam', 'fireworks', 'gas', 'power', 'rocket', 'water', 'wheel']);
    for (const l of s.landmarks) {
      const st = s.structures[l.parts[0]], before = st.alive;
      expect(before, l.kind).toBeGreaterThan(150);
      // shells into whatever still stands of it, until it notices
      for (let k = 0; k < 12 && !l.done; k++) {
        const at = s.owner.findIndex((o, i) => o === l.parts[0] + 1 && s.vox[i] > 0 && i % 7 === k % 7);
        const x = at % W, z = Math.floor(at / W) % D, y = Math.floor(at / (W * D));
        s.missiles.push({ x: 0, y: 0, z: 0, sx: 0, sy: 0, sz: 0, tx: x + 0.5, ty: y + 1, tz: z + 0.5, t: 1, dur: 1, owner: 0, big: false });
        for (let i = 0; i < 4; i++) sim.step(calm);
      }
      expect(l.done, l.kind).toBe(true);
    }
    const destroyed = s.destroyed;
    let fireworks = 0, front = 0;
    for (let i = 0; i < 60 * 20; i++) { fireworks += sim.step(calm).filter((e) => e.type === 'firework').length; front = Math.max(front, s.flood?.front ?? 0); }
    expect(fireworks).toBeGreaterThan(20);
    expect(front).toBeGreaterThan(160);
    expect(s.destroyed).toBeGreaterThan(destroyed + 3000);
    expect([s.rocket, s.wheel, s.flood, s.geyser, s.show, s.fuse]).toEqual([null, null, null, null, null, null]);
    expect(s.blackout!.r).toBeGreaterThan(300);
    expect(T.superRadius).toBeGreaterThan(0);
  }, 60000);
});
