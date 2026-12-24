/**
 * Treasure Mine, put together. Joining, pausing and leaving are in @shared/runtime/lobby.ts; the
 * loop, the URL parameters and `window.__game` in @shared/runtime/run.ts.
 * Demo screens: join, dig, dig1b, dig2, dig2b, dig3, dig3b, descend, ride, room, party.
 */
import { Players } from '@shared/input/players.ts';
import { paceOf } from '@shared/blocks/index.ts';
import { Extras } from '@shared/runtime/extras.ts';
import { Lobby, Session } from '@shared/runtime/lobby.ts';
import { run, urlOptions, type Press } from '@shared/runtime/run.ts';
import { createAudio } from './audio.ts';
import { DEPTHS, TICK, type GameEvent, type Inputs, type JoinSeat, type Phase, type Present, type Seat, type SeatInput, type Sim } from './contract.ts';
import { botInputs } from './sim/bot.ts';
import { createScore, keepScore } from './score.ts';
import { createSim, startAt } from './sim/index.ts';
import { createView } from './view/index.ts';

const SEATS: Seat[] = [0, 1, 2];
const DEMOS: Record<string, [Phase, number]> = {
  dig: ['dig', 0], dig1b: ['dig', 1], dig2: ['dig', 2], dig2b: ['dig', 3], dig3: ['dig', 4], dig3b: ['dig', 5],
  descend: ['descend', 1], ride: ['ride', DEPTHS - 1], room: ['room', DEPTHS - 1], party: ['party', DEPTHS - 1],
};

/** The helper's picture in the panel of the join screen. */
const MOLE = ['..yyyyy..', '.yyywyyy.', '..nnnnn..', '.nwknwkn.', '.nnnqnnn.', 'qnnnnnnnq', 'qq.nnn.qq'];

const options = urlOptions();
const players = new Players();
const extras = new Extras(players, { slug: 'treasure-mine', kind: 'points', helper: MOLE, hudAt: [28, 12], boardAt: [262, 62] });
const audio = createAudio();
const view = createView(document.querySelector<HTMLCanvasElement>('#game')!);

let sim: Sim | null = null; // null = the join screen
let bot = false;
let score = createScore();
let joinDemo = -1;          // seconds into the scripted join screen, -1 = real players
const sit = (seat: number) => audio.join(seat as Seat);
const lobby = new Lobby(players, sit);
const session = new Session(players, sit);
const present = () => session.present as Present;

/** A bot's run is no result, except in a ?demo page, which keeps nothing. */
const counts = () => !bot || options.demo !== null;

function startGame(at?: [Phase, number]): void {
  const seed = options.seed ?? Math.floor(Math.random() * 2 ** 31);
  sim = at ? startAt(seed, present(), at[0], at[1], extras.helper) : createSim(seed, present(), extras.helper);
  score = createScore();
  if (counts()) extras.begin(); else extras.hide();
}

function toJoin(): void {
  sim = null;
  extras.hide();
  bot = session.paused = false;
  lobby.reset();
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
  if (state.done) return bot ? startGame() : toJoin();
  if (bot) return;
  // At the party Start means "we are done" and belongs to the sim.
  if (session.update(dt, state.phase !== 'party')) return toJoin();
  state.present = present();
}

const inputs = (presses: readonly Press[]): Inputs => SEATS.map((seat): SeatInput | null => players.seats[seat]
  ? { ...players.move(seat), a: players.pressed(seat, 'a'), aPressed: presses[seat].a, startPressed: presses[seat].start, pace: paceOf(seat) }
  : null) as Inputs;

run<GameEvent>({
  update: (dt) => { if (sim) updateGame(sim.state, dt); else updateJoin(dt); },
  running: () => sim !== null && !session.paused && !sim.state.done,
  tick(presses) {
    const { state } = sim!, events = sim!.step(bot ? botInputs(state, present()) : inputs(presses));
    if (counts()) keepScore(extras, score, state, events);
    return events;
  },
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
    set bot(v: boolean) { bot = v; },
  },
});

// Any source change reloads the page: simpler and safer than patching a live scene.
if (import.meta.hot) import.meta.hot.accept(() => location.reload());
