/** main.ts itself, with the picture, the sound and the frame loop taken away. */
import { beforeEach, expect, it, vi } from 'vitest';
import type { GameState } from '../src/contract.ts';
import type { Players } from '@shared/input/players.ts';
import type { Game, Parts } from '@shared/runtime/run.ts';

const DT = 1 / 30, KEY = 'sky-bridge.extras';
interface Debug { state: GameState | null; paused: boolean; bot: boolean }
let game: Game<unknown>, players: Players, debug: Debug, saved: Map<string, string>;

vi.mock('../src/view/index.ts', () => ({ createView: () => ({ renderGame() {}, renderJoin() {} }) }));
vi.mock('../src/audio.ts', () => ({ createAudio: () => ({ join() {}, update() {} }) }));
vi.mock('@shared/runtime/run.ts', async (original) => ({
  ...await original<object>(),
  run: (g: Game<unknown>, parts: Parts) => { game = g; players = parts.players; debug = parts.debug as Debug; },
}));

async function open(switches: object, search = ''): Promise<void> {
  saved = new Map([[KEY, JSON.stringify({ version: 1, board: [], ...switches })]]);
  vi.stubGlobal('localStorage', { getItem: (k: string) => saved.get(k) ?? null, setItem: (k: string, v: string) => { saved.set(k, v); } });
  vi.stubGlobal('location', { search });
  vi.stubGlobal('addEventListener', () => {});
  vi.stubGlobal('document', { querySelector: () => null, createElement: () => ({ style: {}, getContext: () => null }), body: { append() {} } });
  vi.resetModules();
  await import('../src/main.ts');
}
/** One frame, as run.ts does it. */
function frame(): void {
  players.poll(DT);
  game.update(DT);
  for (let i = 0; i < 2 && game.running(); i++) game.tick([0, 1, 2].map((s) => ({ a: i === 0 && players.justPressed(s, 'a'), start: i === 0 && players.justPressed(s, 'start') })));
}
const frames = (n: number) => { for (let i = 0; i < n; i++) frame(); };
function tap(seat: number, s: object): void {
  players.setScripted(`pad:${seat}`, s); frames(2);
  players.setScripted(`pad:${seat}`, {}); frames(2);
}
/** Everybody lets go. With no child here the bird builds and the breeze pushes: the quickest whole run. */
function start(seats = [0]): void { for (const s of seats) tap(s, { a: true }); tap(0, { start: true }); }
const until = (phase: string) => { for (let i = 0; i < 30000 && debug.state?.phase !== phase; i++) frame(); expect(debug.state?.phase).toBe(phase); };
const board = () => JSON.parse(saved.get(KEY)!).board as { value: number; crew: boolean[] }[];

beforeEach(() => { vi.unstubAllGlobals(); });

it('a run that reaches the party is remembered once, with its clock and its crew', async () => {
  await open({ contest: true });
  start();
  until('slide');
  expect(board()).toEqual([]);
  until('party');
  frames(200);
  expect(board()).toEqual([{ value: debug.state!.clock, crew: [true, false, false] }]);
  tap(0, { start: true });
  expect(debug.state).toBeNull();
  frames(60);
  expect(board().length).toBe(1);
}, 60000);

it('a run that is left is not, and a pause does not count', async () => {
  await open({ contest: true });
  start();
  frames(60);
  const at = debug.state!.clock;
  tap(0, { start: true });
  frames(90);
  expect(debug.paused).toBe(true);
  expect(debug.state!.clock - at).toBeLessThan(0.2);
  tap(0, { b: true });
  expect(debug.state).toBeNull();
  expect(board()).toEqual([]);
});

it('off, nothing is remembered; nor from a bot in the real game', async () => {
  await open({ contest: false });
  start();
  until('party');
  expect(board()).toEqual([]);
  await open({ contest: true });
  game.goto('party');
  frames(30);
  expect(debug.state!.phase).toBe('party');
  expect(board()).toEqual([]);
}, 60000);

it('the switch reaches the bird, and the panel does not start the game', async () => {
  await open({ helper: true });
  tap(0, { a: true }); tap(1, { a: true });
  tap(0, { y: -1 });          // the panel
  tap(0, { x: 1 });           // from the clock to the bird
  tap(0, { a: true });
  tap(0, { start: true });    // closes it
  expect(debug.state).toBeNull();
  expect(JSON.parse(saved.get(KEY)!)).toMatchObject({ contest: false, helper: false });
  tap(0, { start: true });
  expect(debug.state!.helper.here).toBe(false);
});
