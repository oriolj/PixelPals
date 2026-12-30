// Captures of a web game. Two modes:
//   node shared/web/tools/shot.mjs <slug> look roll@12 decorate@5 [--seed=1] [--crew=111]
//       deterministic stills (about a second each) -> shots/look/<name>.png
//   node shared/web/tools/shot.mjs <slug> film <screen> [--seconds=8]
//       every frame of a scripted run -> shots/<screen>/f00001.png (covers, contact sheets)
import { mkdirSync, rmSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createServer } from 'vite';
import { openBrowser, openPage } from './browser.mjs';

const root = fileURLToPath(new URL('../../..', import.meta.url));
const args = process.argv.slice(2);
const opts = Object.fromEntries(args.filter((a) => a.startsWith('--')).map((a) => a.slice(2).split('=')));
const [slug, mode, ...names] = args.filter((a) => !a.startsWith('--'));
if (!slug || !['look', 'film'].includes(mode) || !names.length
  || !/^[a-z0-9-]+$/.test(slug) || !names.every((n) => /^[a-z0-9-]+(@[\d.]+)?$/i.test(n))) { // they become folder names
  console.error('usage: shot.mjs <slug> look <screen@seconds>... | film <screen>');
  process.exit(2);
}
const game = `${process.env.COUCH_GAMES_DIR ? path.resolve(process.env.COUCH_GAMES_DIR) : `${root}games`}/${slug}`;
const seed = opts.seed ?? 1;
const crew = opts.crew ?? '111';
const server = await createServer({ root: `${game}/web`, configFile: `${game}/web/vite.config.ts`, logLevel: 'error', server: { port: 0, hmr: false } });
await server.listen();
const base = server.resolvedUrls.local[0];
const browser = await openBrowser();
let failed = false;

async function report(page, errors, label) {
  const stats = await page.evaluate(() => window.__game?.stats);
  console.log(label, JSON.stringify(stats));
  for (const e of new Set(errors)) { failed = true; console.log(`  ${e}`); }
}

try {
  if (mode === 'look') {
    mkdirSync(`${game}/shots/look`, { recursive: true });
    // Together: the pictures are deterministic. (The fps printed then is shared by all of them.)
    await Promise.all(names.map(async (name) => {
      const [screen, t = '0'] = name.split('@');
      const { page, errors } = await openPage(browser, `${base}?demo=${screen}&t=${t}&seed=${seed}&crew=${crew}&mute&freeze`);
      await page.waitForTimeout(250);
      const file = `${game}/shots/look/${screen}-${t}.png`;
      await page.screenshot({ path: file });
      await report(page, errors, file);
      await page.close();
    }));
  } else {
    const [screen] = names;
    const seconds = Number(opts.seconds ?? 8);
    const fps = 30; // the runtime's skip step
    const dir = `${game}/shots/${screen}`;
    rmSync(dir, { recursive: true, force: true });
    mkdirSync(dir, { recursive: true });
    const { page, errors } = await openPage(browser, `${base}?demo=${screen}&seed=${seed}&crew=${crew}&mute&freeze`);
    for (let i = 1; i <= seconds * fps; i++) {
      await page.evaluate((dt) => window.__game.skip(dt), 1 / fps);
      await page.screenshot({ path: `${dir}/f${String(i).padStart(5, '0')}.png` });
    }
    await report(page, errors, `${dir} (${seconds * fps} frames)`);
  }
} finally {
  await browser.close();
  await server.close();
}
process.exit(failed ? 1 : 0);
