/**
 * Three virtual gamepads play the real game through the real TV host:
 *   node games/build-a-beast/web/tests/pads.game.mjs
 * Needs /dev/uinput and cc, see shared/web/tests/pads.e2e.mjs for the input layer's own test.
 */
import assert from 'node:assert/strict';
import { openRig, pass, settle, sleep, until } from '../../../../shared/web/tools/pad-rig.mjs';

const rig = await openRig({ slug: 'build-a-beast', ready: () => window.__game?.ready });
const { pad } = rig;
try {
  await pad('create 3');
  const page = await rig.launch('--query', 'seed=1&mute');
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  const seats = () => page.evaluate(() => window.__game.players.seats);
  const state = () => page.evaluate(() => {
    const s = window.__game.state;
    return s && { phase: s.phase, time: s.time, turn: s.turn, crane: s.crane.phase, paused: window.__game.paused, rideX: s.ride.x, rideH: s.ride.h,
      decos: s.figures.at(-1).decos.length, tricks: s.ride.trick,
      kids: s.kids.map((k) => ({ x: k.x, z: k.z, hop: k.hop, carrying: k.carrying, left: k.left })), cubes: s.cubes.filter((c) => c.state === 'rest').map((c) => c.kid) };
  });

  await settle(page);
  for (const n of [0, 1, 2]) {
    await pad(`tap ${n} a`);
    await until(`pad ${n} joins`, async () => (await seats()).filter(Boolean).length === n + 1);
  }
  pass('three pads join with one press each');
  await sleep(300);
  await pad('tap 1 start');
  await sleep(400);
  assert.equal(await state(), null);
  await sleep(300);
  await pad('tap 0 start');
  await until('the run begins', async () => (await state())?.phase === 'build');
  pass('only the grown-up starts the run');
  await settle(page);

  const a = await state();
  await pad('stick 0 1 0');
  await pad('stick 1 -1 0');
  await pad('stick 2 1 0');
  await sleep(500);
  const b = await state();
  for (const n of [0, 1, 2]) await pad(`release ${n}`);
  assert.ok(b.turn > a.turn + 0.2, `turn ${a.turn} -> ${b.turn}`);
  assert.ok(b.kids[0].x < a.kids[0].x - 1 && b.kids[1].x > a.kids[1].x + 1, JSON.stringify([a.kids, b.kids]));
  pass('each pad moves its own part');

  await until('cubes lie around', async () => { const { cubes } = await state(); return cubes.includes(0) && cubes.includes(1); }, 6000);
  for (const kid of [0, 1]) {
    const left = (await state()).kids[kid].left;
    // One button is enough: call it, pick it up, throw it.
    await until(`child ${kid} delivers a cube`, async () => {
      await pad(`tap ${kid + 1} a`);
      await sleep(300);
      return (await state()).kids[kid].left < left;
    }, 12000);
  }
  pass('both children deliver a cube with one button');

  await pad('tap 2 start');
  await sleep(400);
  assert.equal((await state()).paused, false);
  await pad('tap 0 start');
  await until('paused', async () => (await state()).paused);
  const frozenAt = (await state()).time;
  await sleep(300);
  assert.equal((await state()).time, frozenAt);
  await sleep(200);
  await pad('tap 0 start');
  await until('running again', async () => !(await state()).paused);
  pass('only the grown-up pauses');

  await pad('destroy 1');
  await until('the seat frees', async () => (await seats())[1] === '');
  await pad('create 1');
  await sleep(600);
  await pad('tap 3 a');
  await until('the new pad sits down', async () => (await seats())[1] !== '');
  pass('a pad that dies is replaced mid-run');
  await sleep(300);

  const jump = async (screen, t) => {
    await page.evaluate(([s, n]) => { window.__game.goto(s, n); window.__game.bot = false; }, [screen, t]);
    await settle(page); // shaders build in the first frame: a tap inside it is lost
  };
  await jump('decorate', 1);
  const { decos } = await state();
  await pad('tap 3 a');
  await pad('tap 2 a');
  await until('both children stick something on', async () => (await state()).decos >= decos + 2);
  pass('both children decorate');

  await jump('ride', 3);
  const r = await state();
  await pad('stick 0 1 0');
  await pad('tap 3 a');
  await until('a trick', async () => (await state()).tricks[1] > 0, 1000);
  await sleep(300);
  assert.ok((await state()).rideX > r.rideX + 0.2);
  await pad('release 0');
  await pad('tap 0 a');
  await until('the beast jumps', async () => (await state()).rideH > 0, 1000);
  pass('the ride: steering, jumping and tricks');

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
