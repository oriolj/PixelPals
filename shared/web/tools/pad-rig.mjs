/**
 * Virtual gamepads -> the kernel -> Chromium -> a game under the real play.mjs, for tests.
 * Needs write access to /dev/uinput and a C compiler (tests/distinct-pads.c says why).
 */
import assert from 'node:assert/strict';
import { execFileSync, spawn } from 'node:child_process';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { createInterface } from 'node:readline';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright-core';

const here = (p) => fileURLToPath(new URL(p, import.meta.url));
export const sleep = (ms) => new Promise((resolve) => { setTimeout(resolve, ms); });
export const pass = (text) => console.log(`  ok  ${text}`);

export async function until(what, check, ms = 8000) {
  const end = Date.now() + ms;
  let last;
  while (Date.now() < end) {
    try { last = await check(); if (last) return last; } catch (e) { last = e; }
    await sleep(30);
  }
  throw new Error(`timed out: ${what} (last: ${last})`);
}

/** After a jump to another scene: wait for five quick frames in a row, so that no tap falls into a long one. */
export const settle = (page) => page.evaluate(() => new Promise((done) => {
  let last = performance.now(), quick = 0;
  requestAnimationFrame(function next() {
    const now = performance.now();
    quick = now - last < 50 ? quick + 1 : 0;
    last = now;
    if (quick >= 5) done(); else requestAnimationFrame(next);
  });
}));

/** `ready` runs in the page and says when the game is up. */
export async function openRig({ slug, ready, env = {}, headed = false }) {
  const profile = await mkdtemp(path.join(tmpdir(), 'couch-pads-'));
  const shim = path.join(profile, 'distinct-pads.so');
  execFileSync('cc', ['-shared', '-fPIC', '-o', shim, here('../tests/distinct-pads.c')]);

  // Every program on the machine sees these pads, so two tests at once press each other's buttons:
  // the lock lasts as long as our pads, and the first command waits for it.
  const vpads = spawn('flock', [path.join(tmpdir(), 'couch-pads.lock'), 'python3', here('vpads.py')], { stdio: ['pipe', 'pipe', 'inherit'] });
  const answers = [];
  createInterface({ input: vpads.stdout }).on('line', (line) => answers.shift()?.(line));

  const rig = {
    child: null,
    exit: null,
    /** Run one vpads.py command and wait until it is done. */
    async pad(command) {
      const line = await new Promise((resolve) => { answers.push(resolve); vpads.stdin.write(`${command}\n`); });
      assert.equal(line, `ok ${command}`);
    },
    unplugAll() { vpads.stdin.end(); },
    /** Pids of our Chromium. */
    browsers() {
      try { return execFileSync('pgrep', ['-f', '--', `--user-data-dir=${profile}`], { encoding: 'utf8' }).trim().split('\n'); } catch { return []; }
    },
    /** Start the game; returns its page. */
    async launch(...args) {
      await rm(path.join(profile, 'DevToolsActivePort'), { force: true });
      const child = spawn(process.execPath, [here('../host/play.mjs'), slug, '--windowed', ...args], {
        cwd: '/', stdio: ['ignore', 'pipe', 'inherit'],
        env: {
          ...process.env, ...env, COUCH_GAMES_PROFILE: profile, LD_PRELOAD: shim,
          COUCH_GAMES_CHROMIUM_ARGS: `--remote-debugging-port=0 --use-angle=gl-egl --ignore-gpu-blocklist ${headed ? '' : '--ozone-platform=headless'}`,
        },
      });
      child.stdout.resume();
      rig.child = child;
      rig.exit = new Promise((resolve) => { child.once('exit', (code, signal) => resolve(signal ?? code)); });
      const port = await until('Chromium starts', async () => (await readFile(path.join(profile, 'DevToolsActivePort'), 'utf8')).split('\n')[0], 30000);
      const browser = await chromium.connectOverCDP(`http://127.0.0.1:${port}`);
      const page = await until('the page opens', () => browser.contexts()[0].pages().find((p) => p.url().startsWith('http://127.0.0.1')));
      await page.waitForFunction(ready);
      return page;
    },
    /** The game must end with this code and leave no Chromium behind. */
    async ends(expected, ms = 6000) {
      const code = await Promise.race([rig.exit, sleep(ms).then(() => 'still running')]);
      assert.equal(code, expected);
      if (expected !== 'SIGKILL') await until('no Chromium left', () => rig.browsers().length === 0, 1000);
    },
    async close() {
      vpads.stdin.end();
      if (rig.child?.exitCode === null) rig.child.kill();
      await rig.exit;
      for (const pid of rig.browsers()) try { process.kill(Number(pid), 'SIGKILL'); } catch { /* gone */ }
      await rm(profile, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
    },
  };
  return rig;
}
