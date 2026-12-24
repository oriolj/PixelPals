/**
 * Mecha Rex, put together. Joining, pausing and leaving are in @shared/runtime/lobby.ts; the loop,
 * the URL parameters and `window.__game` in @shared/runtime/run.ts.
 * Demo screens: join, sunset, midnight, morning, day, party; and to look at one thing: super, dam,
 * rocket, wheel, fireworks, power, gas, water.
 */
import { Players } from '@shared/input/players.ts';
import { Extras } from '@shared/runtime/extras.ts';
import { Lobby, Session } from '@shared/runtime/lobby.ts';
import { run, urlOptions, type Press } from '@shared/runtime/run.ts';
import { createAudio } from './audio.ts';
import { keepScore } from './contest.ts';
import { D, SETTINGS, TICK, W, type GameEvent, type Inputs, type JoinSeatView, type Present, type Seat, type SeatInput, type Setting, type Sim, type Special } from './contract.ts';
import { botInputs } from './sim/bot.ts';
import { createSim } from './sim/index.ts';
import { createView } from './view/index.ts';

const SEATS: Seat[] = [0, 1, 2];
const REMEMBER = 'mecha-rex.setting';

const options = urlOptions();
const players = new Players();
const audio = createAudio();
const view = createView(document.querySelector<HTMLCanvasElement>('#game')!);
// the top five stands beside the mecha, which dances in the middle
const extras = new Extras(players, { slug: 'mecha-rex', kind: 'points', boardAt: [54, 84] });

let sim: Sim | null = null; // null = the join screen
let bot = false;
let bPressed = [false, false, false]; // seen since the last tick
let still: Special | 'super' | null = null; // a demo that stands and watches
let joinDemo = -1;          // seconds into the scripted join screen, -1 = real players
const sit = (seat: number) => audio.join(seat as Seat);
const lobby = new Lobby(players, sit);
const session = new Session(players, sit);
const present = () => session.present as Present;

/** Each run has the next sky; the first one after switching on follows the last one played. */
function firstSetting(): number {
  const last = Number(localStorage.getItem(REMEMBER) ?? NaN);
  return Number.isInteger(last) ? (last + 1) % SETTINGS.length : options.seed !== null ? options.seed % SETTINGS.length : 0;
}
let setting = firstSetting();

function startGame(at: Setting = SETTINGS[setting]): void {
  const seed = options.seed ?? Math.floor(Math.random() * 2 ** 31);
  sim = createSim(seed, present(), at);
  bPressed = [false, false, false];
  extras.begin();
  if (!bot) localStorage.setItem(REMEMBER, String(setting));
}

/** One tick of the simulation, with the contest's score. */
function step(i: Inputs): GameEvent[] {
  const events = sim!.step(i);
  keepScore(extras, sim!.state, events);
  return events;
}

function toJoin(): void {
  if (sim && !bot) setting = (setting + 1) % SETTINGS.length;
  sim = null;
  bot = session.paused = false;
  still = null;
  extras.hide();
  lobby.reset();
}

function updateJoin(dt: number): void {
  if (joinDemo >= 0) {
    joinDemo += dt;
    for (const s of SEATS) players.setScripted(`demo:${s}`, { any: joinDemo > 1 + s && joinDemo % 1.4 < 0.2 });
  }
  if (extras.join(dt)) return lobby.reset(); // the panel has the buttons, B included
  // the grown-up's second button turns the sky, unless it was the press that sat them down
  const seated = players.seats[0] !== '';
  const start = lobby.update(dt);
  if (seated && players.justPressed(0, 'b')) { setting = (setting + 1) % SETTINGS.length; audio.join(0); }
  if (!start) return;
  session.begin();
  startGame();
}

function updateGame(state: Sim['state'], dt: number): void {
  if (state.done) {
    if (bot) { setting = (setting + 1) % SETTINGS.length; startGame(); return; }
    return toJoin();
  }
  if (bot) return;
  SEATS.forEach((s) => { bPressed[s] ||= players.justPressed(s, 'b'); });
  if (session.update(dt)) return toJoin();
  SEATS.forEach((s) => { state.present[s] = session.present[s]; });
}

const calm = (): Inputs => SEATS.map(() => ({ x: 0, y: 0, a: false, aPressed: false, bPressed: false })) as Inputs;

/** Capture screens: stand next to a landmark and set it off, or with both supers full. */
function watch(what: Special | 'super'): void {
  const s = sim!.state;
  still = what;
  for (const w of s.weapons) w.idle = -1e9;
  const l = s.landmarks.find((v) => v.kind === what);
  s.mecha.x = l ? l.x + (what === 'dam' ? 0 : l.x < 112 ? 20 : -20) : 106;
  s.mecha.z = l ? l.z + 36 : 130;
  s.mecha.tail.fill(0);
  for (let i = 0; i < s.mecha.tail.length; i += 2) { s.mecha.tail[i] = s.mecha.x; s.mecha.tail[i + 1] = s.mecha.z + i * 1.2; }
  if (!l) { for (const [n, w] of s.weapons.entries()) { w.power = 1; w.tx = w.cx = s.mecha.x + (n ? 20 : -20); w.tz = w.cz = s.mecha.z - 26; } return; }
  const n = l.parts[0] + 1;
  let shells = 0;
  for (let i = 0; i < s.vox.length && shells < 3; i += 37) {
    if (s.owner[i] !== n || !s.vox[i] || i < s.vox.length / 20) continue;
    const x = i % W, z = Math.floor(i / W) % D, y = Math.floor(i / (W * D));
    s.missiles.push({ x: x, y: y + 20, z: z + 20, sx: x, sy: y + 20, sz: z + 20, tx: x + 0.5, ty: y + 0.5, tz: z + 0.5, t: 0, dur: 0.5 + shells * 0.2, owner: 0, big: false });
    shells++;
  }
}

const inputs = (presses: readonly Press[]): Inputs => {
  const out = SEATS.map((seat): SeatInput | null => players.seats[seat]
    ? { ...players.move(seat), a: players.pressed(seat, 'a'), aPressed: presses[seat].a, bPressed: bPressed[seat] }
    : null) as Inputs;
  bPressed = [false, false, false];
  return out;
};

run<GameEvent>({
  update: (dt) => { if (sim) updateGame(sim.state, dt); else updateJoin(dt); },
  running: () => sim !== null && !session.paused && !sim.state.done,
  tick: (presses) => step(still ? calm() : bot ? botInputs(sim!.state, present()) : inputs(presses)),
  draw(events, dt) {
    audio.update(sim?.state ?? null, events, session.paused || dt === 0);
    if (sim) return view.renderGame(sim.state, events, dt, session.paused);
    view.renderJoin(SEATS.map((s): JoinSeatView => ({
      joined: players.seats[s] !== '', device: players.deviceKind(s), pressed: players.pressed(s, 'any'),
    })), lobby.go, SETTINGS[setting], dt);
  },
  goto(screen) {
    toJoin();
    joinDemo = screen === 'join' ? 0 : -1;
    if (screen === 'join') return;
    const staged: Partial<Record<string, Setting>> = { party: 'midnight', super: 'sunset', dam: 'day', rocket: 'sunset', wheel: 'midnight', fireworks: 'midnight', power: 'midnight', gas: 'morning', water: 'day' };
    const at: Setting | undefined = staged[screen] ?? SETTINGS.find((s) => s === screen);
    if (!at) throw new Error(`no such screen: ${screen}`);
    session.begin(SEATS.map((s) => options.crew[s] ?? true));
    bot = true;
    setting = SETTINGS.indexOf(at);
    startGame(at);
    if (screen !== 'party' && staged[screen]) watch(screen as Special | 'super');
    // straight to the end: the run is played unseen
    if (screen === 'party') for (let i = 0; i < 60 * 320 && sim!.state.phase === 'play'; i++) step(botInputs(sim!.state, present()));
  },
}, {
  players, view, audio, tick: TICK,
  debug: {
    get state() { return sim?.state ?? null; },
    get setting() { return SETTINGS[setting]; },
    get paused() { return session.paused; },
    set paused(v: boolean) { session.paused = v; },
    set bot(v: boolean) { bot = v; },
  },
});

// Any source change reloads the page: simpler and safer than patching a live scene.
if (import.meta.hot) import.meta.hot.accept(() => location.reload());
