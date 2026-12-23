/**
 * Three virtual gamepads play the real game through the real TV host:
 *   node games/treasure-mine/web/tests/pads.game.mjs
 * Needs /dev/uinput and cc, see shared/web/tests/pads.e2e.mjs for the input layer's own test.
 */
import assert from 'node:assert/strict';
import { openRig, pass, settle, sleep, until } from '../../../../shared/web/tools/pad-rig.mjs';

const rig = await openRig({ slug: 'treasure-mine', ready: () => window.__game?.ready });
const { pad } = rig;
try {
  await pad('create 3');
  const page = await rig.launch('--query', 'seed=1&mute');
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  const seats = () => page.evaluate(() => window.__game.players.seats);
  const state = () => page.evaluate(() => {
    const s = window.__game.state;
    return s && { phase: s.phase, time: s.time, cart: { x: s.cart.x, y: s.cart.y }, paused: window.__game.paused, present: s.present,
      kids: s.kids.map((k) => ({ x: k.x, y: k.y, vy: k.vy, whack: k.whack, balloon: k.balloon })),
      placed: s.room.cells.map((l) => l.filter((c) => c.at >= 0).length), reach: s.ride.reach, lean: s.ride.lean };
  });

  for (const n of [0, 1, 2]) {
    await pad(`tap ${n} a`);
    await until(`pad ${n} joins`, async () => (await seats()).filter(Boolean).length === n + 1);
  }
  pass('three pads join with one press each');

  await sleep(300);
  await pad('tap 1 start');
  await sleep(400);
  assert.equal(await state(), null);
  await pad('tap 0 start');
  await until('the run begins', async () => (await state())?.phase === 'dig');
  pass('only the grown-up starts the run');

  const a = await state();
  await pad('stick 0 1 0');
  await pad('stick 1 0 1');
  await pad('stick 2 0 1');
  await until('the cart rolls', async () => (await state()).cart.x > a.cart.x + 0.8);
  await until('both children dig down', async () => (await state()).kids.every((k, i) => k.y > a.kids[i].y + 1.5), 6000);
  pass('the cart rolls and both children dig down');

  for (const n of [1, 2]) await pad(`stick ${n} 0 -1`);
  await until('both float up', async () => (await state()).kids.every((k, i) => k.y < a.kids[i].y + 0.5), 6000);
  for (const n of [0, 1, 2]) await pad(`release ${n}`);
  pass('the balloon brings both back up');

  await sleep(500);
  for (const n of [1, 2]) {
    await pad(`tap ${n} a`);
    await until(`child ${n} jumps or whacks`, async () => { const k = (await state()).kids[n - 1]; return k.vy < 0 || k.whack > 0; }, 1000);
  }
  pass('both children answer A');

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
  await until('the new pad sits down', async () => (await seats())[1] !== '' && (await state()).present[1]);
  assert.ok((await state()).time > t);
  await sleep(300);
  pass('a pad that dies is replaced mid-run without stopping the game');

  await page.evaluate(() => { window.__game.goto('ride', 1); window.__game.bot = false; });
  await settle(page);
  await pad('stick 0 1 0');
  await until('the grown-up leans', async () => (await state()).lean > 0.8);
  await pad('release 0');
  await pad('tap 3 a');
  await until('blue reaches', async () => (await state()).reach[0] > 0, 1000);
  await pad('tap 2 a');
  await until('orange reaches', async () => (await state()).reach[1] > 0, 1000);
  pass('the ride answers all three');

  await page.evaluate(() => { window.__game.goto('room', 1.4); window.__game.bot = false; });
  await settle(page);
  const placed = (await state()).placed;
  await pad('tap 0 a');
  await pad('tap 3 a');
  await pad('tap 2 a');
  await until('everybody sets a jewel', async () => (await state()).placed.every((n, i) => n > placed[i]), 1200);
  pass('everybody builds the crown');

  assert.deepEqual(errors, []);
  const holding = pad('hold 0 back start 1.8');
  await rig.ends(0);
  await holding;
  pass('Back + Start leaves the game');
} finally {
  await rig.close();
}
console.log('pads.game: all good');
process.exit(0);
