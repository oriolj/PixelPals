/**
 * What the flow looks like over any game: the gestures that do something now (small, up the left edge, each with a ring that fills), what
 * each player is asked for above their avatar, and the menu with everybody's hands. No words. Plain elements over the canvas, touched
 * only when something changes: the GPU is the trackers'.
 */
import type { Flow } from './flow.ts';
import type { Gesture } from './gestures.ts';
import { icon } from './icons.ts';

const CSS = `
.hud{position:fixed;inset:0;pointer-events:none;overflow:hidden}.hud svg{display:block;width:100%;height:100%}
.hud .ring{position:absolute;border-radius:50%;padding:.55vh;background:conic-gradient(var(--c,#fff) var(--p,0turn),#ffffff38 0)}
.hud .ring>div{width:100%;height:100%;box-sizing:border-box;padding:12%;border-radius:50%;background:#1d2440}
.hud .strip{position:absolute;left:1.5vh;bottom:1.5vh;display:flex;flex-direction:column-reverse;gap:1vh}.hud .strip .ring{position:static;width:8vh;height:8vh}
.hud .ask{width:15vh;height:15vh;top:3vh;margin-left:-7.5vh}.hud .ask.yes{--c:#63c74d;--p:1turn}
.hud .shade{position:absolute;inset:0;background:#0b1530a0}
.hud .card{position:absolute;border-radius:3vh;background:linear-gradient(0deg,var(--c,#ffd84a) var(--p,0%),#2a3563 0);border:.8vh solid #fff;box-sizing:border-box;display:grid;place-items:center;box-shadow:0 1.2vh 0 #0b153080}
.hud .card svg{width:min(78%,26vh);height:auto;filter:drop-shadow(0 .4vh 0 #0b1530a0)}.hud .card.on{transform:scale(1.07);border-color:var(--c,#ffd84a)}
.hud .hand{position:absolute;width:12vh;height:12vh;left:0;top:0;border-radius:50%;background:var(--c);border:.7vh solid #fff;box-sizing:border-box;padding:1.4vh;will-change:transform}
.hud .from{animation:hud-from 1.6s steps(1) infinite}.hud .to{animation:hud-to 1.6s steps(1) infinite}
@keyframes hud-from{0%{opacity:1}35%,100%{opacity:0}}@keyframes hud-to{0%{opacity:0}35%,100%{opacity:1}}`;

/** Which picture a gesture has now: crossed arms go back in a menu. */
const pictureOf = (g: Gesture, menu: boolean) => (g === 'pause' && menu ? 'back' : g);

export class Hud {
  private readonly root = document.createElement('div');
  private readonly strip = this.add(this.root, 'strip');
  private readonly asks = this.add(this.root, 'asks');
  private readonly page = this.add(this.root, 'page');
  private readonly hands = this.add(this.root, 'hands');
  private readonly shown = new WeakMap<Element, Record<string, string>>();
  private menu: Flow['menu'] = null;

  /** `colors`: each lane's. */
  constructor(private readonly colors: readonly string[], parent: HTMLElement = document.body) {
    const style = document.createElement('style');
    style.textContent = CSS;
    this.root.className = 'hud';
    this.root.append(style);
    parent.append(this.root);
  }
  private add(to: Element, name: string): HTMLElement { const e = document.createElement('div'); e.className = name; to.append(e); return e; }
  private set(e: HTMLElement, key: string, value: string): void {
    let was = this.shown.get(e);
    if (!was) this.shown.set(e, was = {});
    if (was[key] === value) return;
    was[key] = value;
    if (key === 'html') e.innerHTML = value; else if (key === 'class') e.className = value; else e.style.setProperty(key, value);
  }
  /** As many children as asked for. */
  private many(parent: HTMLElement, count: number, make: () => HTMLElement): HTMLElement[] {
    while (parent.children.length > count) parent.lastElementChild!.remove();
    while (parent.children.length < count) make();
    return [...parent.children] as HTMLElement[];
  }
  private ring(e: HTMLElement, name: string, amount: number, color: string): void {
    if (!e.firstElementChild) this.add(e, '');
    this.set(e.firstElementChild as HTMLElement, 'html', icon(name));
    this.set(e, '--p', `${Math.ceil(amount * 48) / 48}turn`);
    this.set(e, '--c', color);
  }

  /** `here`: who is in the picture. `dressed`: whose avatar can be accepted. `screenX`: the middle of a lane, 0..1. `own`: hide the game's own gestures it does not use. */
  show(flow: Flow, here: (lane: number) => boolean, dressed: (lane: number) => boolean, screenX: (lane: number) => number, own: readonly Gesture[] = flow.allowed): void {
    const menu = flow.phase === 'menu', gestures = flow.allowed.filter((g) => own.includes(g));
    this.many(this.strip, gestures.length, () => this.add(this.strip, 'ring')).forEach((e, i) => {
      const g = gestures[i], amounts = flow.held.map((h) => h.amount[g]), most = Math.max(0, ...amounts);
      this.ring(e, pictureOf(g, menu), most, most > 0 ? this.colors[amounts.indexOf(most)] : '#fff');
    });

    this.many(this.asks, flow.held.length, () => this.add(this.asks, 'ring ask')).forEach((e, lane) => {
      const { amount } = flow.held[lane], on = here(lane), joining = flow.phase === 'join' && (on ? dressed(lane) : !flow.held.some((_, i) => here(i))), crossing = amount.pause > 0.12 && !menu;
      const visible = joining || crossing || flow.phase === 'away', ready = flow.ready[lane] && flow.phase === 'join';
      this.set(e, 'display', visible ? 'block' : 'none');
      if (!visible) return;
      this.set(e, 'left', `${(screenX(lane) * 100).toFixed(1)}vw`);
      this.set(e, 'class', ready && !crossing ? 'ring ask yes' : 'ring ask');
      this.ring(e, crossing ? 'pause' : on ? 'ready' : 'come', crossing ? amount.pause : ready ? 1 : amount.ready, ready && !crossing ? '#63c74d' : this.colors[lane]);
    });

    if (flow.menu !== this.menu) {
      this.menu = flow.menu;
      this.page.replaceChildren();
      if (flow.menu) this.add(this.page, 'shade');
      flow.menu?.cards.forEach((card, k) => {
        const e = this.add(this.page, 'card'), b = flow.menu!.boxes[k];
        e.innerHTML = icon(card.icon);
        for (const [key, v] of [['left', b.x], ['top', b.y], ['width', b.w], ['height', b.h]] as const) e.style.setProperty(key, `${v * 100}%`);
      });
    }
    flow.menu?.cards.forEach((_, k) => {
      const e = this.page.children[k + 1] as HTMLElement, by = flow.cursors.find((c) => c && inside(c, flow.menu!.boxes[k])), on = by || flow.menu!.focus === k;
      this.set(e, 'class', on ? 'card on' : 'card');
      if (by) this.set(e, '--c', this.colors[by.lane]);
      this.set(e, '--p', `${Math.round(flow.menu!.amount[k] * 50) * 2}%`);
    });
    this.many(this.hands, flow.held.length, () => this.add(this.hands, 'hand')).forEach((e, lane) => {
      const c = menu ? flow.cursors[lane] : null;
      this.set(e, 'display', c ? 'block' : 'none');
      if (!c) return;
      this.set(e, '--c', this.colors[lane]);
      this.set(e, 'html', icon(c.fist ? 'fist' : 'open'));
      this.set(e, 'transform', `translate(${(c.x * 100).toFixed(2)}vw,${(c.y * 100).toFixed(2)}vh) translate(-50%,-50%)`);
    });
  }
}
const inside = (c: { x: number; y: number }, b: { x: number; y: number; w: number; h: number }) => c.x > b.x && c.x < b.x + b.w && c.y > b.y && c.y < b.y + b.h;
