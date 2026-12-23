import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { Players } from '../input/players.ts';

type FakePad = { index: number; id: string; connected: boolean; mapping: string; axes: number[]; buttons: { pressed: boolean; value: number }[] };
let slots: (FakePad | null)[];
let target: EventTarget;
let players: Players;
let quits: number;

const FRAME = 1 / 60;
const poll = (n = 1) => { for (let i = 0; i < n; i++) players.poll(FRAME); };

/** A pad with the given buttons down. */
function pad(index: number, down: number[] = [], opts: { axes?: number[]; count?: number; mapping?: string; id?: string } = {}) {
  const count = opts.count ?? 17;
  slots[index] = {
    index, id: opts.id ?? 'pad', connected: true, mapping: opts.mapping ?? 'standard', axes: opts.axes ?? [0, 0, 0, 0],
    buttons: Array.from({ length: count }, (_, i) => ({ pressed: down.includes(i), value: +down.includes(i) })),
  };
}
const raw = (index: number, down: number[], count: number, axes: number[]) => pad(index, down, { count, axes, mapping: '' });

function key(type: 'keydown' | 'keyup', code: string, mods: Partial<KeyboardEventInit> = {}) {
  const e = Object.assign(new Event(type, { cancelable: true }), { code, repeat: false, ctrlKey: false, shiftKey: false, altKey: false, metaKey: false, ...mods });
  target.dispatchEvent(e);
  return e;
}

beforeEach(() => {
  slots = [null, null, null, null];
  target = new EventTarget();
  quits = 0;
  vi.stubGlobal('navigator', { getGamepads: () => slots });
  players = new Players({ target: target as Window });
  players.onQuit = () => { quits++; };
});
afterEach(() => vi.unstubAllGlobals());

describe('keyboard', () => {
  it('gives each block its own keys', () => {
    players.join('kb:0'); players.join('kb:1'); players.join('kb:2');
    key('keydown', 'KeyD'); key('keydown', 'ArrowUp'); key('keydown', 'KeyG');
    poll();
    expect([0, 1, 2].map((s) => players.move(s))).toEqual([{ x: 1, y: 0 }, { x: 0, y: -1 }, { x: 0, y: 0 }]);
    expect([0, 1, 2].map((s) => players.pressed(s, 'a'))).toEqual([false, false, true]);
    expect(players.pressed(0, 'any')).toBe(true);
  });

  it.each([
    ['kb:0', 'ShiftLeft', 'a'], ['kb:0', 'Tab', 'a'], ['kb:0', 'KeyQ', 'b'], ['kb:0', 'Escape', 'start'],
    ['kb:1', 'Enter', 'a'], ['kb:1', 'ControlRight', 'a'], ['kb:1', 'ShiftRight', 'a'], ['kb:1', 'Backspace', 'b'], ['kb:1', 'KeyP', 'start'],
    ['kb:2', 'Space', 'a'],
  ] as const)('%s: %s is %s', (device, code, button) => {
    key('keydown', code); poll();
    expect(players.unseatedJustPressed(button)).toEqual([device]);
  });

  it('reports an edge once, ignoring key repeat', () => {
    players.joinSeat('kb:2', 0);
    key('keydown', 'Space'); poll();
    expect(players.justPressed(0, 'a')).toBe(true);
    key('keydown', 'Space', { repeat: true }); poll();
    expect(players.justPressed(0, 'a')).toBe(false);
    expect(players.pressed(0, 'a')).toBe(true);
  });

  it('counts a tap that began and ended between two polls', () => {
    players.joinSeat('kb:2', 0);
    key('keydown', 'Space'); key('keyup', 'Space'); poll();
    expect(players.justPressed(0, 'a')).toBe(true);
    poll();
    expect(players.pressed(0, 'a')).toBe(false);
  });

  it('lets go of everything on blur', () => {
    players.join('kb:0');
    key('keydown', 'KeyW'); key('keydown', 'ShiftLeft'); poll();
    target.dispatchEvent(new Event('blur')); poll();
    expect(players.move(0)).toEqual({ x: 0, y: 0 });
    expect(players.pressed(0, 'any')).toBe(false);
  });

  it('is not faster diagonally', () => {
    players.join('kb:0');
    key('keydown', 'KeyW'); key('keydown', 'KeyD'); poll();
    expect(Math.hypot(players.move(0).x, players.move(0).y)).toBeCloseTo(1);
  });

  it('prevents game keys and leaves browser keys alone', () => {
    for (const code of ['Tab', 'Space', 'ArrowDown', 'Backspace', 'F1']) expect(key('keydown', code).defaultPrevented, code).toBe(true);
    expect(key('keydown', 'KeyW', { ctrlKey: true }).defaultPrevented).toBe(true);
    target.dispatchEvent(new Event('blur'));
    for (const code of ['F5', 'F11', 'F12', 'MetaLeft']) expect(key('keydown', code).defaultPrevented, code).toBe(false);
    expect(key('keydown', 'KeyR', { ctrlKey: true }).defaultPrevented).toBe(false);
    expect(key('keydown', 'KeyI', { ctrlKey: true, shiftKey: true }).defaultPrevented).toBe(false);
    poll();
    expect(players.unseatedJustPressed('any')).toEqual([]);
  });

  it('does not reload when one child holds Right Ctrl and another presses R', () => {
    key('keydown', 'ControlRight', { ctrlKey: true });
    expect(key('keydown', 'KeyR', { ctrlKey: true }).defaultPrevented).toBe(true);
    poll();
    expect(players.unseatedJustPressed('a')).toEqual(['kb:1', 'kb:2']);
  });

  it('quits at once on Ctrl+Q', () => {
    key('keydown', 'KeyQ', { ctrlKey: true });
    expect(quits).toBe(1);
  });

  it('needs a hold to quit with Right Ctrl, which is a player button', () => {
    key('keydown', 'ControlRight', { ctrlKey: true }); poll();
    key('keydown', 'KeyQ', { ctrlKey: true });
    for (let i = 0; i < 80; i++) players.poll(1 / 60);
    expect(quits).toBe(0);
    for (let i = 0; i < 20; i++) players.poll(1 / 60);
    expect(quits).toBe(1);
  });

  it('keeps F5 and Ctrl+R from the browser on the TV', () => {
    players.dispose();
    players = new Players({ target: target as Window, kiosk: true });
    for (const code of ['F5', 'F11', 'F12']) expect(key('keydown', code).defaultPrevented, code).toBe(true);
    expect(key('keydown', 'KeyR', { ctrlKey: true }).defaultPrevented).toBe(true);
    expect(key('keydown', 'MetaLeft').defaultPrevented).toBe(false);
  });

  it('stops listening after dispose', () => {
    players.dispose();
    key('keydown', 'Space'); poll();
    expect(players.unseatedJustPressed('a')).toEqual([]);
  });
});

describe('standard pads', () => {
  it('joins with the very press that reveals the pad', () => {
    poll();
    pad(0, [0]); poll();
    expect(players.unseatedJustPressed('a')).toEqual(['pad:0']);
    expect(players.join('pad:0')).toBe(0);
    // That press only takes the seat: it must not also start, pause or leave.
    expect([players.justPressed(0, 'a'), players.justPressed(0, 'any')]).toEqual([false, true]);
    poll();
    expect(players.pressed(0, 'a')).toBe(false);
    pad(0); poll(); pad(0, [0]); poll();
    expect(players.justPressed(0, 'a')).toBe(true);
  });

  it.each([[0, 'a'], [2, 'a'], [7, 'a'], [1, 'b'], [9, 'start'], [3, 'any'], [16, 'any']] as const)('button %i is %s', (button, name) => {
    pad(0, [button]); poll();
    expect(players.unseatedJustPressed('any')).toEqual(['pad:0']);
    for (let i = 0; name === 'start' && i < 8 && !players.unseatedJustPressed(name).length; i++) poll(); // it waits a moment for Back
    expect(players.unseatedJustPressed(name)).toEqual(['pad:0']);
  });

  it('applies the dead zone, keeps length <= 1, and lets the d-pad win', () => {
    players.join('pad:0');
    pad(0, [], { axes: [0.2, 0.1, 0, 0] }); poll();
    expect(players.move(0)).toEqual({ x: 0, y: 0 });
    pad(0, [], { axes: [1, 1, 0, 0] }); poll();
    expect(Math.hypot(players.move(0).x, players.move(0).y)).toBeCloseTo(1);
    pad(0, [14, 12], { axes: [1, 0, 0, 0] }); poll();
    expect(players.move(0).x).toBeLessThan(0);
    expect(players.move(0).y).toBeLessThan(0);
  });

  it('frees the seat on unplug and can rejoin', () => {
    const left: unknown[] = [];
    players.onLeave = (...args) => left.push(args);
    pad(1, [0]); poll(); players.join('pad:1');
    slots[1] = null; poll();
    expect(players.seats).toEqual(['', '', '']);
    expect(left).toEqual([[0, 'pad:1']]);
    pad(1, [0]); poll();
    expect(players.unseatedJustPressed('a')).toEqual(['pad:1']);
  });

  it('treats a different pad in the same slot as a new device', () => {
    pad(0, [0]); poll(); players.join('pad:0');
    pad(0, [0], { id: 'another' }); poll();
    expect(players.seats[0]).toBe('');
    expect(players.unseatedJustPressed('a')).toEqual(['pad:0']);
  });

  it('works without a Gamepad API', () => {
    vi.stubGlobal('navigator', {});
    expect(() => poll()).not.toThrow();
  });
});

describe('raw pads (mapping "")', () => {
  const join = () => { players.join('pad:0'); };

  it('xpad order: hat on the last axes, triggers resting at -1 are no stick', () => {
    raw(0, [0], 11, [0, 0, -1, 0, 0, -1, 0, 0]); join(); poll();
    expect(players.pressed(0, 'a')).toBe(true);
    expect(players.move(0)).toEqual({ x: 0, y: 0 });
    raw(0, [], 11, [0, 0, -1, 0, 0, -1, -1, 0]); poll();
    expect(players.move(0)).toEqual({ x: -1, y: 0 });
    raw(0, [], 11, [0, 0, -1, 0, 0, 0.2, 0, 0]); poll();
    raw(0, [], 11, [0, 0, -1, 0, 0, 1, 0, 0]); poll();
    expect(players.justPressed(0, 'a')).toBe(true);
    raw(0, [7], 11, [0, 0, -1, 0, 0, -1, 0, 0]); poll(8);
    expect(players.pressed(0, 'start')).toBe(true);
  });

  it('xpad order: a quick first pull of the trigger counts', () => {
    raw(0, [], 11, [0, 0, -1, 0, 0, -1, 0, 0]); join(); poll();
    expect(players.pressed(0, 'a')).toBe(false);
    raw(0, [], 11, [0, 0, -1, 0, 0, 1, 0, 0]); poll();
    expect(players.justPressed(0, 'a')).toBe(true);
  });

  it('DInput order: start is 9, d-pad is a hat', () => {
    raw(0, [1], 12, [0, 0, 0, 0, 0, 0]); join(); poll();
    expect(players.pressed(0, 'a')).toBe(true);
    raw(0, [9], 12, [0, 0, 0, 0, 0, 1]); poll(8);
    expect(players.pressed(0, 'start')).toBe(true);
    expect(players.move(0)).toEqual({ x: 0, y: 1 });
    raw(0, [2], 12, [0, 0, 0, 0, 0, 0]); poll();
    expect(players.pressed(0, 'b')).toBe(true);
  });

  it('Android order: start is 11', () => {
    raw(0, [11], 15, [0, 0, 0, 0, 0, 0, 0, 0]); join(); poll(8);
    expect(players.pressed(0, 'start')).toBe(true);
    expect(players.pressed(0, 'any')).toBe(true);
  });

  it('a trigger among the last axes is not a d-pad', () => {
    raw(0, [0], 11, [0, 0, -1, 0, 0, -1]); join(); poll();
    expect(players.move(0)).toEqual({ x: 0, y: 0 });
    raw(0, [], 11, [0, 0, -1, 0, 0, 0.1]); poll();
    raw(0, [], 11, [0, 0, -1, 0, 0, 1]); poll();
    expect(players.move(0)).toEqual({ x: 0, y: 0 });
  });

  it('xpad order without a hat: a trigger that reads 0 until pulled never steers', () => {
    raw(0, [], 11, [0, 0, 0, 0, 0, 0]); join(); poll();
    raw(0, [], 11, [0, 0, 0, 0, 0, 1]); poll();
    expect([players.pressed(0, 'a'), players.move(0)]).toEqual([true, { x: 0, y: 0 }]);
    raw(0, [], 11, [0, 1, 0, 0, 0, -1]); poll();
    expect(players.move(0)).toEqual({ x: 0, y: 1 });
  });

  it.each([[11, [6, 7]], [10, [8, 9]], [12, [8, 9]], [16, [10, 11]]])('%i buttons: the quit combo is %j', (count, combo) => {
    const axes = [0, 0, 0, 0, 0, 0];
    raw(0, [], count, axes); poll();
    raw(0, combo, count, axes); poll(91);
    expect(quits).toBe(1);
  });
});

describe('quit combo', () => {
  it.each([[[8], [8, 9]], [[9], [8, 9]], [[8, 9], [8, 9]]])('an aborted combo (%j first) is not a Start', (first, both) => {
    pad(0); poll(); players.join('pad:0');
    let starts = 0;
    const step = (n: number) => { for (let i = 0; i < n; i++) { poll(); starts += +players.justPressed(0, 'start'); } };
    pad(0, first); step(3); pad(0, both); step(20); pad(0, [9]); step(20); pad(0); step(5);
    expect(starts).toBe(0);
    pad(0, [9]); step(2); pad(0); step(5); // a quick tap still counts, once
    expect(starts).toBe(1);
    pad(0, [9]); step(30); pad(0); step(5);
    expect(starts).toBe(2);
  });

  it('needs 1.5 s, on any pad, seated or not', () => {
    pad(3); poll();
    pad(3, [8, 9]); poll(45);
    expect(players.quitProgress).toBeCloseTo(0.5, 1);
    expect(quits).toBe(0);
    poll(46);
    expect(quits).toBe(1);
    expect(players.quitProgress).toBe(0);
    poll(200);
    expect(quits).toBe(1);
  });

  it('starts over when let go', () => {
    pad(0); poll();
    pad(0, [8, 9]); poll(80);
    pad(0, [8]); poll();
    expect(players.quitProgress).toBe(0);
    pad(0, [8, 9]); poll(80);
    expect(quits).toBe(0);
  });

  it('ignores a combo held since before the game until it is released', () => {
    pad(0, [8, 9]); poll(300);
    expect(quits).toBe(0);
    pad(0); poll();
    pad(0, [8, 9]); poll(91);
    expect(quits).toBe(1);
  });

  it('does not add up across two pads, nor in one long stall', () => {
    pad(0); pad(1); poll();
    pad(0, [8]); pad(1, [9]); poll(200);
    pad(0, [8, 9]); players.poll(10);
    expect(quits).toBe(0);
  });

  it('by default posts /__quit, then closes the window even if that fails', async () => {
    const fetch = vi.fn(() => Promise.reject(new Error('offline')));
    const close = vi.fn();
    vi.stubGlobal('fetch', fetch); vi.stubGlobal('close', close);
    new Players({ target: target as Window }).onQuit();
    await vi.waitFor(() => expect(close).toHaveBeenCalledOnce());
    expect(fetch).toHaveBeenCalledWith('/__quit', { method: 'POST' });
  });
});

describe('seats and scripted devices', () => {
  it('steers with I J K L, and a stray key does not take the first seat', () => {
    expect(players.join('kb:2')).toBe(1);
    key('keydown', 'KeyL'); poll();
    expect([players.move(1), players.pressed(1, 'a')]).toEqual([{ x: 1, y: 0 }, false]);
  });

  it('fills the first free seat and never seats a device twice', () => {
    expect(['kb:0', 'kb:0', 'demo:0', 'kb:1', 'kb:2'].map((d) => players.join(d))).toEqual([0, -1, 1, 2, -1]);
    expect([0, 1, 2].map((s) => players.deviceKind(s))).toEqual(['keys', 'demo', 'keys']);
    players.leave(1);
    expect(players.joinSeat('pad:0', 0)).toBe(false);
    expect(players.joinSeat('pad:0', 1)).toBe(true);
    expect(players.deviceKind(1)).toBe('pad');
    players.reset();
    expect(players.seats).toEqual(['', '', '']);
    expect(players.deviceKind(0)).toBeNull();
  });

  it('runs scripted input through the same path', () => {
    players.join('demo:0');
    players.setScripted('demo:0', { x: 3, a: true }); poll();
    expect(players.move(0)).toEqual({ x: 1, y: 0 });
    expect(players.justPressed(0, 'any')).toBe(true);
    players.clearScripted('demo:0'); poll();
    expect(players.pressed(0, 'a')).toBe(false);
  });

  it('empty seats and pads without motors are quiet', () => {
    pad(0, [0]); poll(); players.join('pad:0');
    expect(players.move(2)).toEqual({ x: 0, y: 0 });
    expect(players.pressed(2, 'any')).toBe(false);
    expect(() => { players.rumble(0, 1, 1, 50); players.rumble(2, 1, 1, 50); }).not.toThrow();
  });
});
