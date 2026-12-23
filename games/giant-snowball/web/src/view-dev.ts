/** Development page for the view alone: the real sim and bot, driven step by step (window.dev). */
import { TICK, type JoinSeat, type Phase } from './contract.ts';
import { botInputs } from './sim/bot.ts';
import { startAt } from './sim/index.ts';
import { PerspectiveCamera, Vector3 } from 'three';
import { place } from './view/bend.ts';
import { cyclePick, pickOf, setCast } from '@shared/runtime/picks.ts';
import { CAST } from './view/characters.ts';
import { createView } from './view/index.ts';

type P3 = [boolean, boolean, boolean];
setCast(CAST);
const canvas = document.querySelector<HTMLCanvasElement>('#c')!;
const view = createView(canvas);
view.resize(innerWidth, innerHeight);
addEventListener('resize', () => view.resize(innerWidth, innerHeight));

let sim = startAt(7, [true, true, true], 'roll', 0);
let crew: P3 = [true, true, true];
const step = () => {
  const ev = [...sim.step(botInputs(sim.state, crew)), ...sim.step(botInputs(sim.state, crew))];
  view.renderGame(sim.state, ev, 2 * TICK, false);
  return ev;
};
const shot = (q = 0.92) => canvas.toDataURL('image/jpeg', q);

const dev = {
  view, shot, step,
  get state() { return sim.state; },
  /** start a phase and play on for `seconds`; optional stop at the n-th event of a type, plus `after` seconds */
  play(phase: Phase, round: number, seconds: number, opts: { seed?: number; crew?: P3; until?: string; after?: number } = {}) {
    crew = opts.crew ?? [true, true, true];
    sim = startAt(opts.seed ?? 7, crew, phase, round);
    for (let t = 0; t < seconds; t += 2 * TICK) {
      const ev = step();
      if (opts.until && t > 0.2 && ev.some((e) => e.type === opts.until || (e.type === 'phase' && e.phase === opts.until))) {
        for (let k = 0; k < (opts.after ?? 0); k += 2 * TICK) step();
        break;
      }
    }
    return shot();
  },
  /** who sits where, by number in the cast (all different) */
  picks(...want: [number, number, number]) {
    for (let round = 0; round < 3; round++) want.forEach((w, seat) => {
      for (let i = 0; i < CAST && pickOf(seat) !== w; i++) cyclePick(seat, 1, [false, false, false]);
    });
    return [0, 1, 2].map(pickOf).join();
  },
  paused() { for (let i = 0; i < 40; i++) view.renderGame(sim.state, [], 0, true); return shot(); },
  joined(seats: string, seconds: number, go = 0) {
    const js = (t: number) => [0, 1, 2].map((i): JoinSeat => ({ joined: seats[i] === '1' && t > 0.8 + i * 0.3, device: 'pad', pressed: false })) as [JoinSeat, JoinSeat, JoinSeat];
    for (let t = 0; t < seconds; t += 1 / 30) view.renderJoin(js(t), t > seconds - 0.6 ? go : 0, 1 / 30);
    return shot();
  },
  /** both kids hold their cursor at a spot */
  cursors(ax: number, av: number, bx: number, bv: number) {
    sim = startAt(7, crew, 'decorate', 2);
    const c = sim.state.snowman.cursor;
    for (let i = 0; i < 60; i++) { c[0].x = ax; c[0].v = av; c[1].x = bx; c[1].v = bv; view.renderGame(sim.state, [], 1 / 30, false); }
    return shot();
  },
  /** nose and hat on, then the grown-up turns by `turn` in half a second and lets go for `rest` seconds */
  face(turn: number, rest: number) {
    sim = startAt(7, crew, 'decorate', 2);
    const m = sim.state.snowman;
    m.turn = 0;
    m.stuck = [{ kind: 'carrot', kid: 1, u: 0, v: 0.86, at: 0 }, { kind: 'hat', kid: 0, u: 0, v: 0.98, at: 0 }, { kind: 'scarf', kid: 0, u: 0.1, v: 0.55, at: 0 }];
    for (let i = 0; i < 40; i++) view.renderGame(sim.state, [], 1 / 30, false);
    for (let i = 0; i < 15; i++) { m.turn += turn / 15; view.renderGame(sim.state, [], 1 / 30, false); }
    for (let t = 0; t < rest; t += 1 / 30) view.renderGame(sim.state, [], 1 / 30, false);
    return shot();
  },
  /** a whole run with restless hands: worst screen position of ball and sleds, peak draw calls */
  audit(seed: number) {
    crew = [true, true, true];
    sim = startAt(seed, crew, 'roll', 0);
    const rig = (view as unknown as { rig: { camera: PerspectiveCamera } }).rig;
    const out = { ballX: 0, ballLow: 9, sledX: 0, sledLow: 9, sledHigh: -9, calls: 0, tris: 0, at: '' };
    const v = new Vector3();
    let n = 0;
    while (!(sim.state.phase === 'party' && sim.state.phaseTime > 5) && n++ < 30000) {
      const inputs = botInputs(sim.state, crew);
      const T = sim.state.time;
      if (sim.state.phase === 'roll') for (const k of [0, 1, 2]) {
        const i = inputs[k]!;
        i.x = Math.sign(Math.sin(T * (0.5 + k * 0.17) + seed + k * 2)); i.y = Math.sign(Math.sin(T * (0.31 + k * 0.1) + k));
      }
      view.renderGame(sim.state, sim.step(inputs), TICK, false);
      const { ball: b, sleds, phase, phaseTime } = sim.state;
      const s = view.stats();
      out.calls = Math.max(out.calls, s.drawCalls); out.tris = Math.max(out.tris, s.triangles);
      if (phase !== 'roll' || phaseTime < 0.2) continue;
      place(v, b.s, b.x, b.r).project(rig.camera);
      out.ballX = Math.max(out.ballX, Math.abs(v.x)); out.ballLow = Math.min(out.ballLow, v.y);
      for (const q of sleds) {
        place(v, q.s, q.x, q.h + 0.8).project(rig.camera);
        if (Math.abs(v.x) > out.sledX) { out.sledX = Math.abs(v.x); out.at = `${sim.state.round}@${phaseTime.toFixed(1)} r${b.r.toFixed(2)}`; }
        out.sledLow = Math.min(out.sledLow, v.y); out.sledHigh = Math.max(out.sledHigh, v.y);
      }
    }
    return out;
  },
  info() { return { ...view.stats(), ...(view as unknown as { debug: object }).debug }; },
  /** GPU-inclusive milliseconds per frame, over n rendered steps */
  time(n = 120) {
    const gl = canvas.getContext('webgl2')!;
    const px = new Uint8Array(4);
    const a = performance.now();
    let cpu = 0;
    for (let i = 0; i < n; i++) { const c = performance.now(); step(); cpu += performance.now() - c; gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px); }
    return { total: (performance.now() - a) / n, cpu: cpu / n };
  },
};
(window as unknown as { dev: typeof dev }).dev = dev;

if (new URLSearchParams(location.search).has('live')) {
  const loop = () => { requestAnimationFrame(loop); step(); };
  loop();
}
