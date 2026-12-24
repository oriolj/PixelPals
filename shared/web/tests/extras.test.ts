import { beforeEach, describe, expect, it } from 'vitest';
import { Players, type DeviceState } from '../input/players.ts';
import { Extras, type ExtrasOptions } from '../runtime/extras.ts';
import { Lobby } from '../runtime/lobby.ts';

const DT = 1 / 60, BIRD = ['pp', 'yy'];
let players: Players, lobby: Lobby, saved: Map<string, string>;
const make = (over: Partial<ExtrasOptions> = {}) => new Extras(players, {
  slug: 'x', kind: 'points', helper: BIRD, search: '',
  storage: { getItem: (k) => saved.get(k) ?? null, setItem: (k, v) => { saved.set(k, v); } }, ...over,
});
/** Frames of a join screen; true when the game started. */
function frames(extras: Extras, s: Partial<DeviceState>, n = 1): boolean {
  players.setScripted('pad:0', s);
  for (let i = 0; i < n; i++) { players.poll(DT); if (!extras.join(DT) && lobby.update(DT)) return true; }
  return false;
}
const tap = (extras: Extras, s: Partial<DeviceState>) => frames(extras, s, 2) || frames(extras, {}, 2);

beforeEach(() => {
  saved = new Map();
  players = new Players({ target: new EventTarget() as Window });
  lobby = new Lobby(players, () => {});
});

describe('the panel', () => {
  it('is competition off and helper on until the grown-up changes it, and remembers', () => {
    const e = make();
    expect([e.contest, e.helper]).toEqual([false, true]);
    tap(e, { a: true }); // sits down
    tap(e, { y: -1 });
    expect(e.open).toBe(true);
    tap(e, { a: true });
    tap(e, { x: 1 }); tap(e, { a: true });
    expect([e.contest, e.helper]).toEqual([true, false]);
    tap(e, { b: true });
    expect(e.open).toBe(false);
    const again = make();
    expect([again.contest, again.helper]).toEqual([true, false]);
  });
  it('the push or press that closes it neither swaps seats nor starts the game', () => {
    const e = make();
    tap(e, { a: true });
    for (const close of [{ y: 1 }, { start: true }, { b: true }]) {
      tap(e, { y: -1 });
      expect(e.open).toBe(true);
      expect(frames(e, close, 90)).toBe(false);
      expect(e.open).toBe(false);
      expect(players.seats[0]).toBe('pad:0');
      frames(e, {}, 3);
    }
    expect(tap(e, { start: true })).toBe(true); // and then all is as before
  });
  it('sitting down with a push up does not open it, and a child cannot', () => {
    const e = make();
    frames(e, { y: -1, any: true }, 5);
    expect(players.seats[0]).toBe('pad:0');
    expect(e.open).toBe(false);
    frames(e, {}, 2);
    players.setScripted('pad:1', { a: true }); frames(e, {}, 2);
    players.setScripted('pad:1', {}); frames(e, {}, 2);
    players.setScripted('pad:1', { x: 1, y: 0 }); frames(e, {}, 2);
    expect(e.open).toBe(false);
  });
  it('closes by itself, and does not exist with nothing to switch', () => {
    const e = make();
    tap(e, { a: true }); tap(e, { y: -1 });
    frames(e, {}, 13 * 60);
    expect(e.open).toBe(false);
    const none = make({ kind: null, helper: undefined });
    tap(none, { y: -1 });
    expect(none.open).toBe(false);
  });
});

describe('the top five', () => {
  const play = (e: Extras, v: number) => { e.begin(); e.show(v); return e.end(v, [true, true, false]); };
  it('does nothing while the contest is off', () => {
    const e = make();
    expect(play(e, 10)).toBe(-1);
    expect(e.board).toEqual([]);
  });
  it('keeps the five best, ties behind the older one', () => {
    const e = make(); e.contest = true;
    expect([10, 30, 20, 30, 5, 1, 40].map((v) => play(e, v))).toEqual([0, 0, 1, 1, 4, -1, 0]);
    expect(e.board.map((r) => r.value)).toEqual([40, 30, 30, 20, 10]);
    expect(make().board).toEqual(e.board);
  });
  it('a run that did nothing is not among the best', () => {
    const e = make(); e.contest = true;
    expect(play(e, 0)).toBe(-1);
    expect(e.board).toEqual([]);
  });
  it('for times, less is better', () => {
    const e = make({ kind: 'time' }); e.contest = true;
    expect([90, 60, 75].map((v) => play(e, v))).toEqual([0, 0, 1]);
    expect(e.textOf(75.9)).toBe('1:15');
  });
  it('counts a run once, and not one that was left', () => {
    const e = make(); e.contest = true;
    e.begin(); e.end(3); e.end(3);
    e.begin(); e.show(9); e.hide(); e.end(9);
    expect(e.board.length).toBe(1);
  });
  it('a demo leaves the family results alone; broken storage is an empty board', () => {
    const e = make({ search: '?demo=x&contest&helper=0' });
    expect([e.contest, e.helper]).toEqual([true, false]);
    play(e, 5);
    expect(saved.size).toBe(0);
    for (const bad of ['{', 'null', '{"version":1,"board":[null,{"value":"x"}]}']) {
      saved.set('x.extras', bad);
      expect(make().board).toEqual([]);
    }
  });
});
