/**
 * Real (virtual) pads -> the kernel -> Chromium -> players.ts -> play.mjs.
 *
 *   node shared/web/tests/pads.e2e.mjs [--headed]
 *
 * Needs write access to /dev/uinput and a C compiler (for distinct-pads.c, which
 * says why several virtual pads need help and real ones do not). For about 20 s the desktop sees extra
 * pads. To check real pads by hand on the same page:
 *   COUCH_GAMES_DIR=shared/web/tests/fixtures node shared/web/host/play.mjs pads-page --windowed
 */
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';
import { openRig, pass, sleep, until } from '../tools/pad-rig.mjs';

const rig = await openRig({
  slug: 'pads-page', ready: () => window.players, headed: process.argv.includes('--headed'),
  env: { COUCH_GAMES_DIR: fileURLToPath(new URL('fixtures', import.meta.url)) },
});
const { pad, launch, ends } = rig;

try {
  await pad('create 3');
  await sleep(500);
  await pad('press 0 back start');
  let page = await launch();
  const seats = () => page.evaluate(() => window.players.seats);
  const seat = (s) => page.evaluate((n) => ({ ...window.players.move(n), a: window.players.pressed(n, 'a'), any: window.players.pressed(n, 'any') }), s);

  await sleep(2200);
  assert.equal(rig.child.exitCode, null);
  assert.equal(await page.evaluate(() => window.players.quitProgress), 0);
  await pad('release 0');
  await sleep(100);
  await page.evaluate(() => { window.players.reset(); window.presses.length = 0; });
  pass('Back+Start still held from before the launch does not quit');

  for (const n of [0, 1, 2]) {
    await pad(`tap ${n} a`);
    await until(`pad ${n} joins`, async () => (await seats()).filter(Boolean).length === n + 1, 1000);
  }
  const joined = await seats();
  assert.equal(new Set(joined.slice(0, 3)).size, 3);
  assert.deepEqual(await page.evaluate(() => window.presses), joined.slice(0, 3));
  pass(`three pads plugged in before the game join with one press each: ${joined.slice(0, 3)}`);

  await pad('stick 0 0.5 -0.5');
  await pad('stick 1 -1 0');
  await pad('press 2 down');
  await sleep(100);
  const [m0, m1, m2] = [await seat(0), await seat(1), await seat(2)];
  assert.ok(Math.abs(m0.x - 0.5) < 0.02 && Math.abs(m0.y + 0.5) < 0.02, JSON.stringify(m0));
  assert.ok(m1.x === -1 && Math.abs(m1.y) < 0.02, JSON.stringify(m1));
  assert.deepEqual([m2.x, m2.y], [0, 1]);
  for (const n of [0, 1, 2]) await pad(`release ${n}`);
  await pad('trigger 0 rt 1');
  await sleep(100);
  assert.equal((await seat(0)).a, true);
  await pad('trigger 0 rt 0');
  await sleep(100);
  assert.deepEqual(await seat(0), { x: 0, y: 0, a: false, any: false });
  pass('sticks, d-pad and right trigger reach their own seat');

  await pad('destroy 1');
  await until('seat 1 is free', async () => (await seats())[1] === '', 2000);
  await pad('create 1');
  await sleep(700);
  await pad('tap 3 b');
  await until('replugged pad sits down', async () => (await seats())[1] !== '', 1000);
  pass('unplugging frees the seat; a replugged pad rejoins it with one press');

  for (const [n, kind] of [[4, 'dinput'], [5, 'raw360']]) {
    await pad(`create 1 ${kind}`);
    await sleep(700);
    await pad(`tap ${n} a`);
    await until(`${kind} joins`, async () => (await seats())[3] !== '', 1000);
    const index = Number((await seats())[3].slice(4));
    assert.equal(await page.evaluate((i) => navigator.getGamepads()[i].mapping, index), '');
    await pad(`press ${n} left`);
    await sleep(100);
    assert.deepEqual([(await seat(3)).x, (await seat(3)).y], [-1, 0]);
    await pad(`release ${n}`);
    await pad(`press ${n} start`);
    await sleep(250);
    assert.equal(await page.evaluate(() => window.players.pressed(3, 'start')), true);
    await pad(`destroy ${n}`);
    await until('seat 3 is free', async () => (await seats())[3] === '', 2000);
  }
  pass('pads the browser does not know (DInput and raw xpad order) join and steer');

  await pad('hold 2 back start 1.2');
  await sleep(300);
  assert.equal(rig.child.exitCode, null);
  const from = Date.now();
  const holding = pad('hold 2 back start 1.8');
  await ends(0);
  const took = Date.now() - from;
  assert.ok(took >= 1400 && took < 3500, `${took} ms`);
  await holding;
  pass(`Back+Start: 1.2 s does nothing, 1.5 s ends play.mjs with 0 and no Chromium left (${took} ms from press to exit)`);
  rig.unplugAll();

  page = await launch();
  await page.keyboard.press('Control+KeyQ').catch(() => {});
  await ends(0);
  pass('Ctrl+Q quits');

  page = await launch();
  await page.close().catch(() => {});
  await ends(0);
  pass('closing the window ends play.mjs with 0');

  for (const signal of ['SIGTERM', 'SIGINT']) {
    await launch();
    rig.child.kill(signal);
    await ends(0);
  }
  pass('SIGTERM and SIGINT leave no orphan');

  await launch();
  rig.child.kill('SIGKILL');
  await ends('SIGKILL');
  assert.ok(rig.browsers().length > 0, 'expected an orphan to clean up');
  await launch('--quit-after-seconds=2');
  await ends(0);
  await launch();
  rig.child.kill('SIGKILL');
  await ends('SIGKILL');
  await until('a page without its host closes', () => rig.browsers().length === 0, 10000);
  process.env.COUCH_GAMES_START_MS = '2500';
  await launch('--query', 'silent');
  await ends(1, 8000);
  delete process.env.COUCH_GAMES_START_MS;
  pass('a game that never starts is ended with an error, so the launcher comes back');
  pass('after a SIGKILL the next launch replaces the orphan; --quit-after-seconds works');
} finally {
  await rig.close();
}
console.log('pads.e2e: all good');
process.exit(0);
