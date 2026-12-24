/**
 * Optional extras every game shares: a score or timer with a local top five ("the contest", OFF by
 * default) and a switch for the game's helper character. The Godot twin is
 * shared/godot/autoload/extras.gd (same panel, same rules).
 *
 * The grown-up pushes UP on the join screen: a panel of pictures opens. Left / right choose, A
 * switches, DOWN / B / Start close it. No words anywhere. A result belongs to the whole crew, never
 * to one child.
 *
 *   const extras = new Extras(players, { slug, kind: 'points' });
 *   if (extras.join(dt)) return;    first thing in the join screen's update, before lobby.update
 *   extras.helper                   may the helper character come?
 *   extras.begin()                  a real run starts (not a demo's)
 *   extras.show(value)              every frame: the score, or seconds
 *   extras.end(value)               finished: remember it, show the top five. Once per run
 *   extras.hide()                   leaving the run or the party
 *
 * begin, show and end do nothing while the contest is off, so games call them unconditionally. A run
 * left early (hide without end) is not kept. Demos never touch the family's results; ?contest and
 * ?helper=0 set the switches for a demo or a capture.
 */
import type { Players } from '../input/players.ts';

export interface Result { value: number; crew: boolean[] }
export interface ExtrasOptions {
  slug: string;
  /** points: more is better. time: less is better, in seconds. null: no contest in this game. */
  kind: 'points' | 'time' | null;
  /** The helper's picture, rows of INK characters. Leave out when the game has no helper. */
  helper?: readonly string[];
  /** Centres on a 320x180 screen, whatever the real size. */
  hintAt?: [number, number]; hudAt?: [number, number]; boardAt?: [number, number];
  /** Tests. */
  storage?: Pick<Storage, 'getItem' | 'setItem'> | null; search?: string;
}
type Switch = 'contest' | 'helper';

export const TOP = 5;
const IDLE_CLOSE = 12;
const VERSION = 1;
const INK: Record<string, string> = {
  k: '#1a1c2c', w: '#f4f4f4', e: '#8b9bb4', r: '#e43b44', o: '#f77622', y: '#ffcd3c', g: '#63c74d', b: '#41a6f6', p: '#8d5bd6', q: '#ff9db4', n: '#8a5a3c',
};
const SEATS = ['#ffd84a', '#3fa7ff', '#ff9a3c'];
const TROPHY = ['yyyyyyyyy', 'y.yywyy.y', 'y.yywyy.y', '.yyywyyy.', '...yyy...', '....y....', '..nnnnn..'];
const CLOCK = ['..eeeee..', '.ewwkwwe.', 'ewwwkwwwe', 'ewwwkkkwe', 'ewwwwwwwe', '.ewwwwwe.', '..eeeee..'];
const UP = ['..w..', '.www.', 'wwwww'];
const GLYPHS: Record<string, string[]> = {
  0: ['###', '#.#', '#.#', '#.#', '###'], 1: ['.#.', '##.', '.#.', '.#.', '###'], 2: ['###', '..#', '###', '#..', '###'],
  3: ['###', '..#', '###', '..#', '###'], 4: ['#.#', '#.#', '###', '..#', '..#'], 5: ['###', '#..', '###', '..#', '###'],
  6: ['###', '#..', '###', '#.#', '###'], 7: ['###', '..#', '..#', '..#', '..#'], 8: ['###', '#.#', '###', '#.#', '###'],
  9: ['###', '#.#', '###', '..#', '###'], ':': ['.', '#', '.', '#', '.'],
};

export class Extras {
  contest = false;
  helper = true;
  /** Best first. */
  board: Result[] = [];
  open = false;
  running = false;

  private readonly players: Players;
  private readonly o: ExtrasOptions;
  private readonly storage: ExtrasOptions['storage'];
  private readonly switches: Switch[];
  private cursor = 0;
  private idle = 0;
  private settling = false;
  private device = '';
  private wasX = 0;
  private wasUp = true;
  private hint = false;
  private value = 0;
  private place = -1;
  private showing: '' | 'hud' | 'board' = '';
  private canvas: HTMLCanvasElement | null = null;

  constructor(players: Players, options: ExtrasOptions) {
    this.players = players;
    this.o = options;
    this.switches = [...(options.kind ? ['contest' as const] : []), ...(options.helper ? ['helper' as const] : [])];
    const url = new URLSearchParams(options.search ?? globalThis.location?.search ?? '');
    this.storage = url.has('demo') ? null : options.storage === undefined ? globalThis.localStorage : options.storage;
    this.load();
    if (url.has('contest')) this.contest = true;
    if (url.get('helper') === '0') this.helper = false;
    if (globalThis.document) {
      this.canvas = document.createElement('canvas');
      this.canvas.style.cssText = 'position:fixed;inset:0;width:100%;height:100%;pointer-events:none';
      document.body.append(this.canvas);
      addEventListener('resize', () => this.paint());
    }
  }

  // --------------------------------------------------------------- the panel

  /** One frame of the join screen. True = the panel has the grown-up's input (or the push that closed
   *  it is still held): skip lobby.update. */
  join(dt: number): boolean {
    const { players } = this, device = players.seats[0];
    if (device !== this.device) {
      this.device = device;
      this.wasUp = true; // a push that sat somebody down, or swapped them in, opens nothing
      this.settling = this.open = false;
      this.paint();
    }
    this.setHint(!!device && this.switches.length > 0);
    if (!this.hint) return false;
    const { x, y } = players.move(0);
    if (this.settling) {
      this.settling = x !== 0 || y !== 0 || players.pressed(0, 'a') || players.pressed(0, 'b') || players.pressed(0, 'start');
      this.wasUp = true;
      return this.settling;
    }
    if (!this.open) {
      const up = y < -0.6 && Math.abs(y) > Math.abs(x);
      if (up && !this.wasUp) { this.open = true; this.cursor = this.idle = this.wasX = 0; this.paint(); }
      this.wasUp = up;
      return this.open;
    }
    this.idle += dt;
    const dir = Math.abs(x) > 0.6 && Math.abs(x) >= Math.abs(y) ? Math.sign(x) : 0, n = this.switches.length;
    if (dir && dir !== this.wasX) { this.cursor = (this.cursor + dir + n) % n; this.idle = 0; }
    this.wasX = dir;
    if (players.justPressed(0, 'a')) {
      const which = this.switches[this.cursor];
      this[which] = !this[which];
      this.idle = 0;
      this.save();
    }
    const down = y > 0.6 && Math.abs(y) > Math.abs(x);
    if (down || players.justPressed(0, 'b') || players.justPressed(0, 'start') || this.idle > IDLE_CLOSE) {
      this.open = false;
      this.settling = true;
    }
    this.paint();
    return true;
  }

  private setHint(on: boolean): void { if (on !== this.hint) { this.hint = on; this.paint(); } }

  // ------------------------------------------------------------------- a run

  begin(): void {
    this.open = this.settling = this.hint = false;
    this.device = '';
    this.running = this.contest && this.o.kind !== null;
    this.value = 0;
    this.place = -1;
    this.showing = this.running ? 'hud' : '';
    this.paint();
  }

  show(value: number): void {
    if (!this.running || Math.floor(value) === Math.floor(this.value)) return;
    this.value = value;
    this.paint();
  }

  /** Remembers the result and shows the top five. Returns its place (0 = best), -1 = not in it. */
  end(value: number, crew: readonly boolean[] = this.players.seats.map((d) => d !== '')): number {
    if (!this.running) return -1;
    this.running = false;
    this.value = value;
    const better = (b: number) => (this.o.kind === 'time' ? value < b : value > b);
    const at = this.board.findIndex((r) => better(r.value));
    this.place = at < 0 ? this.board.length : at;
    if (this.o.kind === 'points' && value < 1) this.place = TOP; // nothing done: shown, but not among the best
    else this.board.splice(this.place, 0, { value, crew: [...crew] });
    this.board.length = Math.min(this.board.length, TOP);
    if (this.place >= TOP) this.place = -1;
    this.save();
    this.showing = 'board';
    this.paint();
    return this.place;
  }

  hide(): void {
    this.running = this.hint = false;
    this.showing = '';
    this.paint();
  }

  // ----------------------------------------------------------------- storage

  private get key(): string { return `${this.o.slug}.extras`; }

  private load(): void {
    try {
      const d = JSON.parse(this.storage?.getItem(this.key) ?? 'null');
      if (d?.version !== VERSION) return;
      this.contest = d.contest === true;
      this.helper = d.helper !== false;
      if (Array.isArray(d.board)) {
        this.board = d.board.filter((r: Result) => Number.isFinite(r?.value) && Array.isArray(r.crew)).slice(0, TOP);
      }
    } catch { /* unreadable: start afresh */ }
  }

  private save(): void {
    const { contest, helper, board } = this;
    try { this.storage?.setItem(this.key, JSON.stringify({ version: VERSION, contest, helper, board })); } catch { /* full or blocked: only this session */ }
  }

  // ---------------------------------------------------------------- pictures

  textOf(value: number): string {
    const n = Math.max(0, Math.floor(value));
    return this.o.kind === 'time' ? `${Math.floor(n / 60)}:${String(n % 60).padStart(2, '0')}` : String(n);
  }

  private paint(): void {
    const g = this.canvas?.getContext('2d');
    if (!g) return;
    const ratio = Math.min(devicePixelRatio || 1, 2), { canvas } = g;
    canvas.width = innerWidth * ratio;
    canvas.height = innerHeight * ratio;
    const u = canvas.height / 180;
    g.setTransform(u, 0, 0, u, (canvas.width - 320 * u) / 2, 0);
    if (this.open) this.paintPanel(g);
    else if (this.hint) this.paintHint(g);
    else if (this.showing === 'hud') this.paintHud(g);
    else if (this.showing === 'board') this.paintBoard(g);
  }

  private iconOf(which: Switch): readonly string[] {
    return which === 'helper' ? this.o.helper! : this.o.kind === 'time' ? CLOCK : TROPHY;
  }

  /** The corner of the join screen: an up arrow over the switches as they are now. */
  private paintHint(g: CanvasRenderingContext2D): void {
    const [cx, cy] = this.o.hintAt ?? [308, 9], w = this.switches.length * 11 + 1, x = cx - w + 8, y = cy - 5;
    box(g, x, y, w, 16, '#1a1c2cbf');
    picture(g, UP, x + w / 2, y + 3, 1);
    this.switches.forEach((s, i) => picture(g, this.iconOf(s), x + 6 + i * 11, y + 11, 1, this[s]));
  }

  private paintPanel(g: CanvasRenderingContext2D): void {
    box(g, -400, 0, 1120, 180, '#1a1c2c99');
    const w = this.switches.length * 56 + 8, left = 160 - w / 2;
    plate(g, left, 52, w, 76);
    this.switches.forEach((s, i) => {
      const x = left + 8 + i * 56, on = this[s];
      if (i === this.cursor) box(g, x - 2, 58, 52, 44, INK.y);
      box(g, x, 60, 48, 40, '#3a4466');
      picture(g, this.iconOf(s), x + 24, 80, 3, on);
      // the switch under it: a knob that is right and green, or left and grey
      box(g, x + 12, 108, 24, 12, on ? INK.g : '#535d6c');
      box(g, x + (on ? 25 : 13), 109, 10, 10, INK.w);
    });
  }

  private paintHud(g: CanvasRenderingContext2D): void {
    const [cx, cy] = this.o.hudAt ?? [160, 10], s = this.textOf(this.value), w = width(s) * 2 + 18, x = Math.round(cx - w / 2);
    box(g, x, cy - 7, w, 14, '#1a1c2cbf');
    picture(g, this.iconOf('contest'), x + 7, cy, 1);
    text(g, s, x + 15, cy - 5, 2, INK.w);
  }

  private paintBoard(g: CanvasRenderingContext2D): void {
    const [cx, cy] = this.o.boardAt ?? [160, 90], { board, place } = this;
    const h = board.length * 14 + 26 + (place < 0 ? 16 : 0), x = cx - 52, y = cy - h / 2;
    plate(g, x, y, 104, h);
    picture(g, this.iconOf('contest'), cx, y + 11, 2);
    board.forEach((r, i) => this.paintRow(g, x, y + 22 + i * 14, r, i, i === place));
    // not in the top five: shown below it all the same
    if (place < 0) this.paintRow(g, x, y + 24 + board.length * 14, { value: this.value, crew: [] }, -1, true);
  }

  private paintRow(g: CanvasRenderingContext2D, x: number, y: number, r: Result, place: number, now: boolean): void {
    if (now) box(g, x + 2, y - 1, 100, 13, '#5a6988');
    if (place >= 0) {
      g.fillStyle = [INK.y, '#c0cbdc', '#c28569'][place] ?? '#616d7e';
      g.beginPath(); g.arc(x + 10, y + 5.5, 5, 0, Math.PI * 2); g.fill();
      text(g, String(place + 1), x + 8.5, y + 3, 1, INK.k);
    }
    text(g, this.textOf(r.value), x + 22, y + 1, 2, INK.w);
    r.crew.forEach((here, seat) => { if (here) box(g, x + 80 + seat * 7, y + 3, 5, 5, SEATS[seat]); });
  }
}

function box(g: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, color: string): void {
  g.fillStyle = color;
  g.fillRect(x, y, w, h);
}
function plate(g: CanvasRenderingContext2D, x: number, y: number, w: number, h: number): void {
  box(g, x - 1, y - 1, w + 2, h + 2, INK.w);
  box(g, x, y, w, h, '#262b44');
}
/** A picture around a point; off = grey and dark. */
function picture(g: CanvasRenderingContext2D, rows: readonly string[], cx: number, cy: number, cell: number, on = true): void {
  const w = Math.max(...rows.map((r) => r.length)), x = Math.round(cx - (w * cell) / 2), y = Math.round(cy - (rows.length * cell) / 2);
  g.filter = on ? 'none' : 'grayscale(1) brightness(0.5)';
  rows.forEach((row, j) => [...row].forEach((ch, i) => { if (INK[ch]) box(g, x + i * cell, y + j * cell, cell, cell, INK[ch]); }));
  g.filter = 'none';
}
const width = (s: string): number => [...s].reduce((n, ch) => n + GLYPHS[ch][0].length + 1, -1);
function text(g: CanvasRenderingContext2D, s: string, x: number, y: number, cell: number, color: string): void {
  for (const ch of s) {
    GLYPHS[ch].forEach((row, j) => [...row].forEach((c, i) => { if (c === '#') box(g, x + i * cell, y + j * cell, cell, cell, color); }));
    x += (GLYPHS[ch][0].length + 1) * cell;
  }
}
