// Pictures and timings of the kit: node shared/web/blocks/dev/capture.mjs [day@2 poses@1.3?who=heroB ...] [--time]
// -> shared/web/blocks/shots/<name>.png (gitignored)
import { mkdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { createServer } from 'vite';
import { openBrowser, openPage } from '../../tools/browser.mjs';

const root = fileURLToPath(new URL('.', import.meta.url)), out = fileURLToPath(new URL('../shots/', import.meta.url));
const args = process.argv.slice(2), time = args.includes('--time');
const names = args.filter((a) => !a.startsWith('--'));
if (!names.length) names.push('day@2', 'sunset@2', 'night@2', 'cave@1.2', 'actors@1', 'poses@1.3?who=heroA', 'poses@1.3?who=heroB', 'poses@1.3?who=grownup', 'poses@1.3?who=wolf', 'poses@1.3?who=chicken', 'tools@0.3', 'blocks@0', 'xray@1', 'join@0.8', 'join@8.6', 'party@0.7', 'sun@1', 'dusk@1', 'moon@1');
mkdirSync(out, { recursive: true });
const server = await createServer({ root, configFile: `${root}vite.config.ts`, logLevel: 'error', server: { port: 0, hmr: false } });
await server.listen();
const browser = await openBrowser();
let failed = false;
for (const name of names) {
  const [, screen, t = '0', extra = ''] = /^(\w+)(?:@([\d.]+))?(?:\?(.*))?$/.exec(name);
  const { page, errors } = await openPage(browser, `${server.resolvedUrls.local[0]}?demo=${screen}&t=${t}&freeze&mute&${extra}`, { width: 1920, height: 1080 });
  await page.waitForTimeout(300);
  const file = `${out}${screen}-${t}${extra ? `-${extra.replace(/\W+/g, '-')}` : ''}.png`;
  await page.screenshot({ path: file });
  const stats = await page.evaluate(() => { const { calls, triangles } = window.__game.stats; return { calls, triangles }; });
  if (time) stats.ms = await page.evaluate(() => { // CPU + GPU: a pixel read waits for the picture to be finished
    const { stage } = window.__game, gl = stage.renderer.getContext(), px = new Uint8Array(4), all = [];
    for (let i = 0; i < 60; i++) { const a = performance.now(); stage.render(); gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px); all.push(performance.now() - a); }
    return Number(all.sort((x, y) => x - y)[30].toFixed(2));
  });
  console.log(file, JSON.stringify(stats));
  for (const e of new Set(errors)) { failed = true; console.log(`  ${e}`); }
  await page.close();
}
await browser.close();
await server.close();
process.exit(failed ? 1 : 0);
