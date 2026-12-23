/**
 * Three virtual gamepads play the real game through the real TV host:
 *   node games/block-giant/web/tests/pads.game.mjs
 * Needs /dev/uinput and cc, see shared/web/tests/pads.e2e.mjs for the input layer's own test.
 */
import assert from 'node:assert/strict';
import { openRig, pass, settle, sleep, until } from '../../../../shared/web/tools/pad-rig.mjs';

const rig = await openRig({ slug: 'block-giant', ready: () => window.__game?.ready });
const { pad } = rig;
try {
  await pad('create 3');
  const page = await rig.launch('--query', 'seed=1&mute');
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  const seats = () => page.evaluate(() => window.__game.players.seats);
  const state = () => page.evaluate(() => {
    const s = window.__game.state;
    return s && {
      phase: s.phase, time: s.time, paused: window.__game.paused, present: s.present, s: s.giant.s, aim: s.giant.aim, hook: s.crane.x,
      placed: s.builders.map((b) => b.placed.length), crate: s.builders.map((b) => b.x), stomps: s.giant.legs.map((l) => l.stomps),
      swing: s.giant.legs.map((l) => l.swing), stars: s.stars,
    };
  });
  const jumpTo = async (screen, seconds) => {
    await page.evaluate(([name, t]) => { window.__game.goto(name, t); window.__game.bot = false; }, [screen, seconds]);
    await settle(page);
  };

  for (const n of [0, 1, 2]) {
    await pad(`tap ${n} a`);
    await until(`pad ${n} joins`, async () => (await seats()).filter(Boolean).length === n + 1);
    await sleep(300);
  }
  pass('three pads join with one press each');
  await pad('tap 1 start');
  await sleep(350);
  assert.equal(await state(), null);
  await pad('tap 0 start');
  await until('the run begins', async () => (await state())?.phase === 'build');
  pass('only the grown-up starts the run');

  const a = await state();
  await pad('stick 0 1 0');
  await pad('stick 1 -1 0');
  await pad('stick 2 1 0');
  await sleep(700);
  const b = await state();
  assert.ok(b.hook > a.hook + 0.5, `hook ${a.hook} -> ${b.hook}`);
  assert.ok(b.crate[0] < a.crate[0] - 0.2 && b.crate[1] > a.crate[1] + 0.2, `crates ${a.crate} -> ${b.crate}`);
  for (const n of [0, 1, 2]) await pad(`release ${n}`);
  for (const kid of [0, 1]) {
    const before = (await state()).placed[kid];
    await pad(`tap ${kid + 1} a`);
    await until(`kid ${kid} tosses a chunk`, async () => (await state()).placed[kid] > before, 1000);
  }
  pass('the crane and both builders answer their own pad');

  await sleep(300);
  await jumpTo('walk', 0.5);
  for (const kid of [0, 1]) {
    const before = (await state()).stomps[kid];
    await pad(`tap ${kid + 1} a`);
    await until(`leg ${kid} stomps`, async () => (await state()).stomps[kid] > before, 1200);
  }
  const from = (await state()).s;
  for (let i = 0; i < 4; i++) { await pad(`tap ${1 + (i % 2)} a`); await sleep(330); }
  assert.ok((await state()).s > from + 1.5);
  await pad('stick 0 -1 0');
  await until('the arms point left', async () => (await state()).aim.x < -0.5, 1500);
  await pad('release 0');
  pass('each child has a leg, the giant walks, the grown-up has the arms');

  await pad('tap 2 start');
  await sleep(350);
  assert.equal((await state()).paused, false);
  await pad('tap 0 start');
  await until('paused', async () => (await state()).paused);
  const frozenAt = (await state()).time;
  await sleep(400); // a person's gap between two presses
  assert.equal((await state()).time, frozenAt);
  await pad('tap 0 start');
  await until('running again', async () => !(await state()).paused);
  pass('only the grown-up pauses');

  await pad('destroy 1');
  await until('the seat frees', async () => (await seats())[1] === '');
  assert.equal((await state()).present[1], true); // a flat battery is not goodbye yet
  await page.evaluate(() => window.__game.skip(16));
  await until('the leg plays itself', async () => !(await state()).present[1]);
  await pad('create 1');
  await sleep(600);
  await pad('tap 3 a');
  await until('the new pad sits down', async () => (await state()).present[1]);
  pass('a pad that dies is replaced mid-run without stopping the game');

  await jumpTo('sleep', 4);
  const stars = (await state()).stars;
  await pad('tap 3 a');
  await pad('tap 2 a');
  await until('both kids put a star up', async () => (await state()).stars.every((n, k) => n > stars[k]));
  pass('both kids light stars');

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
