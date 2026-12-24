/**
 * Block Giant, put together. Joining, pausing and leaving are in @shared/runtime/lobby.ts; the
 * loop, the URL parameters and `window.__game` in @shared/runtime/run.ts.
 * Demo screens: join, build, stand, walk, dance, sleep, and every job (TASKS).
 */
import { Players } from '@shared/input/players.ts';
import { Extras } from '@shared/runtime/extras.ts';
import { Lobby, Session } from '@shared/runtime/lobby.ts';
import { run, urlOptions, type Press } from '@shared/runtime/run.ts';
import { createAudio } from './audio.ts';
import { Contest } from './contest.ts';
import { TASKS, TICK, type GameEvent, type Inputs, type JoinSeat, type Present, type Screen, type Seat, type SeatInput, type Sim } from './contract.ts';
import { botInputs } from './sim/bot.ts';
import { createSim, startAt } from './sim/index.ts';
import { createView } from './view/index.ts';

const SEATS: Seat[] = [0, 1, 2];
const SCREENS: readonly string[] = ['build', 'stand', 'walk', 'dance', 'sleep', ...TASKS] satisfies Screen[];

const options = urlOptions();
const players = new Players();
const audio = createAudio();
const view = createView(document.querySelector<HTMLCanvasElement>('#game')!);

let sim: Sim | null = null; // null = the join screen
let bot = false;
let joinDemo = -1;          // seconds into the scripted join screen, -1 = real players
const sit = (seat: number) => audio.join(seat as Seat);
const lobby = new Lobby(players, sit);
const session = new Session(players, sit);
// Clear of the grown-up on the giant's head, and of the sleeping giant and its stars.
const extras = new Extras(players, { slug: 'block-giant', kind: 'points', hudAt: [30, 10], boardAt: [57, 122] });
const contest = new Contest(extras);
const present = () => session.present as Present;

function startGame(at?: Screen): void {
  const seed = options.seed ?? Math.floor(Math.random() * 2 ** 31);
  sim = at ? startAt(seed, present(), at) : createSim(seed, present());
  if (!bot || options.demo) contest.begin(); // a bot started from the console earns the family nothing
}

function toJoin(): void {
  sim = null;
  bot = session.paused = false;
  lobby.reset();
  extras.hide();
}

function updateJoin(dt: number): void {
  if (joinDemo >= 0) {
    joinDemo += dt;
    for (const s of SEATS) players.setScripted(`demo:${s}`, { any: joinDemo > 1 + s && joinDemo % 1.4 < 0.2 });
  }
  if (extras.join(dt)) return lobby.reset(); // its panel is open
  if (!lobby.update(dt)) return;
  session.begin();
  startGame();
}

function updateGame(state: Sim['state'], dt: number): void {
  if (state.done) return bot ? startGame() : toJoin();
  if (bot) return;
  // Under the stars any button ends the run, so there Start belongs to the sim.
  if (session.update(dt, state.phase !== 'sleep')) toJoin();
}

/** null = nobody plays this seat and the sim moves it. A pad that just died is only idle hands for a while. */
const inputs = (presses: readonly Press[]): Inputs => SEATS.map((seat): SeatInput | null => session.present[seat]
  ? { ...players.move(seat), a: players.pressed(seat, 'a'), aPressed: presses[seat].a, startPressed: presses[seat].start }
  : null) as Inputs;

run<GameEvent>({
  update: (dt) => { if (sim) updateGame(sim.state, dt); else updateJoin(dt); },
  running: () => sim !== null && !session.paused && !sim.state.done,
  tick: (presses) => contest.step(sim!, bot ? botInputs(sim!.state, present()) : inputs(presses)),
  draw(events, dt) {
    audio.update(sim?.state ?? null, events, session.paused || dt === 0);
    if (sim) return view.renderGame(sim.state, events, dt, session.paused);
    view.renderJoin(SEATS.map((s): JoinSeat => ({
      joined: players.seats[s] !== '', device: players.deviceKind(s), pressed: players.pressed(s, 'any'),
    })) as [JoinSeat, JoinSeat, JoinSeat], lobby.go, dt);
  },
  goto(screen) {
    toJoin();
    joinDemo = screen === 'join' ? 0 : -1;
    if (screen === 'join') return;
    if (!SCREENS.includes(screen)) throw new Error(`no such screen: ${screen}`);
    session.begin(SEATS.map((s) => options.crew[s] ?? true));
    bot = true;
    startGame(screen as Screen);
  },
}, {
  players, view, audio, tick: TICK,
  debug: {
    get state() { return sim?.state ?? null; },
    get paused() { return session.paused; },
    set paused(v: boolean) { session.paused = v; },
    set bot(v: boolean) { bot = v; },
  },
});

// Any source change reloads the page: simpler and safer than patching a live scene.
if (import.meta.hot) import.meta.hot.accept(() => location.reload());
