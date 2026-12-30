/**
 * Wii Remotes with everything they have: d-pad, tilt, Motion Plus, nunchuk (Chromium alone sees 7 buttons).
 * They come from the TV host (host/wiimotes.py through GET /__wiimotes), so not under `make dev`.
 *
 *   const wii = new Wiimotes(players);
 *   wii.list[0]?.gyro           motion, for games that want it
 *
 * Given a Players, each remote is also an ordinary device `wii:<n>` that can take a seat: d-pad or nunchuk
 * stick to move, A and B, Plus = Start, Minus = Back (so Minus+Plus held leaves the game).
 */
import type { DeviceState, Players } from './players.ts';

export type WiiButton = 'up' | 'down' | 'left' | 'right' | 'a' | 'b' | '1' | '2' | 'plus' | 'minus' | 'home' | 'c' | 'z';
type Vec = [number, number, number];
export interface Wiimote {
  /** Its device number: `wii:<n>`. Kept until it disconnects, then free again. */
  n: number;
  buttons: ReadonlySet<WiiButton>;
  /** Raw kernel values. null: no such part (gyro = Motion Plus, built into the "Plus" remotes). */
  accel: Vec | null; gyro: Vec | null;
  nunchuk: { x: number; y: number; accel: Vec } | null;
}
type Line = { id: string; gone: true } | ({ id: string; gone?: undefined; buttons: WiiButton[] } & Pick<Wiimote, 'accel' | 'gyro' | 'nunchuk'>);

const NUNCHUK_REACH = 90; // of the kernel's +-120, which real sticks do not reach
const DEAD = 0.25;

/** A remote pointed at the TV, as a pad. */
export function asPad({ buttons, nunchuk }: Pick<Wiimote, 'buttons' | 'nunchuk'>): DeviceState {
  const on = (b: WiiButton) => buttons.has(b);
  let x = +on('right') - +on('left'), y = +on('down') - +on('up');
  if (!x && !y && nunchuk && Math.hypot(nunchuk.x, nunchuk.y) > DEAD * NUNCHUK_REACH) {
    x = nunchuk.x / NUNCHUK_REACH;
    y = -nunchuk.y / NUNCHUK_REACH; // up is + on a nunchuk
  }
  return { x, y, a: on('a') || on('2') || on('z'), b: on('b') || on('1') || on('c'), start: on('plus'), back: on('minus'), any: buttons.size > 0 || !!x || !!y };
}

export class Wiimotes {
  private readonly byId = new Map<string, Wiimote>();
  private readonly players?: Players;

  constructor(players?: Players, source: Pick<EventSource, 'onmessage'> = new EventSource('/__wiimotes')) {
    this.players = players;
    source.onmessage = (e) => this.hear(JSON.parse(e.data) as Line);
  }

  /** In device order; no holes. */
  get list(): Wiimote[] { return [...this.byId.values()].sort((a, b) => a.n - b.n); }

  private hear(line: Line): void {
    const old = this.byId.get(line.id);
    if (line.gone) {
      this.byId.delete(line.id);
      if (old) this.players?.unplug(`wii:${old.n}`);
      return;
    }
    let n = old?.n ?? 0;
    if (!old) for (const taken = new Set(this.list.map((w) => w.n)); taken.has(n);) n++;
    const { accel, gyro, nunchuk } = line;
    const wiimote: Wiimote = { n, buttons: new Set(line.buttons), accel, gyro, nunchuk };
    this.byId.set(line.id, wiimote);
    this.players?.setScripted(`wii:${n}`, asPad(wiimote));
  }
}
