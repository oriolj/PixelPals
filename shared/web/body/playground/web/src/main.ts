/**
 * The bubble playground: the smallest thing that uses all of the body-tracking stack at once, to feel it and to
 * measure it (camera, trackers and a three.js scene on one GPU, Wii Remotes, jumps). Not a finished game.
 * What there is to do: sim.ts. Without a camera, or beside it, the keyboard and pads move puppets too:
 * the stick moves the hands, A hops, and up holds both hands high.
 * Keys: 1-4 lanes, N numbers, C camera window, Ctrl+Q (or Back+Start) leave. Demo screen: play.
 */
import { drawPicture } from '@shared/body/picture.ts';
import { Puppet, type Pose } from '@shared/body/puppet.ts';
import { scriptedBody, type Puppeteer } from '@shared/body/scripted.ts';
import { Stats } from '@shared/body/stats.ts';
import { BodyTracker } from '@shared/body/tracker.ts';
import { Players } from '@shared/input/players.ts';
import { Wiimotes } from '@shared/input/wiimotes.ts';
import { run, urlOptions } from '@shared/runtime/run.ts';
import { createAudio } from './audio.ts';
import { botMove } from './bot.ts';
import { createSim, TICK, whoRaised, type Event, type Hand, type Input } from './sim.ts';
import { createView } from './view.ts';

const HOP = 0.45; // seconds, for the keyboard's jump
const options = urlOptions(), query = new URLSearchParams(location.search);
const numbers = document.querySelector<HTMLElement>('#numbers')!;
let lanes = Math.min(4, Math.max(1, Number(query.get('lanes')) || 2));
let showNumbers = !query.has('nonumbers');
const small = document.querySelector<HTMLCanvasElement>('#camera')!, pen = small.getContext('2d')!;
let showCamera = !query.has('nocamera');

// Our own keys first: the loose-key player would take them for a press.
addEventListener('keydown', (e) => {
  const digit = /^Digit([1-4])$/.exec(e.code);
  if (e.ctrlKey || (!digit && e.code !== 'KeyN' && e.code !== 'KeyC')) return;
  e.stopImmediatePropagation();
  if (e.repeat) return;
  if (digit) setLanes(Number(digit[1]));
  else if (e.code === 'KeyN') showNumbers = !showNumbers;
  else { showCamera = !showCamera; drawCamera(); }
}, { capture: true });

const players = new Players({ seatCount: 4 });
const audio = createAudio();
const view = createView(document.querySelector<HTMLCanvasElement>('#game')!);
const live = options.demo === null; // demos and captures need no camera
const tracker = live ? new BodyTracker(lanes, query.get('delegate') === 'CPU' ? 'CPU' : 'GPU') : null;
const wii = live ? new Wiimotes() : null;

let sim = createSim(lanes, options.seed ?? 1), puppets: Puppet[] = [], stats = new Stats(lanes);
let clock = 0, bot = false, trouble = live ? 'opening the camera' : '';
const hops: number[] = [];
/** Which remote is in which hand, by its device number. */
const held = new Map<number, { lane: number; hand: Hand }>();
const wasDown = new Set<number>();
let fired: number[] = [];

function setLanes(n: number): void {
  lanes = n;
  sim = createSim(lanes, options.seed ?? Math.floor(Math.random() * 2 ** 31));
  puppets = Array.from({ length: lanes }, (_, i) => new Puppet(i, lanes));
  stats = new Stats(lanes);
  held.clear();
  players.reset();
  if (tracker && tracker.lanes !== lanes) tracker.setLanes(lanes);
  view.setLanes(lanes);
}
setLanes(lanes);

if (tracker) {
  tracker.onFrame = () => { stats.frame(performance.now()); if (trouble) drawCamera(); };
  tracker.onTracked = (t) => { trouble = ''; stats.tracked(t); drawCamera(); };
  tracker.onError = (why) => { trouble = why; console.error(`playground: ${why}`); };
  tracker.start().then(() => { trouble = 'loading the tracker'; }, (e) => { trouble = `no camera (${e.message}): keyboard and pads only`; });
}

/** Only when there is something new to show, 25-30 times a second: the game and the trackers need the GPU more. */
function drawCamera(): void {
  const { videoWidth, videoHeight } = tracker?.video ?? { videoWidth: 0, videoHeight: 0 };
  small.hidden = !showCamera || !videoWidth;
  if (small.hidden) return;
  const h = Math.round(small.clientHeight * devicePixelRatio), w = Math.round((h * videoWidth) / videoHeight);
  if (small.width !== w || small.height !== h) { small.width = w; small.height = h; small.style.aspectRatio = `${w}/${h}`; }
  drawPicture(pen, tracker!.video, tracker!.bodies, { x: 0, y: 0, w, h });
}

/** A seat's buttons as a body. */
function byHand(seat: number): Puppeteer {
  const { x, y } = players.move(seat);
  if (players.justPressed(seat, 'a') && clock - (hops[seat] ?? -9) > HOP + 0.2) hops[seat] = clock;
  const t = clock - (hops[seat] ?? -9), lift = t < HOP ? 0.55 * Math.sin((t / HOP) * Math.PI) : 0;
  if (!x && !y) return { lift };
  if (!x && y < 0) return { lift, left: { x: -0.1, y: 1 }, right: { x: 0.1, y: 1 } };
  return { lift, [x < 0 ? 'left' : 'right']: { x, y: -y } };
}

/** Remotes: the first A, with that hand up, says whose it is; later ones throw. B gives it back. */
function readRemotes(poses: readonly (Pose | null)[]): void {
  fired = [];
  for (const w of wii?.list ?? []) {
    const down = w.buttons.has('a'), pressed = down && !wasDown.has(w.n), owner = held.get(w.n);
    if (down) wasDown.add(w.n); else wasDown.delete(w.n);
    if (w.buttons.has('b')) held.delete(w.n);
    else if (pressed && owner) fired.push(owner.lane);
    else if (pressed) {
      const who = whoRaised(poses, poses.map((_, lane) => [...held.values()].some((h) => h.lane === lane)));
      if (who) { held.set(w.n, who); audio.linked(); }
    }
  }
  for (const n of held.keys()) if (!wii!.list.some((w) => w.n === n)) held.delete(n);
}

run<Event>({
  update(dt) {
    for (const device of players.unseatedJustPressed('any')) {
      const seat = players.seats.findIndex((s, i) => s === '' && i < lanes && !tracker?.bodies[i]);
      if (seat >= 0) players.joinSeat(device, seat);
    }
    clock += dt;
  },
  running: () => true,
  tick() {
    const now = sim.state.time;
    const poses = puppets.map((p, lane) => p.update(
      bot ? (options.crew[lane] ?? true) ? scriptedBody(botMove(sim.state, lane, lanes, now), lane, lanes) : null
        : tracker?.bodies[lane] ?? (players.seats[lane] ? scriptedBody(byHand(lane), lane, lanes) : null), now));
    readRemotes(poses);
    const wands = poses.map((_, lane) => (bot && lane === 1 ? 'rightHand' : [...held.values()].find((h) => h.lane === lane)?.hand ?? null));
    return sim.step(poses.map((pose, lane): Input => ({ pose, wand: wands[lane], fire: fired.includes(lane) || (bot && lane === 1 && Math.round(now / TICK) % 100 === 0) })));
  },
  draw(events, dt) {
    audio.play(events, sim.state.time, lanes);
    const tilt = Array.from({ length: lanes }, (_, lane) => {
      const n = [...held].find(([, h]) => h.lane === lane)?.[0], a = wii?.list.find((w) => w.n === n)?.accel;
      return a ? Math.atan2(a[0], a[2]) : 0;
    });
    view.render(sim.state, events, tilt, dt);
    numbers.hidden = !showNumbers || !live;
    if (!numbers.hidden) numbers.textContent = trouble || line();
  },
  goto(screen) {
    if (screen !== 'play') throw new Error(`no such screen: ${screen}`);
    bot = true;
    setLanes(lanes);
  },
}, { players, view, audio, tick: TICK, debug: { get state() { return sim.state; }, report: () => ({ ...stats.report(), trouble, remotes: [...held] }), tracker } });

let shown = '', at = -1;
function line(): string {
  if (performance.now() - at < 500) return shown;
  at = performance.now();
  const r = stats.report(), n = Math.round, { fps, quality } = (window as unknown as { __game?: { stats: { fps: number; quality: number } } }).__game?.stats ?? { fps: 0, quality: 0 };
  return shown = `game ${fps}/s (quality ${quality})   skeletons ${n(r.tracked)}/s   delay ${n(r.delay.median)} ms (worst ${n(r.delay.worst)})\n1-4 lanes   N numbers   C camera   Ctrl+Q leave`;
}
