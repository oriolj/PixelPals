import { expect, it } from 'vitest';
import { Puppet, type Pose } from '../../puppet.ts';
import { scriptedBody, type Puppeteer } from '../../scripted.ts';
import { Flow, type FlowEvent, type Pages } from '../flow.ts';
import { HEADLESS, headSize, IDLE, REGROWN } from '../gestures.ts';
import { icon, ICONS } from '../icons.ts';
import { layout, Menu, pointer } from '../menu.ts';

const DT = 1 / 60;
const UP: Puppeteer = { left: { x: -0.1, y: 1 }, right: { x: 0.1, y: 1 } }, NOSE: Puppeteer = { left: { x: 0.33, y: 0.45 }, right: { x: 0.25, y: 1.1 } };
const CROSS: Puppeteer = { left: { x: 0.65, y: -0.05 }, right: { x: -0.65, y: -0.05 } }, FOLDED: Puppeteer = { left: { x: 0.65, y: -0.5 }, right: { x: -0.65, y: -0.5 } };
const PAGES: Pages = { pause: [{ id: 'resume', icon: 'play' }, { id: 'players', icon: 'people', page: 'players' }, { id: 'leave', icon: 'door', slow: true }], players: [{ id: 'one', icon: 'one' }, { id: 'two', icon: 'two' }] };

function stage(lanes = 1) {
  const flow = new Flow(lanes, PAGES), puppets = Array.from({ length: lanes }, (_, i) => new Puppet(i, lanes));
  let now = 0;
  const poses = (moves: (Puppeteer | null)[]): (Pose | null)[] => puppets.map((p, i) => p.update(moves[i] && scriptedBody(moves[i], i, lanes), now));
  const run = (seconds: number, ...moves: (Puppeteer | null)[]): FlowEvent[] => {
    const events: FlowEvent[] = [];
    for (let t = 0; t < seconds; t += DT) { now += DT; events.push(...flow.update(DT, poses(moves))); }
    return events;
  };
  return { flow, run };
}
const names = (events: FlowEvent[]) => events.map((e) => (e.type === 'choose' ? e.id : e.type));

it('both hands up accepts the avatar, and the game starts when everybody who is there has', () => {
  const { flow, run } = stage(3);
  expect(names(run(2, UP, {}, null))).toEqual(['ready']);
  expect(flow.phase).toBe('join');
  expect(names(run(2, {}, UP, null))).toEqual(['ready', 'start']);
  expect(flow.phase).toBe('play');
});

it('nobody can accept an avatar that is not there yet', () => {
  const flow = new Flow(1, PAGES), puppet = new Puppet(0, 1);
  for (let i = 0; i < 200; i++) expect(flow.update(DT, [puppet.update(scriptedBody(UP, 0, 1), i * DT)], () => true)).toEqual([]);
});

it('a hand on the nose and the other up: once a new head, also when it is held on', () => {
  const { flow, run } = stage();
  expect(names(run(9, NOSE))).toEqual(['again']);
  expect(names(run(1, {}))).toEqual([]);
  expect(names(run(1.5, NOSE))).toEqual([]); // let go in time
  expect(headSize(flow.held[0])).toBeGreaterThan(1.3);
  run(2, {});
  expect(headSize(flow.held[0])).toBe(1);
  expect(names(run(4, { left: NOSE.left! }))).toEqual([]); // a chin in a hand is only that
  expect([headSize({ ...IDLE, burst: HEADLESS }), headSize({ ...IDLE, burst: REGROWN })].map((v) => Math.abs(Math.round(v * 100)))).toEqual([0, 100]);
});

it('crossed arms open the menu and go back, folded arms and hands that hang do nothing', () => {
  const { flow, run } = stage();
  run(2, UP);
  expect(names(run(4, FOLDED))).toEqual([]);
  expect(names(run(4, {}))).toEqual([]);
  expect(names(run(5, CROSS))).toEqual(['open']);
  expect(flow.phase).toBe('menu');
  run(0.5, {});
  expect(names(run(2, CROSS))).toEqual(['back']);
  expect(flow.phase).toBe('play');
});

it('arms bent like a strongman or a scarecrow are their own gestures, not both hands up', () => {
  const { flow, run } = stage();
  expect(names(run(3, { bent: 1 }))).toEqual([]);
  expect(flow.phase).toBe('join');
  run(2, UP); run(0.5, {});
  expect(names(run(2, { bent: 1 }))).toEqual(['strong']);
  expect(names(run(2, { bent: -1 }))).toEqual(['droop']);
  expect(names(run(2, { bent: 1 }))).toEqual(['strong']);
});

it('a hand that rests on a card takes it, and pages open from pages', () => {
  const { flow, run } = stage();
  run(2, UP); run(1.5, CROSS); run(1, {});
  expect(names(run(2, { right: { x: -0.35, y: 0.05 } }))).toEqual(['open']); // the middle card
  run(1, {});
  expect(names(run(2.5, { right: { x: 0, y: 0.05 } }))).toEqual(['two']);
  expect(flow.phase).toBe('play');
});

it('a fist takes a card at once, but not one that was a fist already, and never a slow one', () => {
  const at = (fist: boolean | null, k: number) => { const b = layout(3)[k]; return [{ lane: 0, x: b.x + b.w / 2, y: 0.5, fist }]; };
  const run = (k: number, ...steps: [number, boolean | null][]) => { const menu = new Menu(PAGES.pause); let time = 0; for (const [s, fist] of steps) for (let t = 0; t < s; t += DT) { time += DT; const card = menu.update(at(fist, k), DT); if (card) return [card.id, Math.round(time * 10) / 10]; } return null; };
  expect(run(0, [0.8, false], [0.5, true])).toEqual(['resume', 0.8]);
  expect(run(0, [1.5, true])).toBeNull();
  expect(run(2, [0.8, false], [1.5, true])).toBeNull();
  expect(run(2, [4, null])).toEqual(['leave', 3]);
});

it('every card can be reached with one hand or the other', () => {
  const puppet = new Puppet(0, 1), seen = new Set<number>(), boxes = layout(4);
  let now = 0;
  for (const side of ['left', 'right'] as const) for (let x = -1; x <= 1; x += 0.1) {
    let pose: Pose | null = null;
    for (let i = 0; i < 30; i++) pose = puppet.update(scriptedBody({ [side]: { x, y: 0.1 } }, 0, 1), now += DT);
    const c = pointer(pose, 0, null)?.cursor;
    boxes.forEach((b, k) => { if (c && c.x > b.x && c.x < b.x + b.w && c.y > b.y && c.y < b.y + b.h) seen.add(k); });
  }
  expect([...seen].sort()).toEqual([0, 1, 2, 3]);
});

it('the game waits while nobody is there', () => {
  const { flow, run } = stage();
  run(2, UP); run(3, null);
  expect(flow.phase).toBe('play');
  run(3, null);
  expect(flow.phase).toBe('away');
  run(0.2, {});
  expect(flow.phase).toBe('play');
});

it('there is a picture for every gesture and every card, all of them whole', () => {
  for (const name of ['ready', 'again', 'pause', 'back', 'strong', 'droop', 'come', ...Object.values(PAGES).flat().map((c) => c.icon)]) expect(ICONS).toContain(name);
  for (const name of ICONS) expect(icon(name)).not.toMatch(/NaN|undefined/);
});
