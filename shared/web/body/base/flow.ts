/**
 * What every body game goes through, worked with the body alone. Pure.
 *   join   everybody sees their avatar being made; `again` makes a new one, `ready` accepts it. All who are there are ready: play
 *   play   the game
 *   menu   crossed arms; the game stands still. Pages of cards, 'pause' is the first; crossed arms go back
 *   away   nobody is there: the game waits, and goes on by itself when somebody is back
 */
import type { Pose } from '../puppet.ts';
import { Gestures, type Gesture, type Held } from './gestures.ts';
import { Menu, pointer, type Card, type Cursor } from './menu.ts';

export type Phase = 'join' | 'play' | 'menu' | 'away';
/** `resume` as a card's id closes the menu; every other id is told to the game, after the menu has closed. */
export type Pages = { pause: readonly Card[] } & Record<string, readonly Card[]>;
export type FlowEvent = { type: 'ready' | 'again' | 'strong' | 'droop'; lane: number } | { type: 'start' | 'open' | 'back' } | { type: 'choose'; id: string };

const AWAY = 4; // seconds with nobody
const ALLOWED: Record<Phase, readonly Gesture[]> = { join: ['ready', 'again', 'pause'], play: ['again', 'pause', 'strong', 'droop'], menu: ['pause'], away: [] };

export class Flow {
  phase: Phase = 'join';
  menu: Menu | null = null;
  held: Held[] = [];
  ready: boolean[] = [];
  cursors: (Cursor | null)[] = [];
  private pages: string[] = [];
  private before: Phase = 'join';
  private alone = 0;
  private gestures: Gestures[] = [];
  private sides: ('left' | 'right' | null)[] = [];

  constructor(lanes: number, private readonly all: Pages) { this.setLanes(lanes); }

  /** Other players: everybody joins again. */
  setLanes(lanes: number): void {
    this.gestures = Array.from({ length: lanes }, () => new Gestures());
    this.held = this.gestures.map((g) => g.update(null, 0, []));
    this.ready = this.gestures.map(() => false);
    this.sides = this.gestures.map(() => null);
    this.cursors = this.gestures.map(() => null);
    this.pages = [];
    this.menu = null;
    this.phase = 'join';
    this.alone = 0;
  }

  /** The gestures that do something now, for the indicators. */
  get allowed(): readonly Gesture[] { return ALLOWED[this.phase]; }

  /** For Start on a pad too. */
  pause(): void {
    if (this.phase === 'menu') return this.back();
    this.before = this.phase === 'away' ? this.before : this.phase;
    this.phase = 'menu';
    this.show('pause');
  }
  back(): void {
    this.pages.pop();
    const page = this.pages.pop();
    if (page) this.show(page); else this.close();
  }
  choose(card: Card): FlowEvent[] {
    if (card.page) { this.show(card.page); return [{ type: 'open' }]; }
    this.close();
    return card.id === 'resume' ? [{ type: 'back' }] : [{ type: 'choose', id: card.id }];
  }
  private show(page: string): void { this.pages.push(page); this.menu = new Menu(this.all[page]); }
  private close(): void { this.pages = []; this.menu = null; this.phase = this.before; this.cursors = this.cursors.map(() => null); }

  /** `dressing`: this lane's avatar is not there yet, so nobody can accept it. */
  update(dt: number, poses: readonly (Pose | null)[], dressing: (lane: number) => boolean = () => false): FlowEvent[] {
    const events: FlowEvent[] = [], here = poses.some((p) => p);
    this.alone = here ? 0 : this.alone + dt;
    if (this.phase === 'away' && here) this.phase = this.before;
    else if (this.phase === 'play' && this.alone > AWAY) { this.before = 'play'; this.phase = 'away'; }

    let crossed = false;
    this.gestures.forEach((g, lane) => {
      const allowed = this.allowed.filter((a) => a !== 'ready' || (!this.ready[lane] && !dressing(lane))), { done } = this.held[lane] = g.update(poses[lane], dt, allowed);
      if (!poses[lane]) this.ready[lane] = false;
      if (done === 'pause') crossed = true;
      else if (done === 'again') { this.ready[lane] = false; events.push({ type: 'again', lane }); }
      else if (done) { if (done === 'ready') this.ready[lane] = true; events.push({ type: done, lane }); }
    });
    if (crossed) { const inside = this.phase === 'menu'; this.pause(); events.push({ type: inside ? 'back' : 'open' }); return events; }

    if (this.menu) {
      this.cursors = poses.map((pose, lane) => { const p = this.held[lane].on ? null : pointer(pose, lane, this.sides[lane]); // crossed arms point at nothing
        this.sides[lane] = p?.side ?? null; return p?.cursor ?? null; });
      const card = this.menu.update(this.cursors, dt);
      if (card) events.push(...this.choose(card));
    } else if (this.phase === 'join' && here && poses.every((p, lane) => !p || this.ready[lane])) {
      this.phase = 'play';
      events.push({ type: 'start' });
    }
    return events;
  }
}
