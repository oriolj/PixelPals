import { expect, it } from 'vitest';
import { Players } from '../input/players.ts';
import { asPad, Wiimotes, type WiiButton } from '../input/wiimotes.ts';

function rig() {
  const source: Pick<EventSource, 'onmessage'> = { onmessage: null };
  const players = new Players({ target: new EventTarget() as unknown as Window });
  const wii = new Wiimotes(players, source);
  const send = (line: object) => source.onmessage!.call(null as never, { data: JSON.stringify(line) } as MessageEvent);
  const hold = (id: string, ...buttons: WiiButton[]) => send({ id, buttons, accel: [0, 0, 100], gyro: null, nunchuk: null });
  return { players, wii, send, hold };
}

it('takes a seat like a pad and gives it back when it disconnects', () => {
  const { players, wii, send, hold } = rig();
  const left: number[] = [];
  players.onLeave = (seat) => left.push(seat);
  hold('x'); hold('y');
  players.poll(1 / 60);
  hold('y', 'a');
  players.poll(1 / 60);
  expect(players.unseatedJustPressed('any')).toEqual(['wii:1']);
  expect(players.join('wii:1')).toBe(0);
  expect(players.deviceKind(0)).toBe('pad');
  hold('y', 'up');
  players.poll(1 / 60);
  expect(players.move(0)).toEqual({ x: 0, y: -1 });
  send({ id: 'y', gone: true });
  expect(left).toEqual([0]);
  expect(wii.list.map((w) => w.n)).toEqual([0]);
  hold('z');
  expect(wii.list.map((w) => w.n)).toEqual([0, 1]);
});

it('Minus + Plus held leaves the game, without a pause on the way', () => {
  const { players, hold } = rig();
  let quits = 0, starts = 0;
  players.onQuit = () => quits++;
  hold('x'); players.poll(1 / 60); players.join('wii:0');
  const run = (seconds: number) => { for (let t = 0; t < seconds; t += 1 / 60) { players.poll(1 / 60); if (players.justPressed(0, 'start')) starts++; } };
  hold('x', 'plus'); run(0.05);
  hold('x', 'plus', 'minus'); run(1.6);
  expect([quits, starts]).toEqual([1, 0]);
  hold('x'); run(0.1); hold('x', 'plus'); run(0.3);
  expect([quits, starts]).toEqual([1, 1]);
});

it('a nunchuk stick steers, with up as up, and rests in the middle', () => {
  const pad = (x: number, y: number) => asPad({ buttons: new Set(), nunchuk: { x, y, accel: [0, 0, 0] } });
  expect(pad(0, 90)).toMatchObject({ x: 0, y: -1, any: true });
  expect(pad(8, -8)).toMatchObject({ x: 0, y: 0, any: false });
});
