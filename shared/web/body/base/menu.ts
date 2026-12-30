/**
 * A menu worked with the hands. Pure: hands in, what was chosen out. Big cards; a hand that rests on one fills it, a fist takes it at once.
 * A pad or a keyboard moves from card to card instead (`nudge`, `press`).
 */
import type { Pose } from '../puppet.ts';

/** `icon`: a name in icons.ts. `slow`: takes longer and no fist, for what should not happen by accident. `page`: opens that page. */
export interface Card { id: string; icon: string; slow?: boolean; page?: string }
/** Where a hand is on the screen, 0..1 from the left and the top. `fist`: null: not known. */
export interface Cursor { lane: number; x: number; y: number; fist: boolean | null }
export interface Box { x: number; y: number; w: number; h: number }

const REST = 1.2, SLOW = 2.4;   // seconds on a card
const QUIET = 0.6;              // seconds after a menu opens: the hands are still where the last gesture left them
const STICK = 0.025;            // a hand must leave a card by this much
const REACH = { x: 1.1, up: 0.85, down: 0.5 }; // torsos from the chest to the edges of the screen: less than an arm
const HANGS = 0.6;              // below the shoulders by this much a hand points at nothing

/** The hand that points: the higher one, and the other only when it is clearly higher. null: both hang. */
export function pointer(pose: Pose | null, lane: number, last: 'left' | 'right' | null): { cursor: Cursor; side: 'left' | 'right' } | null {
  if (!pose?.seen) return null;
  const { leftShoulder: a, rightShoulder: b, leftHand, rightHand } = pose.joints, chest = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
  const lead = leftHand.y - rightHand.y + (last === 'left' ? 0.15 : last === 'right' ? -0.15 : 0), side = lead > 0 ? 'left' : 'right', hand = side === 'left' ? leftHand : rightHand;
  if (hand.y < chest.y - HANGS) return null;
  const up = hand.y - chest.y, fist = pose.fists[side];
  const at = (v: number) => Math.max(0.02, Math.min(0.98, v));
  return { side, cursor: { lane, x: at(0.5 + (hand.x - chest.x) / REACH.x / 2), y: at(0.5 - (up / (up > 0 ? REACH.up : REACH.down)) / 2), fist: fist === null ? null : fist > 0.5 } };
}

/** Cards in one row, in the middle of the screen. */
export function layout(count: number): Box[] {
  const w = Math.min(0.24, 0.88 / count), gap = 0.025;
  return Array.from({ length: count }, (_, i) => ({ x: 0.5 + (i - (count - 1) / 2) * w - (w - gap) / 2, y: 0.3, w: w - gap, h: 0.4 }));
}

export class Menu {
  readonly boxes: Box[];
  /** How full each card is, 0..1. */
  readonly amount: number[];
  /** The card a pad is on; -1: no pad has moved. */
  focus = -1;
  private open = 0;
  private readonly over: (number | null)[] = [];
  /** It was open on this card: only then a fist means something. */
  private readonly opened: boolean[] = [];

  constructor(readonly cards: readonly Card[]) {
    this.boxes = layout(cards.length);
    this.amount = cards.map(() => 0);
  }

  nudge(by: number): void { this.focus = this.focus < 0 ? 0 : (this.focus + by + this.cards.length) % this.cards.length; }
  press(): Card | null { return this.open > QUIET ? this.cards[this.focus] ?? null : null; }

  update(cursors: readonly (Cursor | null)[], dt: number): Card | null {
    this.open += dt;
    const covered = new Set<number>();
    let taken = null as Card | null;
    cursors.forEach((c, i) => {
      const was = this.over[i] ?? null, on = (k: number, more: number) => { const b = this.boxes[k]; return !!c && c.x > b.x - more && c.x < b.x + b.w + more && c.y > b.y - more && c.y < b.y + b.h + more; };
      const now = was !== null && on(was, STICK) ? was : this.boxes.findIndex((_, k) => on(k, 0));
      this.over[i] = now < 0 ? null : now;
      if (now !== was) this.opened[i] = false;
      if (now < 0 || this.open < QUIET) return;
      covered.add(now);
      if (c!.fist === false) this.opened[i] = true;
      if (c!.fist && this.opened[i] && !this.cards[now].slow) taken ??= this.cards[now];
    });
    this.cards.forEach((card, k) => {
      this.amount[k] = Math.max(0, Math.min(1, this.amount[k] + (dt / (card.slow ? SLOW : REST)) * (covered.has(k) ? 1 : -2)));
      if (this.amount[k] >= 1) taken ??= card;
    });
    return taken;
  }
}
