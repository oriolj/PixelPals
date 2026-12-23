/**
 * Three virtual gamepads play the real game through the real TV host:
 *   node games/sky-bridge/web/tests/pads.game.mjs
 * Needs /dev/uinput and cc, see shared/web/tests/pads.e2e.mjs for the input layer's own test.
 */
import assert from 'node:assert/strict';
import { openRig, pass, settle, sleep, until } from '../../../../shared/web/tools/pad-rig.mjs';

const rig = await openRig({ slug: 'sky-bridge', ready: () => window.__game?.ready });
const { pad } = rig;
try {
  await pad('create 3');
  const page = await rig.launch('--query', 'seed=1&mute');
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  const seats = () => page.evaluate(() => window.__game.players.seats);
  const state = () => page.evaluate(() => {
    const s = window.__game.state;
    return s && { phase: s.phase, time: s.time, paused: window.__game.paused, cart: { x: s.cart.x, vx: s.cart.vx, brake: s.cart.brake },
      kids: s.kids.map((k) => ({ x: k.x, z: k.z, stack: k.stack.length, act: k.act, mode: k.mode })),
      placed: s.layout.bridges[0].routes[0].rows.flatMap((r) => r.cells).filter((c) => c.at >= 0).length };
  });

  // Every new face on screen builds shaders: wait those long frames out, or a tap falls into one.
  for (const n of [0, 1, 2]) {
    await settle(page);
    await pad(`tap ${n} a`);
    await until(`pad ${n} joins`, async () => (await seats()).filter(Boolean).length === n + 1);
  }
  pass('three pads join with one press each');

  await settle(page);
  await pad('tap 1 start');
  await sleep(350);
  assert.equal(await state(), null);
  await pad('tap 0 start');
  await until('the run begins', async () => (await state())?.phase === 'travel');
  pass('only the grown-up starts the run');

  await settle(page);
  const a = await state();
  await pad('stick 0 1 0');
  await pad('stick 1 -1 0');
  await pad('stick 2 1 0');
  await sleep(450);
  const b = await state();
  for (const n of [0, 1, 2]) await pad(`release ${n}`);
  assert.ok(b.cart.x > a.cart.x + 0.2, `cart ${a.cart.x} -> ${b.cart.x}`);
  assert.ok(b.kids[0].x < a.kids[0].x - 0.6, `blue ${a.kids[0].x} -> ${b.kids[0].x}`);
  assert.ok(b.kids[1].x > a.kids[1].x + 0.6, `orange ${a.kids[1].x} -> ${b.kids[1].x}`);
  pass('each pad moves its own character');

  // Presses alone: walk to the heap, mine, walk to the gap, throw.
  const both = async (what, done) => {
    for (let i = 0; i < 90; i++) {
      await pad('tap 1 a');
      await pad('tap 2 a');
      if (done(await state())) return pass(what);
      await sleep(120);
    }
    assert.fail(`never: ${what} ${JSON.stringify(await state())}`);
  };
  await both('both children mine with A alone', (s) => s.kids.every((k) => k.stack >= 2));
  await both('both children build with A alone', (s) => s.placed >= 4);

  await pad('tap 2 start');
  await sleep(350);
  assert.equal((await state()).paused, false);
  await pad('tap 0 start');
  await until('paused', async () => (await state()).paused);
  const frozenAt = (await state()).time;
  await sleep(300);
  assert.equal((await state()).time, frozenAt);
  await pad('tap 0 start');
  await until('running again', async () => !(await state()).paused);
  await sleep(300);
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

  await page.evaluate(() => { window.__game.goto('party', 5); window.__game.bot = false; });
  await settle(page);
  await pad('tap 2 a');
  await sleep(350);
  assert.equal((await state()).phase, 'party');
  await pad('tap 0 start');
  await until('back to the join screen', async () => (await state()) === null);
  pass('Start ends the party');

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
