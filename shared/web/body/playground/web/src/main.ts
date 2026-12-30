/**
 * The bubble playground: the smallest thing that uses all of the body-tracking stack at once, to feel it and to
 * measure it (camera, trackers and a three.js scene on one GPU, Wii Remotes, jumps). Not a finished game.
 * What there is to do: sim.ts. Without a camera, or beside it, the keyboard and pads move puppets too:
 * the stick moves the hands, A hops, and up holds both hands high.
 * Everybody's avatar is dressed like them, from the camera (look/dresser.ts).
 * Joining, the menu and their gestures are the same in every body game: @shared/body/base.
 * Keys: Escape (or Start) menu, 1-4 lanes, N numbers, C camera window, L look at everybody again, G glasses on or off (the only player, or whoever has a hand up), Ctrl+Q (or Back+Start) leave. Demo screen: play.
 */
import { Flow, type FlowEvent, type Pages } from '@shared/body/base/flow.ts';
import { REGROWN } from '@shared/body/base/gestures.ts';
import { Hud } from '@shared/body/base/hud.ts';
import { Dresser } from '@shared/body/look/dresser.ts';
import { PLAIN, randomLook, type Look } from '@shared/body/look.ts';
import { drawPicture, LANE_COLORS } from '@shared/body/picture.ts';
import { Puppet, type Pose } from '@shared/body/puppet.ts';
import { scriptedBody, type Puppeteer } from '@shared/body/scripted.ts';
import { Stats } from '@shared/body/stats.ts';
import { BodyTracker } from '@shared/body/tracker.ts';
import { Players } from '@shared/input/players.ts';
import { Wiimotes } from '@shared/input/wiimotes.ts';
import { createRng } from '@shared/rng.ts';
import { run, urlOptions } from '@shared/runtime/run.ts';
import { createAudio } from './audio.ts';
import { botMove } from './bot.ts';
import { createSim, TICK, whoRaised, type Event, type Hand, type Input } from './sim.ts';
import { createView } from './view.ts';

const HOP = 0.45; // seconds, for the keyboard's jump
const options = urlOptions(), query = new URLSearchParams(location.search);
const numbers = document.querySelector<HTMLElement>('#numbers')!;
let lanes = Math.min(4, Math.max(1, Number(query.get('lanes')) || 1));
let showNumbers = !query.has('nonumbers');
const small = document.querySelector<HTMLCanvasElement>('#camera')!, pen = small.getContext('2d')!;
let showCamera = !query.has('nocamera');

// Our own keys first: the loose-key player would take them for a press.
addEventListener('keydown', (e) => {
  if (e.code === 'Escape' && !e.repeat) { e.stopImmediatePropagation(); flow.pause(); return; }
  const digit = /^Digit([1-4])$/.exec(e.code);
  if (e.ctrlKey || (!digit && !['KeyN', 'KeyC', 'KeyL', 'KeyG'].includes(e.code))) return;
  e.stopImmediatePropagation();
  if (e.repeat) return;
  if (digit) setLanes(Number(digit[1]));
  else if (e.code === 'KeyN') showNumbers = !showNumbers;
  else if (e.code === 'KeyL') dresser?.again();
  else if (e.code === 'KeyG') glasses();
  else { showCamera = !showCamera; drawCamera(); }
}, { capture: true });

/** A head has burst: the next one is a new look at the player. Without a camera, somebody else. */
function newHead(lane: number): void {
  if (dresser && tracker?.bodies[lane]) dresser.again(lane, REGROWN);
  else if (!dresser) view.setLook(lane, randomLook(rng));
}

/** The camera misses glasses more than anything else. */
function glasses() {
  const who = whoRaised(sim.state.players.map((p) => p.pose), []);
  if (who) dresser?.fix(who.lane, (look) => ({ glasses: !look.glasses }));
}

const players = new Players({ seatCount: 4 });
const audio = createAudio();
const view = createView(document.querySelector<HTMLCanvasElement>('#game')!);
const live = options.demo === null; // demos and captures need no camera
const tracker = live ? new BodyTracker(lanes, query.get('delegate') === 'CPU' ? 'CPU' : 'GPU', query.has('nofaces') ? null : query.get('faces') === 'GPU' ? 'GPU' : 'CPU', !query.has('nohands')) : null;
/** What a player wears until the camera has looked. */
const plain = (lane: number): Look => ({ ...PLAIN, top: LANE_COLORS[lane] });
const dresser = live && !query.has('nolook') ? new Dresser((lane, look) => {
  view.setLook(lane, look ?? plain(lane));
  if (look) audio.linked();
}) : null;
const wii = live ? new Wiimotes(players) : null;

const PLAYERS = ['one', 'two', 'three', 'four'];
const PAGES: Pages = {
  pause: [{ id: 'resume', icon: 'play' }, { id: 'players', icon: 'people', page: 'players' }, { id: 'faces', icon: 'faces' }, { id: 'leave', icon: 'door', slow: true }],
  players: PLAYERS.map((id) => ({ id, icon: id })),
};
const flow = new Flow(lanes, PAGES), hud = new Hud(LANE_COLORS), flicked: number[] = [];

let sim = createSim(lanes, options.seed ?? 1), puppets: Puppet[] = [], stats = new Stats(lanes);
const rng = createRng(options.seed ?? Math.floor(Math.random() * 2 ** 31)); // who the avatars are until the camera has looked
let judged = 0; // when lookAfterTrackers last looked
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
  flow.setLanes(lanes);
  if (bot) flow.phase = 'play';
  stats = new Stats(lanes);
  judged = 0;
  held.clear();
  players.reset();
  if (tracker && tracker.lanes !== lanes) tracker.setLanes(lanes);
  const looks: Look[] = live ? puppets.map((_, lane) => plain(lane)) : [];
  while (looks.length < lanes) { // nobody like the neighbour
    const look = randomLook(rng);
    if (!looks.some((l) => l.top === look.top || l.skin === look.skin)) looks.push(look);
  }
  view.setLanes(lanes, looks);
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

/** A seat's buttons as a body. In a menu they go from card to card instead. */
function byHand(seat: number): Puppeteer {
  if (flow.menu) return {};
  const { x, y } = players.move(seat);
  if (players.justPressed(seat, 'a') && clock - (hops[seat] ?? -9) > HOP + 0.2) hops[seat] = clock;
  const t = clock - (hops[seat] ?? -9), lift = t < HOP ? 0.55 * Math.sin((t / HOP) * Math.PI) : 0;
  if (!x && !y) return { lift };
  if (!x && y < 0) return { lift, left: { x: -0.1, y: 1 }, right: { x: 0.1, y: 1 } };
  return { lift, [x < 0 ? 'left' : 'right']: { x, y: -y } };
}

/** Remotes: the first A, with that hand up, says whose it is; later ones throw. Minus gives it back (not B: a small hand squeezes that all the time). */
function readRemotes(poses: readonly (Pose | null)[]): void {
  fired = [];
  for (const w of wii?.list ?? []) {
    const down = w.buttons.has('a'), pressed = down && !wasDown.has(w.n), owner = held.get(w.n);
    if (down) wasDown.add(w.n); else wasDown.delete(w.n);
    if (w.buttons.has('minus')) held.delete(w.n);
    else if (pressed && owner) fired.push(owner.lane);
    else if (pressed) {
      const who = whoRaised(poses, poses.map((_, lane) => [...held.values()].some((h) => h.lane === lane)));
      if (who) { held.set(w.n, who); audio.linked(); }
    }
  }
  for (const n of held.keys()) if (!wii!.list.some((w) => w.n === n)) held.delete(n);
}

const dressing = (lane: number) => !!tracker?.bodies[lane] && !!dresser?.looking(lane);
function happened(events: readonly FlowEvent[]): void {
  for (const e of events) {
    audio.flow(e);
    if (e.type !== 'choose') continue;
    if (e.id === 'leave') void fetch('/__quit', { method: 'POST' }).then(close, close);
    else if (e.id === 'faces') { dresser?.again(); if (!dresser) for (let lane = 0; lane < lanes; lane++) newHead(lane); }
    else setLanes(PLAYERS.indexOf(e.id) + 1);
  }
}
/** Start opens and closes the menu, the stick goes along the cards, A takes one, B goes back. */
function menuByPad(): void {
  players.seats.forEach((seat, i) => {
    if (!seat) return;
    if (players.justPressed(i, 'start')) return flow.pause();
    const push = Math.abs(players.move(i).x) > 0.6 ? Math.sign(players.move(i).x) : 0;
    if (flow.menu && push && push !== flicked[i]) flow.menu.nudge(push);
    flicked[i] = push;
    if (!flow.menu) return;
    if (players.justPressed(i, 'b')) return flow.back();
    const card = players.justPressed(i, 'a') ? flow.menu.press() : null;
    if (card) happened(flow.choose(card));
  });
}

run<Event>({
  update(dt) {
    for (const device of players.unseatedJustPressed('any')) {
      if (device.startsWith('wii:')) continue; // it belongs to a hand, not to a seat
      const seat = players.seats.findIndex((s, i) => s === '' && i < lanes && !tracker?.bodies[i]);
      if (seat >= 0) { players.joinSeat(device, seat); view.setLook(seat, randomLook(rng)); }
    }
    menuByPad();
    clock += dt;
    if (tracker && dresser) {
      dresser.update(performance.now() / 1000, tracker.bodies, tracker.video);
      for (let lane = 0; lane < lanes; lane++) {
        view.setMystery(lane, !!tracker.bodies[lane] && dresser.looking(lane));
        view.setBusy(lane, !!tracker.bodies[lane] && dresser.unfinished(lane));
      }
    }
  },
  running: () => true,
  tick() {
    const now = sim.state.time;
    const poses = puppets.map((p, lane) => p.update(
      bot ? (options.crew[lane] ?? true) ? scriptedBody(botMove(sim.state, lane, lanes, now), lane, lanes) : null
        : tracker?.bodies[lane] ?? (players.seats[lane] ? scriptedBody(byHand(lane), lane, lanes) : null), now));
    readRemotes(poses);
    const wands = poses.map((_, lane) => (bot && lane === 1 ? 'rightHand' : [...held.values()].find((h) => h.lane === lane)?.hand ?? null));
    happened(flow.update(TICK, poses, dressing));
    if (sim.state.players.length !== poses.length) return []; // other players were chosen just now
    return sim.step(poses.map((pose, lane): Input => ({ pose, wand: wands[lane], held: flow.held[lane], fire: fired.includes(lane) || (bot && lane === 1 && Math.round(now / TICK) % 100 === 0) })), flow.phase !== 'play');
  },
  draw(events, dt) {
    lookAfterTrackers();
    audio.play(events, sim.state.time, lanes);
    for (const e of events) if (e.type === 'boom') newHead(e.lane);
    audio.puff(Math.max(0, ...flow.held.map((h) => (h.on === 'again' ? h.amount.again : 0))));
    const tilt = Array.from({ length: lanes }, (_, lane) => {
      const n = [...held].find(([, h]) => h.lane === lane)?.[0], a = wii?.list.find((w) => w.n === n)?.accel;
      return a ? Math.atan2(a[0], a[2]) : 0;
    });
    view.render(sim.state, events, tilt, dt);
    hud.show(flow, (lane) => !!sim.state.players[lane]?.pose, (lane) => !dressing(lane), view.screenX);
    numbers.hidden = !showNumbers || !live;
    if (!numbers.hidden) numbers.textContent = trouble || line();
  },
  goto(screen) {
    if (screen !== 'play') throw new Error(`no such screen: ${screen}`);
    bot = true;
    setLanes(lanes);
  },
}, { players, view, audio, tick: TICK, debug: { get state() { return sim.state; }, flow, report: () => ({ ...stats.report(), faces: tracker?.faces?.stats, hands: tracker?.hands?.stats, trouble, remotes: [...held], strain: view.strain, looks: view.looks }), tracker } });

/**
 * The runtime lowers the picture's quality when the GAME is slow. On a shared GPU the game stays at 60 and the
 * skeletons are what gets late, so this looks at them. Never back up: a picture that keeps changing is worse.
 */
const LATE = 60; // ms from the camera to the skeleton
function lookAfterTrackers(): void {
  if (!tracker || trouble || performance.now() - judged < 4000) return;
  const first = judged === 0;
  judged = performance.now();
  if (!first && stats.report().delay.median > LATE) { if (view.giveWay()) stats = new Stats(lanes); }
}

let shown = '', at = -1;
function line(): string {
  if (performance.now() - at < 500) return shown;
  at = performance.now();
  const r = stats.report(), n = Math.round, { fps, quality } = (window as unknown as { __game?: { stats: { fps: number; quality: number } } }).__game?.stats ?? { fps: 0, quality: 0 };
  return shown = `game ${fps}/s (quality ${quality + view.strain})   skeletons ${n(r.tracked)}/s   delay ${n(r.delay.median)} ms (worst ${n(r.delay.worst)})   avatar looks ${puppets.map((_, lane) => dresser?.looks(lane) ?? '-').join(' ')}\nEsc menu   1-4 lanes   N numbers   C camera   L look again   G glasses   Ctrl+Q leave`;
}
