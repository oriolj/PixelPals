/**
 * Three virtual gamepads play the real game through the real TV host (about 20 s):
 *   node games/giant-snowball/web/tests/pads.game.mjs
 * Needs /dev/uinput and cc, see shared/web/tests/pads.e2e.mjs for the input layer's own test.
 */
import assert from 'node:assert/strict';
import { openRig, pass, settle, sleep, until } from '../../../../shared/web/tools/pad-rig.mjs';

const rig = await openRig({ slug: 'giant-snowball', ready: () => window.__game?.ready });
const { pad } = rig;
try {
  await pad('create 3');
  const page = await rig.launch('--query', 'seed=1&mute');
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  const seats = () => page.evaluate(() => window.__game.players.seats);
  const state = () => page.evaluate(() => {
    const s = window.__game.state;
    return s && { phase: s.phase, time: s.time, ballX: s.ball.x, ballS: s.ball.s, stuck: s.snowman.stuck.length, paused: window.__game.paused,
      sleds: s.sleds.map((k) => ({ x: k.x, air: k.airborne, present: k.present })) };
  });

  for (const n of [0, 1, 2]) {
    await pad(`tap ${n} a`);
    await until(`pad ${n} joins`, async () => (await seats()).filter(Boolean).length === n + 1);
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
  assert.deepEqual(await seats(), before);
  pass('an up or down flick swaps places, once per flick');

  await pad('tap 1 start');
  await sleep(200);
  assert.equal(await state(), null);
  await pad('tap 0 start');
  await until('the run begins', async () => (await state())?.phase === 'roll');
  pass('only the grown-up starts the run');

  await until('rolling', async () => (await state()).ballS > 4);
  const a = await state();
  await pad('stick 0 1 0');
  await pad('stick 1 0 -1');
  await pad('stick 2 1 0');
  await sleep(700);
  const b = await state();
  assert.ok(b.ballX > a.ballX + 0.3, `ball ${a.ballX} -> ${b.ballX}`);
  assert.ok(b.sleds[0].x < a.sleds[0].x - 1, `blue ${a.sleds[0].x} -> ${b.sleds[0].x}`);
  assert.ok(b.sleds[1].x > a.sleds[1].x + 1, `orange ${a.sleds[1].x} -> ${b.sleds[1].x}`);
  for (const n of [0, 1, 2]) await pad(`release ${n}`);
  pass('each pad steers its own character');

  for (const kid of [0, 1]) {
    await pad(`tap ${kid + 1} a`);
    await until(`kid ${kid} jumps`, async () => (await state()).sleds[kid].air, 1000);
  }
  pass('both kids jump');

  await pad('tap 2 start');
  await sleep(200);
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
  assert.ok((await state()).time > t);
  pass('a pad that dies is replaced mid-run without stopping the game');

  await page.evaluate(() => { window.__game.goto('decorate', 1); window.__game.bot = false; });
  await settle(page);
  const stuck = (await state()).stuck;
  await pad('tap 3 a');
  await pad('tap 2 a');
  await until('both kids stick something on', async () => (await state()).stuck >= stuck + 2);
  pass('both kids decorate');

  assert.deepEqual(errors, []);
  const holding = pad('hold 0 back start 1.8');
  await sleep(800);
  await page.evaluate(() => document.querySelector('div').style.display).then((d) => assert.equal(d, 'block', 'the quit ring shows'));
  await rig.ends(0);
  await holding;
  pass('Back + Start leaves the game');
} finally {
  await rig.close();
}
console.log('pads.game: all good');
process.exit(0);
