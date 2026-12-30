#!/usr/bin/env node
/**
 * Play a web game like a native one: build it if stale, serve it on localhost,
 * run it in a fullscreen Chromium, and exit when the game quits.
 *
 *   node shared/web/host/play.mjs <slug> [--windowed] [--query "demo=roll&mute"] [--quit-after-seconds=N]
 *
 * This process lives exactly as long as the game (the TV launcher polls its
 * pid). Exit code 0 = the game was quit or its window closed.
 *
 * Environment (development and tests):
 *   COUCH_GAMES_DIR            another folder with <slug>/web games in it
 *   COUCH_GAMES_PROFILE        another Chromium profile folder
 *   COUCH_GAMES_START_MS       how long a game may take to show its first frame
 *   COUCH_GAMES_CHROMIUM_ARGS  extra Chromium flags, space separated
 * Chromium's own messages go to chromium.log inside the profile folder.
 */
import { spawn } from 'node:child_process';
import { createReadStream, openSync } from 'node:fs';
import { mkdir, readdir, readFile, readlink, realpath, stat, utimes, writeFile } from 'node:fs/promises';
import http from 'node:http';
import { homedir } from 'node:os';
import path from 'node:path';
import { createInterface } from 'node:readline';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { parseArgs } from 'node:util';
import { findBrowser, NO_BROWSER } from './find-browser.mjs';
import { modelFile } from './models.mjs';

const ROOT = fileURLToPath(new URL('../../..', import.meta.url));
const STAMP = '.built'; // its mtime = when the build STARTED, so an edit during a build is not lost
const KILL_AFTER_MS = 3000;
// The TV has no keyboard: whatever hangs must end by itself and give the launcher back.
const BUILD_MS = 120_000;
const START_MS = Number(process.env.COUCH_GAMES_START_MS || 45_000); // from the window to the first frame
const SILENT_MS = 90_000; // a hidden page may report only once a minute

const say = (text) => console.log(`play: ${text}`);
class Failure extends Error {}
const sleep = (ms) => new Promise((resolve) => { setTimeout(resolve, ms); });

// ------------------------------------------------------------------- build

/** Newest mtime under a file or folder; 0 if missing. Folders count too, so a
 *  deleted source is noticed. */
async function newest(target, skip = []) {
  const info = await stat(target).catch(() => null);
  if (!info) return 0;
  let latest = info.mtimeMs;
  if (info.isDirectory()) {
    for (const name of await readdir(target)) {
      if (name.startsWith('.') || skip.includes(name)) continue;
      latest = Math.max(latest, await newest(path.join(target, name)));
    }
  }
  return latest;
}

export async function isStale(web, root = ROOT) {
  const stamp = await stat(path.join(web, 'dist', STAMP)).catch(() => null);
  if (!stamp) return true;
  // Not the web folder's own mtime: building creates dist/ in it.
  const own = (await readdir(web)).filter((n) => !n.startsWith('.') && !['dist', 'node_modules', 'tests', 'shots'].includes(n));
  const sources = await Promise.all([
    ...own.map((n) => newest(path.join(web, n))),
    newest(path.join(root, 'shared/web'), ['tests', 'tools', 'host', 'node_modules', 'mirror', 'playground', 'README.md']),
    newest(path.join(root, 'pnpm-lock.yaml')),
  ]);
  return Math.max(...sources) > stamp.mtimeMs;
}

async function ensureBuilt(web) {
  if (!(await isStale(web))) return;
  const vite = path.join(ROOT, 'node_modules/vite/bin/vite.js');
  if (!(await stat(vite).catch(() => null))) {
    if (!(await stat(path.join(web, 'dist/index.html')).catch(() => null))) {
      throw new Failure(`vite is not installed: run pnpm install in ${ROOT}`);
    }
    say('WARNING: the build is out of date but vite is not installed; playing the old build');
    return;
  }
  say('building');
  const started = new Date();
  await run(process.execPath, [vite, 'build', '--outDir', 'dist', '--emptyOutDir', '--logLevel', 'warn'], web);
  const stamp = path.join(web, 'dist', STAMP);
  await writeFile(stamp, '');
  await utimes(stamp, started, started);
}

let building = null;
function run(command, args, cwd) {
  return new Promise((resolve, reject) => {
    building = spawn(command, args, { cwd, stdio: ['ignore', 'inherit', 'inherit'], timeout: BUILD_MS, killSignal: 'SIGKILL' });
    building.once('error', reject);
    building.once('exit', (code) => {
      building = null;
      if (code === 0) resolve();
      else reject(new Failure('the build failed'));
    });
  });
}

// ------------------------------------------------------------------ server

const TYPES = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8',
  '.json': 'application/json', '.map': 'application/json', '.wasm': 'application/wasm', '.svg': 'image/svg+xml',
  '.png': 'image/png', '.jpg': 'image/jpeg', '.webp': 'image/webp', '.ico': 'image/x-icon',
  '.wav': 'audio/wav', '.ogg': 'audio/ogg', '.mp3': 'audio/mpeg', '.woff2': 'font/woff2',
  '.glb': 'model/gltf-binary', '.gltf': 'model/gltf+json', '.bin': 'application/octet-stream',
};

/** The real file for a request path, or null when it is missing or outside dir. */
async function resolveFile(dir, pathname) {
  try {
    const name = decodeURIComponent(pathname);
    if (name.split('/').some((part) => part.startsWith('.'))) return null;
    const base = await realpath(dir);
    const file = await realpath(path.join(base, name === '/' ? 'index.html' : name));
    return file.startsWith(base + path.sep) && (await stat(file)).isFile() ? file : null;
  } catch {
    return null;
  }
}

/** The same port for a game every time: the browser keeps localStorage (results, switches) per address. */
export function portOf(slug) {
  let hash = 2166136261;
  for (const ch of slug) hash = Math.imul(hash ^ ch.charCodeAt(0), 16777619) >>> 0;
  return 21000 + (hash % 10000); // below the range the system hands out by itself
}

/** Wii Remotes for a page that asks (input/wiimotes.ts), as server-sent events. The reader lives as long as the request. */
function streamWiimotes(res) {
  const reader = spawn('python3', [fileURLToPath(new URL('wiimotes.py', import.meta.url))], { stdio: ['pipe', 'pipe', 'inherit'] });
  reader.once('spawn', () => res.writeHead(200, { 'content-type': 'text/event-stream', 'cache-control': 'no-store' }).flushHeaders());
  reader.once('error', () => res.writeHead(204).end()); // no python3: 204 tells the page not to try again
  createInterface({ input: reader.stdout }).on('line', (line) => res.write(`data: ${line}\n\n`));
  reader.once('exit', () => res.end());
  res.once('close', () => reader.kill());
}

/** Serve dir on 127.0.0.1 (on `port`, or any other when it is taken or 0). Same-origin POST /__quit and /__alive call onQuit and onAlive. */
export async function serve(dir, onQuit, onAlive = () => {}, port = 0) {
  let origin = '';
  const server = http.createServer(async (req, res) => {
    const end = (code) => { res.writeHead(code).end(); };
    // Any web page can reach a localhost port; only our own page may use this one.
    if (`http://${req.headers.host}` !== origin) return end(403);
    const { pathname } = new URL(req.url, origin);
    if (pathname === '/__quit' || pathname === '/__alive') {
      if (req.method !== 'POST') return end(405);
      if (req.headers.origin !== origin) return end(403);
      end(204);
      return pathname === '/__quit' ? onQuit() : onAlive();
    }
    if (req.method !== 'GET' && req.method !== 'HEAD') return end(405);
    if (pathname === '/__wiimotes') return req.headers['sec-fetch-site'] === 'same-origin' ? streamWiimotes(res) : end(403);
    const file = pathname.startsWith('/__models/') ? await modelFile(pathname) : await resolveFile(dir, pathname);
    if (!file) return end(404);
    res.writeHead(200, {
      'content-type': TYPES[path.extname(file)] ?? 'application/octet-stream',
      'cache-control': 'no-store', 'x-content-type-options': 'nosniff',
    });
    if (req.method === 'HEAD') return res.end();
    createReadStream(file).on('error', () => res.destroy()).pipe(res);
  });
  const listen = (on) => new Promise((resolve, reject) => { server.once('error', reject).listen(on, '127.0.0.1', () => { server.off('error', reject); resolve(); }); });
  await listen(port).catch((e) => {
    if (!port) throw e;
    say(`port ${port} is taken: results and switches of other sessions will be missing in this one`);
    return listen(0);
  });
  origin = `http://127.0.0.1:${server.address().port}`;
  return { server, origin };
}

// ---------------------------------------------------------------- chromium

const alive = (pid) => { try { process.kill(pid, 0); return true; } catch { return false; } };

/** A Chromium still running on our profile (this process was SIGKILLed) would
 *  swallow the new window and leave us without a game: stop it first. */
async function stopLeftover(profile) {
  const lock = await readlink(path.join(profile, 'SingletonLock')).catch(() => '');
  const pid = Number(lock.split('-').pop());
  if (!pid || !alive(pid)) return;
  const cmdline = await readFile(`/proc/${pid}/cmdline`, 'utf8').catch(() => '');
  if (!cmdline.split(/[\0 ]/).includes(`--user-data-dir=${profile}`)) return;
  say(`stopping a leftover game (pid ${pid})`);
  for (const signal of ['SIGTERM', 'SIGKILL']) {
    try { process.kill(pid, signal); } catch { return; }
    for (let t = 0; t < KILL_AFTER_MS && alive(pid); t += 50) await sleep(50);
    if (!alive(pid)) return;
  }
}

const flags = (url, profile, windowed) => [
  `--user-data-dir=${profile}`, `--app=${url}`,
  ...(windowed ? ['--window-size=1280,720'] : ['--start-fullscreen']),
  '--no-first-run', '--no-default-browser-check', '--hide-crash-restore-bubble', '--noerrdialogs',
  '--password-store=basic', // never ask to unlock a keyring
  '--autoplay-policy=no-user-gesture-required', // a pad press does not count as a user gesture
  '--disable-features=Translate,TouchpadOverscrollHistoryNavigation',
  '--disable-pinch', '--overscroll-history-navigation=0',
  '--disable-background-mode', '--disable-background-networking', '--disable-component-update', '--disable-sync',
  ...(process.env.COUCH_GAMES_CHROMIUM_ARGS ?? '').split(' ').filter(Boolean),
];

// -------------------------------------------------------------------- main

async function main() {
  const usage = 'usage: play.mjs <slug> [--windowed] [--query "demo=roll&mute"] [--quit-after-seconds=N]';
  let args;
  try {
    args = parseArgs({
      allowPositionals: true,
      options: { windowed: { type: 'boolean' }, query: { type: 'string' }, 'quit-after-seconds': { type: 'string' } },
    });
  } catch (e) { throw new Failure(`${e.message}\n${usage}`); }
  const [slug, ...extra] = args.positionals;
  const { windowed, query } = args.values;
  const seconds = Number(args.values['quit-after-seconds'] ?? 0);
  if (!slug || extra.length || !/^[a-z0-9][a-z0-9-]*$/.test(slug) || !(seconds >= 0)) throw new Failure(usage);

  const web = path.join(path.resolve(process.env.COUCH_GAMES_DIR || path.join(ROOT, 'games')), slug, 'web');
  if (!(await stat(path.join(web, 'index.html')).catch(() => null))) throw new Failure(`${slug} is not a web game (no ${web}/index.html)`);

  let browser = null;
  let quitting = false;
  let exitCode = 0;
  /** Close Chromium (all its processes); its exit ends this process. */
  const quit = (why, code = 0) => {
    if (quitting) return;
    quitting = true;
    exitCode = code;
    say(`quit (${why})`);
    building?.kill('SIGKILL'); // no stamp yet, so the next start builds again
    if (!browser) process.exit(code);
    const signal = (name) => { try { process.kill(-browser.pid, name); } catch { /* already gone */ } };
    browser.kill('SIGTERM'); // the main process alone: it closes the others and saves its profile
    setTimeout(() => signal('SIGKILL'), KILL_AFTER_MS);
  };
  for (const s of ['SIGTERM', 'SIGINT', 'SIGHUP']) process.on(s, () => quit(s));

  await ensureBuilt(web);
  const profile = path.resolve(process.env.COUCH_GAMES_PROFILE || path.join(homedir(), '.local/share/couch-games', windowed ? 'chromium-window' : 'chromium'));
  await mkdir(profile, { recursive: true });
  const program = findBrowser();
  if (!program) throw new Failure(NO_BROWSER);
  await stopLeftover(profile);
  let watchdog;
  const watch = (ms, why) => {
    clearTimeout(watchdog);
    watchdog = setTimeout(() => quit(why, 1), ms);
  };
  const { origin } = await serve(path.join(web, 'dist'), () => quit('the game asked'), () => watch(SILENT_MS, 'the game stopped answering'), portOf(slug));
  if (quitting) return;

  const url = `${origin}/${query ? `?${query.replace(/^\?/, '')}` : ''}`;
  const log = openSync(path.join(profile, 'chromium.log'), 'w');
  // detached = its own process group, so that nothing of it can outlive us.
  browser = spawn(program, flags(url, profile, windowed), { detached: true, stdio: ['ignore', log, log] });
  watch(START_MS, 'the game did not start');
  process.on('exit', () => { try { process.kill(-browser.pid, 'SIGKILL'); } catch { /* already gone */ } });
  browser.once('error', (e) => { console.error(`play: ${e.message}`); process.exit(1); });
  browser.once('exit', (code, signal) => {
    if (quitting || code === 0) { say('bye'); process.exit(exitCode); }
    console.error(`play: Chromium stopped (${signal ?? `code ${code}`}); see ${path.join(profile, 'chromium.log')}`);
    process.exit(1);
  });
  say(`${slug} at ${url}`);
  if (seconds > 0) setTimeout(() => quit(`after ${seconds} s`), seconds * 1000);
}

if (process.argv[1] && import.meta.url === pathToFileURL(await realpath(process.argv[1])).href) {
  main().catch((e) => {
    console.error(`play: ${e instanceof Failure ? e.message : e.stack}`);
    process.exit(1);
  });
}
