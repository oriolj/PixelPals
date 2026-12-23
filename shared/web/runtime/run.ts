/**
 * The loop every web game runs in: input polling, a fixed tick, quality, the quit ring, and
 * the URL parameters and `window.__game` that our capture tools and Claude in Chrome drive.
 * The contract with the tools is in ../README.md.
 */
import type { Players } from '../input/players.ts';
import { createRng } from '../rng.ts';
import { reportToHost } from './host.ts';
import { Quality, type Scalable } from './quality.ts';

/** Buttons pressed since the last tick. A screen faster or slower than the tick loses none. */
export interface Press { a: boolean; start: boolean }

export interface Game<Event> {
  /** Once per frame, first: menus, joining, pausing. */
  update(dt: number): void;
  /** Does the simulation advance now? (No in menus and in a pause.) */
  running(): boolean;
  /** One fixed step. `presses` has one entry per seat. */
  tick(presses: readonly Press[]): Event[];
  /** Once per frame, last. dt = 0 while frozen. */
  draw(events: Event[], dt: number): void;
  /** Start a bot-played demo at a named screen. */
  goto(screen: string): void;
}
export interface GameView extends Scalable {
  resize(width: number, height: number): void;
  stats(): Record<string, number>;
}
export interface Parts {
  players: Players;
  view: GameView;
  audio: { unlock(): void; setMuted(on: boolean): void };
  tick: number; // seconds
  /** Extra things to reach from the console: { get state() {…} }. */
  debug?: object;
}

export interface UrlOptions { demo: string | null; seed: number | null; crew: boolean[]; seconds: number; freeze: boolean; mute: boolean }
export function urlOptions(search = location.search): UrlOptions {
  const p = new URLSearchParams(search);
  return {
    demo: p.get('demo'),
    seed: p.has('seed') ? Number(p.get('seed')) : null,
    crew: [...(p.get('crew') ?? '111')].map((c) => c !== '0'),
    seconds: Number(p.get('t') ?? 0),
    freeze: p.has('freeze'),
    mute: p.has('mute'),
  };
}

/** A demo is the same picture every time, clouds and crumbs included. Set before any view exists. */
if (globalThis.location && urlOptions().demo) Math.random = createRng(urlOptions().seed ?? 1);

const MAX_FRAME = 0.1;      // a hiccup slows the game down instead of making it jump
const SKIP_STEP = 1 / 30;

export function run<Event>(game: Game<Event>, { players, view, audio, tick, debug = {} }: Parts): void {
  const options = urlOptions();
  const quality = new Quality(view);
  const presses: Press[] = players.seats.map(() => ({ a: false, start: false }));
  const ring = quitRing();
  let accumulator = 0;
  let frozen = false;
  let speed = 1;

  const forget = () => { for (const p of presses) p.a = p.start = false; };

  function advance(dt: number): void {
    players.poll(dt);
    ring(players.quitProgress);
    game.update(dt);
    const events: Event[] = [];
    if (game.running()) {
      presses.forEach((p, seat) => {
        p.a ||= players.justPressed(seat, 'a');
        p.start ||= players.justPressed(seat, 'start');
      });
      accumulator += dt;
      while (accumulator > tick - 1e-9 && game.running()) {
        accumulator -= tick;
        for (const e of game.tick(presses)) events.push(e);
        forget();
      }
    } else {
      accumulator = 0;
      forget();
    }
    game.draw(events, dt);
  }

  /** Play `seconds` at once. The view still sees every frame and event. */
  function skip(seconds: number): void {
    for (let i = 0; i < Math.round(seconds / SKIP_STEP); i++) advance(SKIP_STEP);
  }

  let last = performance.now();
  function frame(now: number): void {
    requestAnimationFrame(frame);
    const raw = (now - last) / 1000;
    last = now;
    if (frozen) game.draw([], 0);
    else for (let left = Math.min(raw, MAX_FRAME) * speed; left > 1e-6; left -= MAX_FRAME) advance(Math.min(left, MAX_FRAME));
    if (!document.hidden) quality.sample(raw);
  }

  const resize = () => view.resize(innerWidth, innerHeight);
  addEventListener('resize', resize);
  resize();
  audio.setMuted(options.mute);
  for (const e of ['keydown', 'pointerdown', 'gamepadconnected']) addEventListener(e, () => audio.unlock());
  audio.unlock(); // allowed at once under the TV host

  if (options.demo) {
    game.goto(options.demo);
    skip(options.seconds);
    frozen = options.freeze;
  }

  const api = {
    players, view, skip,
    /** The loop is running smoothly: a short press cannot fall into a long frame any more. */
    ready: false,
    goto(screen: string, seconds = 0) { game.goto(screen); skip(seconds); },
    set frozen(v: boolean) { frozen = v; },
    set speed(v: number) { speed = v; },
    get stats() { return { ...view.stats(), ...quality.report() }; },
  };
  // defineProperties, not Object.assign: getters must stay live.
  (window as unknown as { __game: object }).__game = Object.defineProperties(api, Object.getOwnPropertyDescriptors(debug));
  const start = (now: number) => {
    last = now;
    frame(now);
    reportToHost();
    // The first frames build the shaders and can take half a second: ready once they are through.
    requestAnimationFrame(() => requestAnimationFrame(() => { api.ready = true; }));
  };
  if (options.demo) requestAnimationFrame(start);
  else watchScreen((times, now) => { quality.calibrate(times); start(now); });
}

/** A few empty frames (0.2 s at 60 Hz) tell how fast the screen is before the GPU has any work. */
function watchScreen(done: (times: number[], now: number) => void): void {
  const times: number[] = [];
  let last = 0;
  requestAnimationFrame(function next(now) {
    if (last) times.push((now - last) / 1000);
    last = now;
    if (times.length < 12) requestAnimationFrame(next); else done(times, now);
  });
}

/** The corner ring that fills while Back + Start is held, as in the Godot games. */
function quitRing(): (progress: number) => void {
  const el = document.createElement('div');
  el.style.cssText = 'position:fixed;right:4vh;bottom:4vh;width:8vh;height:8vh;border-radius:50%;display:none;pointer-events:none;'
    + 'mask:radial-gradient(closest-side,#0000 70%,#000 72%)';
  document.body.append(el);
  let shown = 0;
  return (progress) => {
    if (progress === shown) return;
    shown = progress;
    el.style.display = progress > 0 ? 'block' : 'none';
    el.style.background = `conic-gradient(#f4f4f4 ${progress}turn,#1a1c2c99 0)`;
  };
}
