import { mkdir, mkdtemp, rm, symlink, utimes, writeFile } from 'node:fs/promises';
import http from 'node:http';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, expect, it } from 'vitest';
// @ts-expect-error plain JavaScript, no types
import { isStale, portOf, serve } from '../host/play.mjs';

let dir: string;
beforeEach(async () => { dir = await mkdtemp(path.join(tmpdir(), 'play-')); });
afterEach(() => rm(dir, { recursive: true }));

/** A raw request: fetch() would tidy up "..", Host and Origin. */
const ask = (origin: string, url: string, opts: http.RequestOptions = {}) => new Promise<number>((resolve, reject) => {
  const { hostname, port } = new URL(origin);
  http.request({ hostname, port, path: url, ...opts }, (res) => { res.resume(); resolve(res.statusCode!); }).on('error', reject).end();
});

it('serves only the build folder, and quits only for its own page', async () => {
  await mkdir(path.join(dir, 'dist'));
  await writeFile(path.join(dir, 'secret'), 'x');
  await writeFile(path.join(dir, 'dist/index.html'), 'hi');
  await writeFile(path.join(dir, 'dist/.built'), '');
  await symlink('../secret', path.join(dir, 'dist/link'));
  let quits = 0;
  const { server, origin } = await serve(path.join(dir, 'dist'), () => { quits++; });
  try {
    expect(await (await fetch(`${origin}/?demo=1`)).text()).toBe('hi');
    for (const url of ['/../secret', '/%2e%2e/secret', '/..%2fsecret', '/link', '/.built', '/nope', '/%ff', '//x/../secret',
      '/__models/nope.tflite', '/__models/../secret', '/__models/%2e%2e%2fsecret.tflite', '/__models/pose_landmarker_lite.task']) {
      expect(await ask(origin, url), url).toBe(404);
    }
    expect(await ask(origin, '/', { headers: { host: 'evil.example' } })).toBe(403);
    const quit = (headers: Record<string, string>, method = 'POST') => ask(origin, '/__quit', { method, headers });
    expect(await quit({})).toBe(403);
    expect(await quit({ origin: 'http://evil.example' })).toBe(403);
    expect(await quit({ origin }, 'GET')).toBe(405);
    expect(quits).toBe(0);
    expect(await quit({ origin })).toBe(204);
    expect(quits).toBe(1);
  } finally { server.close(); server.closeAllConnections(); }
});

it('knows when a build is stale', async () => {
  const web = path.join(dir, 'games/x/web');
  const at = (file: string, s: number) => utimes(path.join(dir, file), s, s);
  for (const d of ['games/x/web/src', 'games/x/web/dist', 'shared/web/input', 'shared/web/tests']) await mkdir(path.join(dir, d), { recursive: true });
  const files = ['games/x/web/index.html', 'games/x/web/src/main.ts', 'shared/web/input/players.ts', 'shared/web/tests/t.ts', 'pnpm-lock.yaml'];
  for (const f of files) await writeFile(path.join(dir, f), '');
  expect(await isStale(web, dir)).toBe(true); // never built
  await writeFile(path.join(web, 'dist/.built'), '');
  for (const f of [...files, 'games/x/web/src', 'shared/web/input', 'shared/web/tests', 'shared/web']) await at(f, 1000);
  await at('games/x/web/dist/.built', 2000);
  expect(await isStale(web, dir)).toBe(false);
  await at('shared/web/tests/t.ts', 3000);
  expect(await isStale(web, dir)).toBe(false);
  for (const f of ['games/x/web/index.html', 'games/x/web/src/main.ts', 'games/x/web/src', 'shared/web/input/players.ts', 'pnpm-lock.yaml']) {
    await at(f, 3000);
    expect(await isStale(web, dir), f).toBe(true);
    await at(f, 1000);
  }
});

it('a game keeps its address between launches, and still starts when it is taken', async () => {
  const web = path.join(import.meta.dirname, '../../../games');
  const { readdir } = await import('node:fs/promises');
  const slugs = await readdir(web), ports = slugs.map((s) => portOf(s));
  expect(new Set(ports).size).toBe(slugs.length);
  const port = portOf('no-such-game');
  const a = await serve(dir, () => {}, () => {}, port), b = await serve(dir, () => {}, () => {}, port);
  try {
    expect(a.origin).toBe(`http://127.0.0.1:${port}`);
    expect(b.origin).not.toBe(a.origin);
  } finally { a.server.close(); b.server.close(); }
});
