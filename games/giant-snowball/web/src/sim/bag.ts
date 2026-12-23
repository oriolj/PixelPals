import type { ItemKind, Thing } from '../contract.ts';
import { BAG, STARS } from './tuning.ts';
import { thingsBetween, type World } from './world.ts';

const TOP_UP: ItemKind[] = ['carrot', 'hat', 'button', 'scarf', 'glasses', 'flower'];

export function collect(w: World, item: Extract<Thing, { type: 'item' }>): void {
  item.taken = true;
  const { bag } = w.state.sleds[item.kid];
  bag.push(item.kind);
  // A full bag swaps out its oldest repeated thing, so it stays small and varied.
  if (bag.length > BAG.max) {
    const repeated = bag.findIndex((kind, i) => bag.indexOf(kind, i + 1) >= 0);
    bag.splice(Math.max(0, repeated), 1);
  }
  w.state.stars += item.kind === 'star' ? STARS.starItem : STARS.item;
  w.events.push({ type: 'item', kid: item.kid, kind: item.kind, s: item.s, x: item.x, h: item.h });
}

/** With no kids playing the ball picks things up, so the snowman still gets dressed. */
export function collectWithBall(w: World): void {
  const { ball, things } = w.state;
  for (const t of thingsBetween(things, ball.s - 4, ball.s + 4)) {
    if (t.type !== 'item' || t.taken || t.h > ball.r * 2) continue;
    if (Math.hypot(t.s - ball.s, t.x - ball.x) < ball.r + 0.6) collect(w, t);
  }
}

/** Nobody arrives at the snowman with an empty bag. */
export function topUp(bag: ItemKind[]): void {
  for (const kind of TOP_UP) if (bag.length < BAG.min && !bag.includes(kind)) bag.push(kind);
}
