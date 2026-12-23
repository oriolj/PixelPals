/**
 * Three virtual gamepads play the real game through the real TV host (about 30 s):
 *   node games/block-house/web/tests/pads.game.mjs
 * Needs /dev/uinput and cc, see shared/web/tests/pads.e2e.mjs for the input layer's own test.
 */
import assert from 'node:assert/strict';
import { openRig, pass, settle, sleep, until } from '../../../../shared/web/tools/pad-rig.mjs';

const rig = await openRig({ slug: 'block-house', ready: () => window.__game?.ready });
const { pad } = rig;
try {
  await pad('create 3');
  const page = await rig.launch('--query', 'seed=1&mute');
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  const seats = () => page.evaluate(() => window.__game.players.seats);
  const state = () => page.evaluate(() => {
    const s = window.__game.state;
    const at = (p) => ({ x: p.x, z: p.z, y: p.y });
    return s && {
      phase: s.phase, time: s.time, paused: window.__game.paused, grownup: at(s.grownup), kids: s.kids.map((k) => ({ ...at(k), action: k.action, delivered: k.delivered })),
      hits: s.nodes.map((n) => n.hits), locked: s.creature.locked, front: s.creature.front, back: s.creature.back, cushions: s.cushions.length, creature: { x: s.creature.x, z: s.creature.z }, flown: s.smash.flown, left: s.smash.left, total: s.smash.total, flash: s.grownup.flash,
    };
  });

  for (const n of [0, 1, 2]) {
    await pad(`tap ${n} a`);
    await until(`pad ${n} joins`, async () => (await seats()).filter(Boolean).length === n + 1);
    await sleep(300);
  }
  pass('three pads join with one press each');

  const before = await seats();
  await pad('stick 1 0 -1');
  await until('places swap', async () => (await seats())[0] === before[1]);
  await pad('stick 1 0 0');
  await sleep(150);
  await pad('stick 1 0 1');
  await until('places swap back', async () => (await seats())[0] === before[0]);
  await pad('stick 1 0 0');
  await sleep(300);
  assert.deepEqual(await seats(), before);
  pass('a flick swaps places, once per flick');

  await pad('tap 1 start');
  await sleep(400);
  assert.equal(await state(), null);
  await pad('tap 0 start');
  await until('the run begins', async () => (await state())?.phase === 'day');
  pass('only the grown-up starts the run');

  const a = await state();
  await pad('stick 0 1 0');
  await pad('stick 1 -1 0');
  await pad('stick 2 0 -1');
  await sleep(500);
  const b = await state();
  assert.ok(b.grownup.x > a.grownup.x + 0.3, `cart ${a.grownup.x} -> ${b.grownup.x}`);
  assert.ok(b.kids[0].x < a.kids[0].x - 1, `blue ${a.kids[0].x} -> ${b.kids[0].x}`);
  assert.ok(b.kids[1].z < a.kids[1].z - 1, `orange ${a.kids[1].z} -> ${b.kids[1].z}`);
  for (const n of [0, 1, 2]) await pad(`release ${n}`);
  pass('each pad moves its own character');

  for (const kid of [0, 1]) {
    await page.evaluate((k) => { // next to their first tree
      const s = window.__game.state, n = s.nodes.find((m) => m.kid === k && !m.gone);
      Object.assign(s.kids[k], { x: n.x, z: Math.min(9, n.z + n.r + 0.8), y: 0 });
    }, kid);
    const hits = (await state()).hits.reduce((x, y) => x + y);
    await pad(`tap ${kid + 1} a`);
    await until(`kid ${kid} mines`, async () => (await state()).hits.reduce((x, y) => x + y) > hits, 1000);
  }
  pass('both children mine with A');

  await pad('tap 2 start');
  await sleep(400);
  assert.equal((await state()).paused, false);
  await pad('tap 0 start');
  await until('paused', async () => (await state()).paused);
  const frozenAt = (await state()).time;
  await sleep(300); // a person's gap: the browser must see the release between two presses
  assert.equal((await state()).time, frozenAt);
  await pad('tap 0 start');
  await until('running again', async () => !(await state()).paused);
  pass('only the grown-up pauses');

  await pad('destroy 1');
  await until('the seat frees', async () => (await seats())[1] === '');
  const t = (await state()).time;
  await pad('create 1');
  await sleep(600);
  await pad('tap 3 a');
  await until('the new pad sits down', async () => (await seats())[1] !== '');
  await sleep(300);
  assert.ok((await state()).time > t);
  pass('a pad that dies is replaced mid-run without stopping the game');

  await page.evaluate(() => { window.__game.goto('night1', 0.5); window.__game.bot = false; });
  await settle(page);
  await pad('stick 3 -1 0');
  await sleep(200);
  await pad('tap 3 a');
  await until('a cushion lies there', async () => (await state()).cushions > 0, 1500);
  await pad('release 3');
  await page.evaluate(() => { for (const l of window.__game.state.lanterns) l.fuel = 1; });
  await pad('tap 0 a');
  await until('the lamp flashes', async () => (await state()).flash > 0, 1000);
  pass('night: cushions and the lamp');

  await page.evaluate(() => { window.__game.goto('choose', 1); window.__game.bot = false; });
  await settle(page);
  const was = (await state()).front;
  await pad('stick 3 1 0');
  await until('blue sees another front', async () => (await state()).front !== was, 1000);
  await pad('stick 3 0 0');
  for (const n of [0, 3, 2]) await pad(`tap ${n} a`);
  await until('everybody has chosen', async () => (await state()).phase === 'build', 4000);
  pass('all three choose a part of the creature');

  // Past the climbing: a child steers, and every A does its own part.
  await page.evaluate(() => { window.__game.goto('smash', 3); window.__game.bot = false; });
  await settle(page);
  const from = (await state()).creature.x;
  await pad('stick 2 1 0');
  await until('orange steers the creature', async () => (await state()).creature.x > from + 1.5, 4000);
  await pad('stick 2 0 0');
  for (const [seat, n] of [[0, 0], [1, 3], [2, 2]]) {
    const { flown } = await state();
    await until(`seat ${seat} smashes`, async () => {
      await pad(`tap ${n} a`);
      await sleep(300);
      return (await state()).flown[seat] > flown[seat];
    }, 15000);
  }
  assert.ok((await state()).left < (await state()).total);
  pass('all three smash the castle');

  await page.evaluate(() => { window.__game.goto('party', 4); window.__game.bot = false; });
  await settle(page);
  await pad('tap 0 start');
  await until('Start ends the party', async () => (await state()) === null, 3000);
  pass('the run ends at the join screen');
  // Back + Start is the same in every screen, so the last check starts from here.

  assert.deepEqual(errors, []);
  const holding = pad('hold 0 back start 1.8');
  await sleep(800);
  await rig.ends(0);
  await holding;
  pass('Back + Start leaves the game');
} finally {
  await rig.close();
}
console.log('pads.game: all good');
process.exit(0);
