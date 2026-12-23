/**
 * Three virtual gamepads play the real game through the real TV host (about 20 s):
 *   node games/mecha-rex/web/tests/pads.game.mjs
 * Needs /dev/uinput and cc, see shared/web/tests/pads.e2e.mjs for the input layer's own test.
 */
import assert from 'node:assert/strict';
import { openRig, pass, sleep, until } from '../../../../shared/web/tools/pad-rig.mjs';

const rig = await openRig({ slug: 'mecha-rex', ready: () => window.__game?.ready });
const { pad } = rig;
try {
  await pad('create 3');
  const page = await rig.launch('--query', 'seed=1&mute');
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  const seats = () => page.evaluate(() => window.__game.players.seats);
  const setting = () => page.evaluate(() => window.__game.setting);
  const state = () => page.evaluate(() => {
    const s = window.__game.state;
    return s && { time: s.time, x: s.mecha.x, z: s.mecha.z, stomp: s.mecha.stomp, paused: window.__game.paused,
      weapons: s.weapons.map((w) => ({ cx: w.cx, cz: w.cz, shots: w.shots })) };
  });

  for (const n of [0, 1, 2]) {
    await pad(`tap ${n} a`);
    await until(`pad ${n} joins`, async () => (await seats()).filter(Boolean).length === n + 1);
  }
  pass('three pads join with one press each');

  const sky = await setting();
  await pad('tap 0 b');
  await until('the sky changes', async () => (await setting()) !== sky);
  pass('the grown-up turns the sky');

  await pad('tap 1 start');
  await sleep(200);
  assert.equal(await state(), null);
  await pad('tap 0 start');
  await until('the run begins', async () => (await state())?.time > 0.2);
  pass('only the grown-up starts the run');

  const a = await state();
  await pad('stick 0 0 -1');
  await pad('stick 1 -1 0');
  await pad('stick 2 1 0');
  await sleep(700);
  const b = await state();
  assert.ok(b.z < a.z - 1, `mecha ${a.z} -> ${b.z}`);
  assert.ok(b.weapons[0].cx < a.weapons[0].cx - 3, 'the missile target goes left');
  assert.ok(b.weapons[1].cx > a.weapons[1].cx + 3, 'the laser target goes right');
  for (const n of [0, 1, 2]) await pad(`release ${n}`);
  pass('each pad moves its own thing');

  await pad('tap 0 a');
  await until('stomp', async () => (await state()).stomp > 0, 1000);
  for (const n of [1, 2]) {
    const before = (await state()).weapons[n - 1].shots;
    await pad(`tap ${n} a`);
    await until(`weapon ${n} fires`, async () => (await state()).weapons[n - 1].shots > before, 1000);
  }
  pass('stomp, missiles and laser fire');

  await pad('tap 2 start');
  await sleep(200);
  assert.equal((await state()).paused, false);
  await pad('tap 0 start');
  await until('paused', async () => (await state()).paused);
  const frozenAt = (await state()).time;
  await sleep(300);
  assert.equal((await state()).time, frozenAt);
  await pad('tap 0 start');
  await until('running again', async () => !(await state()).paused);
  pass('only the grown-up pauses');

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
