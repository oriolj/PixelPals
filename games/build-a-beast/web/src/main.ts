/**
 * Build a Beast, put together. Joining, pausing and leaving are in @shared/runtime/lobby.ts; the
 * loop, the URL parameters and `window.__game` in @shared/runtime/run.ts.
 * Demo screens: join, build, build2, build3, decorate, wake, wake2, wake3, ride, ride2, ride3, parade.
 */
import { Players } from '@shared/input/players.ts';
import { paceOf } from '@shared/blocks/index.ts';
import { Extras } from '@shared/runtime/extras.ts';
import { Lobby, Session } from '@shared/runtime/lobby.ts';
import { run, urlOptions, type Press } from '@shared/runtime/run.ts';
import { createAudio } from './audio.ts';
import { KIDS, TICK, type GameEvent, type Inputs, type JoinSeat, type Phase, type Present, type Seat, type SeatInput, type Sim } from './contract.ts';
import { botInputs } from './sim/bot.ts';
import { Score } from './score.ts';
import { createSim, startAt } from './sim/index.ts';
import { createView } from './view/index.ts';

const SEATS: Seat[] = [0, 1, 2];
const DEMOS: Record<string, [Phase, number]> = {
  build: ['build', 0], build2: ['build', 1], build3: ['build', 2], decorate: ['decorate', 2],
  wake: ['wake', 0], wake2: ['wake', 1], wake3: ['wake', 2], ride: ['ride', 0], ride2: ['ride', 1], ride3: ['ride', 2], parade: ['parade', 2],
};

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
// The top five stands low in the middle of the parade: the children's beasts stay in sight.
const extras = new Extras(players, { slug: 'build-a-beast', kind: 'points', boardAt: [160, 122] });
let score = new Score();
const present = () => session.present as Present;

function startGame(at?: [Phase, number]): void {
  const seed = options.seed ?? Math.floor(Math.random() * 2 ** 31);
  sim = at ? startAt(seed, present(), at[0], at[1]) : createSim(seed, present());
  score = new Score();
  extras.begin();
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
  if (state.done) return bot ? startGame() : toJoin();
  if (bot) return;
  // While decorating and in the parade, Start means "we are done" and belongs to the sim.
  if (session.update(dt, state.phase !== 'decorate' && state.phase !== 'parade')) return toJoin();
  state.grownup = session.present[0];
  for (const kid of KIDS) state.kids[kid].present = session.present[kid + 1];
}

const inputs = (presses: readonly Press[]): Inputs => SEATS.map((seat): SeatInput | null => players.seats[seat]
  ? { ...players.move(seat), a: players.pressed(seat, 'a'), aPressed: presses[seat].a, startPressed: presses[seat].start, pace: paceOf(seat) }
  : null) as Inputs;

run<GameEvent>({
  update: (dt) => { if (sim) updateGame(sim.state, dt); else updateJoin(dt); },
  running: () => sim !== null && !session.paused && !sim.state.done,
  tick(presses) {
    const { state } = sim!, now = bot ? botInputs(state, present()) : inputs(presses), events = sim!.step(now);
    score.tick(state, now, events);
    extras.show(score.points);
    // The last ride is over: the result stays up while the beasts parade.
    if (events.some((e) => e.type === 'phase' && e.phase === 'parade')) extras.end(score.points, present());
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
    get score() { return score.points; },
    get paused() { return session.paused; },
    set paused(v: boolean) { session.paused = v; },
    set bot(v: boolean) { bot = v; },
  },
});

// Any source change reloads the page: simpler and safer than patching a live scene.
if (import.meta.hot) import.meta.hot.accept(() => location.reload());
