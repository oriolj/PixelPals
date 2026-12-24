/** The grown-up's cog cart: momentum, junctions, and rails laid on the beat. */
import { BEDROCK, TICK, type Cell, type GameState, type SeatInput } from '../contract.ts';
import { strike, type DigMemory } from './dig.ts';
import { T } from './tuning.ts';
import { at, cellAt, free, sign, toward, type Dir, type Emit } from './util.ts';

export interface CartMemory { c: number; r: number; p: number; lay: number; drill: number; laid: boolean }
export const createCartMemory = (c: number, r: number): CartMemory => ({ c, r, p: 0, lay: 0, drill: 0, laid: false });

const bit = (d: Dir): number => (d.x < 0 ? 1 : d.x > 0 ? 2 : d.y < 0 ? 4 : 8);
const STOP: Dir = { x: 0, y: 0 };
const same = (a: Dir, b: Dir): boolean => a.x === b.x && a.y === b.y;
const back = (d: Dir): Dir => ({ x: (-d.x || 0) as Dir['x'], y: (-d.y || 0) as Dir['y'] });
const moving = (d: Dir): boolean => d.x !== 0 || d.y !== 0;

export const hasRail = (s: GameState, c: number, r: number, d: Dir): boolean => (s.rails[at(c, r)] & bit(d)) !== 0;
export function layRail(s: GameState, c: number, r: number, d: Dir): void {
  s.rails[at(c, r)] |= bit(d);
  s.rails[at(c + d.x, r + d.y)] |= bit(back(d));
}

export function stepCart(s: GameState, m: CartMemory, dig: DigMemory, input: SeatInput, emit: Emit): void {
  const cart = s.cart, C = T.cart;
  cart.work = toward(cart.work, 0, TICK / 0.3);
  m.drill -= TICK;
  const ax = Math.abs(input.x), ay = Math.abs(input.y);
  const main: Dir = Math.max(ax, ay) < 0.35 ? STOP : ax >= ay ? { x: sign(input.x), y: 0 } : { x: 0, y: sign(input.y) };
  const side: Dir = Math.min(ax, ay) < 0.35 ? STOP : ax >= ay ? { x: 0, y: sign(input.y) } : { x: sign(input.x), y: 0 };
  let pressed = input.aPressed;
  const open = (c: number, r: number, d: Dir): boolean => moving(d) && free(cellAt(s, c + d.x, r + d.y));
  /** Where to go from a cell: where the stick points if there is a way, else straight on. */
  const next = (c: number, r: number): Dir => {
    if (open(c, r, main)) return main;
    // Without the mole nobody else may dig out a find beside the track: A held towards the rock stops the cart there to drill.
    if (!s.helper && input.a && moving(main) && cellAt(s, c + main.x, r + main.y) !== BEDROCK) return STOP;
    if (open(c, r, side)) return side;
    return !same(main, back(cart.dir)) && cart.speed > 0.4 && open(c, r, cart.dir) ? cart.dir : STOP;
  };

  if (m.p > 0) {
    if (moving(main) && same(main, back(cart.dir))) {
      cart.speed = toward(cart.speed, 0, C.brake * TICK);
      if (cart.speed === 0) { // turn round between two cells
        m.c += cart.dir.x; m.r += cart.dir.y; m.p = 1 - m.p;
        cart.dir = back(cart.dir);
      }
    } else cart.speed = toward(cart.speed, moving(main) ? C.max : 1.2, (moving(main) ? C.accel : C.coast) * TICK);
    if (cart.dir.x) cart.facing = cart.dir.x as 1 | -1;
    // On the beat: the next rail goes down just before the wheels get there.
    const c = m.c + cart.dir.x, r = m.r + cart.dir.y, n = next(c, r);
    if (pressed && m.p > 1 - C.beat - cart.speed * 0.05 && moving(n) && !hasRail(s, c, r, n)) {
      layRail(s, c, r, n);
      cart.combo++;
      cart.work = 1;
      if (cart.combo % 5 === 0) s.stars++;
      emit({ type: 'rail', c: c + n.x, r: r + n.y, perfect: true, combo: cart.combo });
      pressed = false;
    }
    const step = cart.speed * TICK;
    m.p += step;
    cart.wheel += step;
    if (m.p >= 1) { m.c = c; m.r = r; m.p -= 1; arrive(); }
  } else arrive();

  function arrive(): void {
    const n = next(m.c, m.r);
    if (!moving(n)) {
      m.p = 0;
      if (moving(main) && cart.speed > C.bumpAt) emit({ type: 'cartBump' });
      cart.speed = 0;
      cart.dir = STOP;
      cart.combo = 0;
      m.lay = 0;
      if (main.x) cart.facing = main.x;
      const c = m.c + main.x, r = m.r + main.y, cell = cellAt(s, c, r) as Cell;
      if (pressed && moving(main) && !free(cell) && cell !== BEDROCK) {
        pressed = false;
        if (m.drill <= 0) { m.drill = C.drill; cart.work = 1; strike(s, dig, c, r, 1, 0, emit); }
      }
      return;
    }
    if (!hasRail(s, m.c, m.r, n)) {
      m.p = 0;
      if (cart.speed > 0) { cart.combo = 0; cart.speed = 0; }
      cart.dir = STOP;
      m.lay += TICK;
      if (!pressed && m.lay < C.lay) return;
      layRail(s, m.c, m.r, n);
      cart.work = 1;
      emit({ type: 'rail', c: m.c + n.x, r: m.r + n.y, perfect: false, combo: 0 });
      pressed = false;
    }
    m.lay = 0;
    if (!same(n, cart.dir)) cart.speed = Math.max(cart.speed * 0.8, 1);
    cart.dir = n;
    m.p = Math.max(m.p, 0.001);
  }

  if (pressed) emit({ type: 'bell' });
  cart.x = m.c + 0.5 + cart.dir.x * m.p;
  cart.y = m.r + 1 + cart.dir.y * m.p;
}
