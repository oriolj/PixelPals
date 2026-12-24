/**
 * Giant Snowball, put together. Joining, pausing and leaving are in @shared/runtime/lobby.ts; the
 * loop, the URL parameters and `window.__game` in @shared/runtime/run.ts.
 * Demo screens: join, roll, roll2, roll3, arrive, decorate, party.
 */
import { Players } from '@shared/input/players.ts';
import { Extras } from '@shared/runtime/extras.ts';
import { Lobby, Session } from '@shared/runtime/lobby.ts';
import { setCast } from '@shared/runtime/picks.ts';
import { run, urlOptions, type Press } from '@shared/runtime/run.ts';
import { createAudio } from './audio.ts';
import { trackContest } from './contest.ts';
import { KIDS, TICK, type GameEvent, type Inputs, type JoinSeat, type Phase, type Present, type Seat, type SeatInput, type Sim } from './contract.ts';
import { botInputs } from './sim/bot.ts';
import { createSim, startAt } from './sim/index.ts';
import { CAST } from './view/characters.ts';
import { createView } from './view/index.ts';

const SEATS: Seat[] = [0, 1, 2];
const DEMOS: Record<string, [Phase, number]> = {
  roll: ['roll', 0], roll2: ['roll', 1], roll3: ['roll', 2], arrive: ['arrive', 0], decorate: ['decorate', 2], party: ['party', 2],
};

setCast(CAST);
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
// Both on the left: the middle belongs to the snowman.
const extras = new Extras(players, { slug: 'giant-snowball', kind: 'points', hudAt: [30, 11], boardAt: [58, 57] });
const present = () => session.present as Present;

function startGame(at?: [Phase, number]): void {
  const seed = options.seed ?? Math.floor(Math.random() * 2 ** 31);
  sim = at ? startAt(seed, present(), at[0], at[1]) : createSim(seed, present());
  if (!bot || options.demo) extras.begin(); // a bot started from the console leaves no result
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
  if (extras.join(dt)) return lobby.reset();
  if (!lobby.update(dt)) return;
  session.begin();
  startGame();
}

function updateGame(state: Sim['state'], dt: number): void {
  trackContest(extras, state, present());
  if (state.done) return bot ? startGame() : toJoin();
  if (bot) return;
  // While decorating, Start means "we are done" and belongs to the sim.
  if (session.update(dt, state.phase !== 'decorate')) return toJoin();
  for (const kid of KIDS) state.sleds[kid].present = session.present[kid + 1];
}

const inputs = (presses: readonly Press[]): Inputs => SEATS.map((seat): SeatInput | null => players.seats[seat]
  ? { ...players.move(seat), a: players.pressed(seat, 'a'), aPressed: presses[seat].a, startPressed: presses[seat].start }
  : null) as Inputs;

run<GameEvent>({
  update: (dt) => { if (sim) updateGame(sim.state, dt); else updateJoin(dt); },
  running: () => sim !== null && !session.paused && !sim.state.done,
  tick: (presses) => sim!.step(bot ? botInputs(sim!.state, present()) : inputs(presses)),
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
    if (!DEMOS[screen]) throw new Error(`no such screen: ${screen}`);
    session.begin(SEATS.map((s) => options.crew[s] ?? true));
    bot = true;
    startGame(DEMOS[screen]);
  },
}, {
  players, view, audio, tick: TICK,
  debug: {
    get state() { return sim?.state ?? null; },
    get paused() { return session.paused; },
    set paused(v: boolean) { session.paused = v; },
    set bot(v: boolean) { bot = v; if (v && !options.demo) extras.hide(); },
  },
});

// Any source change reloads the page: simpler and safer than patching a live scene.
if (import.meta.hot) import.meta.hot.accept(() => location.reload());
