/**
 * Seats and devices: who is playing, on what. The browser twin of
 * shared/godot/autoload/players.gd (same keyboard blocks, edges and quit combo).
 *
 * A device key names one physical input source:
 *   pad:<n>   a gamepad (its Gamepad API index)
 *   kb:0      WASD + Left Shift / Tab, Q back, Esc start
 *   kb:1      arrows + Enter / Right Ctrl / Right Shift, Backspace back, P start
 *   kb:2      Space and every key nobody else owns (the toddler block)
 *   wii:<n>   a Wii Remote (wiimotes.ts feeds it; Minus + Plus is its quit combo)
 *   demo:<n>  scripted input (demos, captures, tests)
 * Games ask per SEAT, never per device, so all of them share one code path.
 */
import { readPad, type PadMemory } from './pads.ts';

export type Button = 'a' | 'b' | 'start' | 'any';
export interface DeviceState {
  x: number; y: number;
  a: boolean; b: boolean; start: boolean; back: boolean; any: boolean;
}

export const DEADZONE = 0.3;
export const QUIT_HOLD_SECONDS = 1.5;
/** The most one poll adds to the quit hold, so a long stall cannot quit by itself. */
const MAX_HOLD_STEP = 0.25;

const KB_BLOCKS = [
  {
    up: ['KeyW'], down: ['KeyS'], left: ['KeyA'], right: ['KeyD'],
    a: ['ShiftLeft', 'Tab'], b: ['KeyQ'], start: ['Escape'],
  },
  {
    up: ['ArrowUp'], down: ['ArrowDown'], left: ['ArrowLeft'], right: ['ArrowRight'],
    a: ['Enter', 'NumpadEnter', 'ControlRight', 'ShiftRight'], b: ['Backspace'], start: ['KeyP'],
  },
] as const;
/** The third block has no buttons of its own (any other key is its A), but it can steer. */
const LOOSE = { up: ['KeyI'], down: ['KeyK'], left: ['KeyJ'], right: ['KeyL'] } as const;
const OWNED = new Set<string>([...KB_BLOCKS, LOOSE].flatMap((block) => Object.values(block).flat()));
/** Start waits this long for Back, so the quit combo never also pauses the game. */
const CHORD_SECONDS = 0.1;

const NOBODY: Readonly<DeviceState> = Object.freeze({
  x: 0, y: 0, a: false, b: false, start: false, back: false, any: false,
});

/** Keys that stay with the desktop or, while developing, with the browser: never a game input, never prevented. */
function isSystemKey(e: KeyboardEvent, rightCtrl: boolean, kiosk: boolean): boolean {
  if (/^(Meta.*|OS.*)$/.test(e.code) || e.metaKey) return true;
  if (e.altKey && e.code === 'F4') return true;
  // On the TV a masher's F5 must not reload the page and lose the run.
  if (kiosk) return false;
  if (/^(F5|F11|F12)$/.test(e.code)) return true;
  // Right Ctrl is a child's button: another child's R is not a reload.
  if (rightCtrl) return false;
  // Reload and the developer tools. Other Ctrl combos ARE prevented: with Right
  // Ctrl as a button, Ctrl+W (close the window) is one neighbour's key away.
  return e.ctrlKey && (e.code === 'KeyR' || (e.shiftKey && /^Key[IJC]$/.test(e.code)));
}

export class Players {
  /** Device key per seat, '' = empty. */
  seats: string[];
  /** 0..1 while Back+Start is held on a pad. Draw a ring with it. */
  quitProgress = 0;
  /** A seated pad was unplugged; its seat is already free. */
  onLeave?: (seat: number, device: string) => void;
  onQuit: () => void = () => {
    const close = () => globalThis.close?.();
    fetch('/__quit', { method: 'POST' }).then(close, close);
  };

  private now = new Map<string, DeviceState>();
  private prev = new Map<string, DeviceState>();
  private scripted = new Map<string, Partial<DeviceState>>();
  private padMemory = new Map<string, PadMemory>();
  private quitHold = new Map<string, { armed: boolean; held: number }>();
  /** Keys down now, and keys that went down since the last poll (a tap can be
   *  shorter than a slow frame and must still count). */
  private down = new Set<string>();
  private tapped = new Set<string>();
  /** Per pad: seconds Start has been down alone; -1 = it is part of a combo with Back. */
  private startHeld = new Map<string, number>();
  private combos = new Map<string, boolean>();
  /** Devices still holding the button they sat down with: that press only takes the seat. */
  private joining = new Set<string>();
  private listeners = new AbortController();
  private readonly kiosk: boolean;

  constructor(opts: { seatCount?: number; target?: Window; kiosk?: boolean } = {}) {
    this.kiosk = opts.kiosk ?? import.meta.env?.PROD ?? false;
    this.seats = Array(opts.seatCount ?? 3).fill('');
    const target = opts.target ?? (globalThis.window as Window | undefined);
    const { signal } = this.listeners;
    target?.addEventListener('keydown', (e) => this.keyDown(e), { signal });
    target?.addEventListener('keyup', (e) => { this.down.delete(e.code); }, { signal });
    target?.addEventListener('blur', () => { this.down.clear(); this.tapped.clear(); }, { signal });
  }

  /** Two seats trade devices (either may be empty). */
  swap(a: number, b: number): void { [this.seats[a], this.seats[b]] = [this.seats[b], this.seats[a]]; }

  /** Stop listening to the keyboard (hot reload, tests). */
  dispose(): void { this.listeners.abort(); }

  // ------------------------------------------------------------- polling

  /** Once per frame, before reading anything. */
  poll(dtSeconds: number): void {
    this.prev = this.now;
    this.now = new Map([['kb:0', this.readBlock(0)], ['kb:1', this.readBlock(1)], ['kb:2', this.readLoose()]]);
    this.tapped.clear();
    this.readPads(dtSeconds);
    for (const [device, s] of this.scripted) {
      const st = { ...NOBODY, ...s };
      Object.assign(st, circle(st.x, st.y));
      st.any = s.any ?? (st.a || st.b || st.start || st.back);
      if (device.startsWith('wii:')) { // a person's hands: the same care as a pad's
        this.combos.set(device, st.back && st.start);
        st.start = this.lateStart(device, st, dtSeconds);
      }
      this.now.set(device, st);
    }
    for (const device of this.joining) if (!this.holding(device)) this.joining.delete(device);
    this.tickQuit(dtSeconds);
  }

  private readPads(dt: number): void {
    const seen = new Set<string>();
    for (const pad of globalThis.navigator?.getGamepads?.() ?? []) {
      if (!pad?.connected) continue;
      const device = `pad:${pad.index}`;
      seen.add(device);
      let memory = this.padMemory.get(device);
      if (memory && memory.id !== pad.id) { // swapped between two polls
        this.unplugged(device);
        memory = undefined;
      }
      if (!memory) this.padMemory.set(device, memory = { id: pad.id, stuck: null, analog: new Set() });
      const raw = readPad(pad, memory);
      const stick = Math.hypot(raw.x, raw.y) < DEADZONE ? { x: 0, y: 0 } : circle(raw.x, raw.y);
      this.combos.set(device, raw.back && raw.start);
      this.now.set(device, { ...raw, ...stick, start: this.lateStart(device, raw, dt), any: raw.any || stick.x !== 0 || stick.y !== 0 });
    }
    for (const device of [...this.padMemory.keys()]) if (!seen.has(device)) this.unplugged(device);
  }

  /** Start, once it is sure not to be half of Back+Start: held a moment, or let go. */
  private lateStart(device: string, { start, back }: { start: boolean; back: boolean }, dt: number): boolean {
    const held = this.startHeld.get(device) ?? 0;
    if (!start && !back) {
      this.startHeld.set(device, 0);
      return held > 0 && held < CHORD_SECONDS;
    }
    const next = back || held < 0 ? -1 : held + Math.max(dt, 1e-3);
    this.startHeld.set(device, next);
    return next >= CHORD_SECONDS;
  }

  private unplugged(device: string): void {
    this.startHeld.delete(device);
    this.combos.delete(device);
    this.joining.delete(device);
    this.padMemory.delete(device);
    this.prev.delete(device);
    this.quitHold.delete(device);
    const seat = this.seatOf(device);
    if (seat === -1) return;
    this.leave(seat);
    this.onLeave?.(seat, device);
  }

  // ------------------------------------------------------------ keyboard

  private keyDown(e: KeyboardEvent): void {
    if (!e.code || isSystemKey(e, this.down.has('ControlRight'), this.kiosk)) return;
    e.preventDefault();
    if (e.repeat) return;
    // Right Ctrl is a player's button, so with that one the combo must be held (tickQuit).
    if (e.ctrlKey && e.code === 'KeyQ' && !this.down.has('ControlRight')) return this.onQuit();
    this.down.add(e.code);
    this.tapped.add(e.code);
  }

  private key(codes: readonly string[]): boolean {
    return codes.some((c) => this.down.has(c) || this.tapped.has(c));
  }

  private readBlock(n: 0 | 1): DeviceState {
    const k = KB_BLOCKS[n];
    const x = +this.key(k.right) - +this.key(k.left);
    const y = +this.key(k.down) - +this.key(k.up);
    const a = this.key(k.a), b = this.key(k.b), start = this.key(k.start);
    return { ...circle(x, y), a, b, start, back: false, any: a || b || start || x !== 0 || y !== 0 };
  }

  private readLoose(): DeviceState {
    const a = [...this.down, ...this.tapped].some((code) => !OWNED.has(code));
    const x = +this.key(LOOSE.right) - +this.key(LOOSE.left);
    const y = +this.key(LOOSE.down) - +this.key(LOOSE.up);
    return { ...NOBODY, ...circle(x, y), a, any: a || x !== 0 || y !== 0 };
  }

  // ------------------------------------------------------------- devices

  /** Free devices that pressed `b` this frame (the join screen). */
  unseatedJustPressed(b: Button = 'a'): string[] {
    return [...this.now.keys()].filter((d) => this.seatOf(d) === -1 && this.edge(d, b));
  }

  private edge(device: string, b: Button): boolean {
    return !!this.now.get(device)?.[b] && !this.prev.get(device)?.[b];
  }

  /** Drive a device from code. The state stays until changed or cleared. */
  setScripted(device: string, s: Partial<DeviceState>): void { this.scripted.set(device, s); }

  clearScripted(device?: string): void {
    if (device === undefined) this.scripted.clear();
    else this.scripted.delete(device);
  }

  /** A device driven by setScripted is gone for good: its seat is free again. */
  unplug(device: string): void {
    this.clearScripted(device);
    this.now.delete(device);
    this.unplugged(device);
  }

  // --------------------------------------------------------------- seats

  private seatOf(device: string): number { return this.seats.indexOf(device); }

  /** Seat a device in the first free seat. -1 if already seated or full. The loose keys, which any
   *  stray key press wakes and which have no Start, take the first seat (the grown-up's) last. */
  join(device: string): number {
    const free = this.seats.flatMap((d, s) => (d === '' ? [s] : []));
    const seat = (device === 'kb:2' ? free.find((s) => s > 0) : undefined) ?? free[0] ?? -1;
    return this.joinSeat(device, seat) ? seat : -1;
  }

  joinSeat(device: string, seat: number): boolean {
    if (!device || this.seatOf(device) !== -1 || this.seats[seat] !== '') return false;
    this.seats[seat] = device;
    if (this.holding(device)) this.joining.add(device);
    return true;
  }

  /** A button is down, counting a pad's Start that is still waiting for Back (lateStart). */
  private holding(device: string): boolean {
    const s = this.now.get(device);
    return !!s && (s.a || s.b || s.start || !!this.startHeld.get(device));
  }

  leave(seat: number): void { if (seat in this.seats) this.seats[seat] = ''; }
  reset(): void { this.seats.fill(''); }

  // ------------------------------------------------------------ per seat

  /** Length <= 1, dead zone applied, y grows downwards. */
  move(seat: number): { x: number; y: number } {
    const { x, y } = this.now.get(this.seats[seat]) ?? NOBODY;
    return { x, y };
  }

  /** The press a device sat down with counts only as 'any' until it is let go. */
  private ready(seat: number, b: Button): boolean { return b === 'any' || !this.joining.has(this.seats[seat]); }
  pressed(seat: number, b: Button): boolean { return this.ready(seat, b) && !!this.now.get(this.seats[seat])?.[b]; }
  justPressed(seat: number, b: Button): boolean { return this.ready(seat, b) && this.edge(this.seats[seat], b); }

  deviceKind(seat: number): 'pad' | 'keys' | 'demo' | null {
    const d = this.seats[seat];
    if (!d) return null;
    return d.startsWith('pad:') || d.startsWith('wii:') ? 'pad' : d.startsWith('kb:') ? 'keys' : 'demo';
  }

  rumble(seat: number, strong: number, weak: number, ms: number): void {
    const device = this.seats[seat];
    if (!device?.startsWith('pad:')) return;
    const pad = globalThis.navigator?.getGamepads?.()[Number(device.slice(4))];
    // Rejects when the pad is unplugged meanwhile or has no motors: nothing to do.
    pad?.vibrationActuator?.playEffect?.('dual-rumble', {
      duration: ms, strongMagnitude: strong, weakMagnitude: weak,
    })?.catch(() => {});
  }

  // ---------------------------------------------------------- quit combo

  /** Back+Start on any one pad, seated or not, or Right Ctrl+Q, for QUIT_HOLD_SECONDS. A device
   *  arms only once seen WITHOUT the combo, so one still held from the previous
   *  app (or right after quitting) does nothing until it is let go. */
  private tickQuit(dt: number): void {
    let longest = 0;
    const keys = this.down.has('ControlRight') && this.down.has('KeyQ');
    const combos = new Map([...this.now].map(([device, s]) => [device, this.combos.get(device) ?? (s.back && s.start)]));
    combos.set('keys', keys);
    for (const [device, combo] of combos) {
      let hold = this.quitHold.get(device);
      if (!hold) this.quitHold.set(device, hold = { armed: false, held: 0 });
      if (!combo) { hold.armed = true; hold.held = 0; }
      else if (hold.armed) hold.held += Math.min(Math.max(dt, 0), MAX_HOLD_STEP);
      longest = Math.max(longest, hold.held);
    }
    for (const device of this.quitHold.keys()) if (!combos.has(device)) this.quitHold.delete(device);
    this.quitProgress = Math.min(1, longest / QUIT_HOLD_SECONDS);
    if (longest < QUIT_HOLD_SECONDS - 1e-9) return;
    this.quitProgress = 0;
    for (const hold of this.quitHold.values()) { hold.armed = false; hold.held = 0; }
    this.onQuit();
  }
}

/** Limit a vector to length 1, so diagonals are not faster. */
function circle(x: number, y: number): { x: number; y: number } {
  const n = Math.max(1, Math.hypot(x, y));
  return { x: x / n, y: y / n };
}
