/** The smallest possible game: press anything to join. Shows every seat, so it is
 *  also a way to check real pads (see tests/pads.e2e.mjs for the command). */
import { Players } from '@shared/input/players.ts';
import { reportToHost } from '@shared/runtime/host.ts';

const players = new Players({ seatCount: 4 });
const presses: string[] = [];
Object.assign(window, { players, presses });

let last = performance.now();
function frame(now: number) {
  players.poll((now - last) / 1000);
  last = now;
  for (const device of players.unseatedJustPressed('any')) players.join(device);
  players.seats.forEach((device, seat) => { if (players.justPressed(seat, 'any')) presses.push(device); });
  document.getElementById('out')!.textContent = JSON.stringify({
    quit: players.quitProgress,
    seats: players.seats.map((device, s) => device && {
      device, move: players.move(s), down: (['a', 'b', 'start', 'any'] as const).filter((b) => players.pressed(s, b)),
    }),
    pads: navigator.getGamepads().filter((p) => p).map((p) => `${p!.index} [${p!.mapping}] ${p!.id}`),
  }, null, 1);
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);
if (!location.search.includes('silent')) reportToHost();
