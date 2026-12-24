import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { Players, type DeviceState } from '../input/players.ts';
import { Lobby, Session } from '../runtime/lobby.ts';
import { pickOf, resetPicks, setCast } from '../runtime/picks.ts';

let players: Players, lobby: Lobby, session: Session;
const DT = 1 / 60;
const set = (device: string, s: Partial<DeviceState> = {}) => players.setScripted(device, s);
/** Frames on the join screen; true when the game started. */
function join(frames = 1): boolean {
  for (let i = 0; i < frames; i++) { players.poll(DT); if (lobby.update(DT)) return true; }
  return false;
}
function play(frames = 1, pausable = true): boolean {
  for (let i = 0; i < frames; i++) { players.poll(DT); if (session.update(DT, pausable)) return true; }
  return false;
}
function sit(...devices: string[]) { for (const d of devices) { set(d, { a: true }); join(); set(d); join(); } }

beforeEach(() => {
  resetPicks();
  players = new Players({ target: new EventTarget() as Window });
  lobby = new Lobby(players, () => {});
  session = new Session(players, () => {});
});

describe('join screen', () => {
  it('starts after the grown-up holds A, but not with the press that sat them down', () => {
    set('pad:0', { a: true });
    expect(join(200)).toBe(false);
    set('pad:0'); join();
    set('pad:0', { a: true });
    expect(join(50)).toBe(false);
    expect(join(15)).toBe(true);
  });
  it('the hold does not pass to whoever swaps in', () => {
    sit('pad:0', 'pad:1');
    set('pad:0', { a: true }); join(55);
    set('pad:1', { a: true, y: -1 });
    expect(join(30)).toBe(false);
    expect(players.seats[0]).toBe('pad:1');
  });
  it('left and right choose a character nobody else has, once per flick', () => {
    setCast(5);
    sit('pad:0', 'pad:1');
    expect([0, 1, 2].map(pickOf)).toEqual([0, 1, 2]);
    set('pad:0', { x: 1 }); join(30);
    // 1 is taken by a seated player, 2 only by an empty seat
    expect(pickOf(0)).toBe(2);
    expect(pickOf(2)).toBe(0);
    set('pad:0'); join();
    set('pad:0', { x: -1 }); join(30);
    expect(pickOf(0)).toBe(0);
    expect(players.seats.slice(0, 2)).toEqual(['pad:0', 'pad:1']);
  });
  it('a swap carries the character with the player', () => {
    setCast(6);
    sit('pad:0', 'pad:1');
    set('pad:1', { x: 1 }); join(); set('pad:1'); join();
    const mine = pickOf(1);
    set('pad:1', { y: -1 }); join();
    expect([players.seats[0], pickOf(0)]).toEqual(['pad:1', mine]);
  });
  it('a pad gets the seat a stray key took', () => {
    sit('kb:2', 'pad:0', 'pad:1', 'pad:2');
    expect([...players.seats].sort()).toEqual(['pad:0', 'pad:1', 'pad:2']);
  });
});

describe('a run', () => {
  beforeEach(() => { sit('pad:0', 'pad:1', 'pad:2'); session.begin(); });

  it('children cannot pause or leave, not even when the grown-up\'s pad dies', () => {
    for (const lost of [false, true]) {
      if (lost) { players.clearScripted('pad:0'); players.leave(0); }
      set('pad:1', { start: true, b: true });
      expect(play(5)).toBe(false);
      expect(session.paused).toBe(false);
      set('pad:1'); play();
    }
  });
  it('a replacement pad only sits down', () => {
    players.leave(0);
    session.paused = true;
    set('pad:3', { b: true });
    expect(play(10)).toBe(false);
    expect([players.seats[0], session.paused]).toEqual(['pad:3', true]);
    set('pad:3'); play();
    set('pad:3', { b: true });
    expect(play()).toBe(true);
  });
  it('Start and B together only pause', () => {
    set('pad:0', { start: true, b: true });
    expect(play(5)).toBe(false);
    expect(session.paused).toBe(true);
  });
  it('children can resume a game whose grown-up is gone', () => {
    set('pad:0', { start: true }); play(); players.leave(0); set('pad:1', { start: true }); play();
    expect(session.paused).toBe(false);
  });
  it('an empty seat counts as away after a while, and comes back at once', () => {
    players.leave(2);
    play(600);
    expect(session.present).toEqual([true, true, true]);
    play(400);
    expect(session.present).toEqual([true, true, false]);
    set('pad:5', { a: true }); play();
    expect(session.present).toEqual([true, true, true]);
  });
  it('without a grown-up from the start, the children pause and leave', () => {
    players.leave(0); session.begin();
    set('pad:2', { start: true }); play(); set('pad:2'); play();
    expect(session.paused).toBe(true);
    set('pad:1', { b: true });
    expect(play()).toBe(true);
  });
});

/** A real pad's Start arrives late (it waits for Back), so scripted devices cannot cover this. */
describe('sitting down with Start on a real pad', () => {
  const START = 9;
  let buttons: { pressed: boolean; value: number }[];
  const press = (on: boolean) => { buttons[START] = { pressed: on, value: +on }; };

  beforeEach(() => {
    buttons = Array.from({ length: 17 }, () => ({ pressed: false, value: 0 }));
    const pad = { index: 0, id: 'pad', mapping: 'standard', connected: true, buttons, axes: [0, 0, 0, 0] };
    vi.stubGlobal('navigator', { getGamepads: () => [pad] });
  });
  afterEach(() => { vi.unstubAllGlobals(); });

  // held, and a tap shorter than the wait for Back
  it.each([60, 3])('held %i frames it only takes the seat; the next press starts', (frames) => {
    join();
    press(true);
    expect(join(frames)).toBe(false);
    expect(players.seats[0]).toBe('pad:0');
    press(false);
    expect(join(10)).toBe(false);
    press(true);
    expect(join(10)).toBe(true);
  });
  it.each([60, 3])('held %i frames mid-run it does not pause; the next press does', (frames) => {
    session.begin([true, true, true]);
    play();
    press(true); play(frames);
    expect(players.seats[0]).toBe('pad:0');
    press(false); play(10);
    expect(session.paused).toBe(false);
    press(true); play(10);
    expect(session.paused).toBe(true);
  });
});
