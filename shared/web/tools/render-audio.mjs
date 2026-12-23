#!/usr/bin/env node
/**
 * Renders a web game's sounds to WAV and measures them, without speakers.
 *
 *   node shared/web/tools/render-audio.mjs <slug> [--only text] [--out dir]
 *
 * The game's web/src/audio.ts must export `createAudioOn(synth)` and `audioCues()`, and
 * `MUSIC_LEVEL` when it is not 1. Cues of group `fx` are rendered without the music.
 * The real game code runs against an OfflineAudioContext in headless Chromium, one
 * call per 1/60 s. Exits 1 when a check fails.
 *
 * Columns: peak = dBFS after the limiter; raw = peak before it (over 0 is what the
 * limiter had to hold); loud = the loudest 400 ms, K-weighted (LUFS); rms = whole
 * file; centroid = where the brightness sits; seam = the biggest sample step around
 * a loop's joint, compared with the biggest step anywhere else in the file.
 */
import { mkdir, writeFile } from 'node:fs/promises';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { build } from 'vite';
import { openBrowser } from './browser.mjs';

const RATE = 48000;
const PAGES = 6; // cues rendered at the same time
const root = resolve(dirname(fileURLToPath(import.meta.url)), '../../..');
const args = process.argv.slice(2);
const option = (name) => { const i = args.indexOf(name); return i < 0 ? undefined : args.splice(i, 2)[1]; };
const only = option('--only');
const outArg = option('--out');
const [slug] = args;
if (!slug) {
  console.error('usage: render-audio.mjs <slug> [--only text] [--out dir]');
  process.exit(2);
}
const out = resolve(outArg ?? join(root, 'games', slug, 'shots/audio'));

// ---- bundle the game's audio with the synth ----
const ENTRY = '\0render-audio';
const bundle = await build({
  configFile: false, logLevel: 'error', root,
  resolve: { alias: { '@shared': join(root, 'shared/web') } },
  plugins: [{
    name: 'entry',
    resolveId: (id) => (id.endsWith('render-audio') ? ENTRY : null),
    load: (id) => (id === ENTRY
      ? `export * from ${JSON.stringify(join(root, 'games', slug, 'web/src/audio.ts'))};
         export { Synth } from ${JSON.stringify(join(root, 'shared/web/audio/synth.ts'))};`
      : null),
  }],
  build: { write: false, minify: false, target: 'es2023', lib: { entry: 'render-audio', formats: ['iife'], name: 'A', fileName: 'a' } },
});
const code = (Array.isArray(bundle) ? bundle[0] : bundle).output[0].code;

// ---- measuring ----
const db = (v) => (v > 0 ? 20 * Math.log10(v) : -Infinity);
const rms = (x, a = 0, b = x.length) => { let s = 0; for (let i = a; i < b; i++) s += x[i] * x[i]; return Math.sqrt(s / Math.max(1, b - a)); };
const peakOf = (chs) => chs.reduce((m, c) => { for (const v of c) m = Math.max(m, Math.abs(v)); return m; }, 0);
function biquad(x, [b0, b1, b2, a1, a2]) {
  const y = new Float32Array(x.length);
  let x1 = 0, x2 = 0, y1 = 0, y2 = 0;
  for (let i = 0; i < x.length; i++) {
    const v = b0 * x[i] + b1 * x1 + b2 * x2 - a1 * y1 - a2 * y2;
    x2 = x1; x1 = x[i]; y2 = y1; y1 = v; y[i] = v;
  }
  return y;
}
/** Loudest 400 ms in LUFS (ITU-R BS.1770 weighting at 48 kHz). */
function loudest(chs) {
  const k = chs.map((c) => biquad(biquad(c,
    [1.53512485958697, -2.69169618940638, 1.19839281085285, -1.69065929318241, 0.73248077421585]),
    [1, -2, 1, -1.99004745483398, 0.99007225036621]));
  const w = 0.4 * RATE;
  let best = 0;
  for (let a = 0; a === 0 || a + w <= k[0].length; a += w / 8) {
    best = Math.max(best, k.reduce((s, c) => s + rms(c, a, Math.min(c.length, a + w)) ** 2, 0));
  }
  return -0.691 + 10 * Math.log10(best || 1e-12);
}
/** Power-weighted mean frequency, over 2048-sample windows. */
function centroid(x) {
  const N = 2048;
  let num = 0, den = 0;
  for (let a = 0; a + N <= x.length; a += N) {
    const re = new Float64Array(N), im = new Float64Array(N);
    for (let i = 0; i < N; i++) re[i] = x[a + i] * (0.5 - 0.5 * Math.cos((2 * Math.PI * i) / N));
    for (let i = 1, j = 0; i < N; i++) {
      let bit = N >> 1;
      for (; j & bit; bit >>= 1) j ^= bit;
      j ^= bit;
      if (i < j) [re[i], re[j]] = [re[j], re[i]];
    }
    for (let len = 2; len <= N; len <<= 1) for (let i = 0; i < N; i += len) for (let k = 0; k < len / 2; k++) {
      const t = (-2 * Math.PI * k) / len, c = Math.cos(t), s = Math.sin(t), p = i + k, q = p + len / 2;
      const r = re[q] * c - im[q] * s, m = re[q] * s + im[q] * c;
      re[q] = re[p] - r; im[q] = im[p] - m; re[p] += r; im[p] += m;
    }
    for (let i = 1; i < N / 2; i++) { const p = re[i] ** 2 + im[i] ** 2; num += p * (i * RATE) / N; den += p; }
  }
  return den ? num / den : 0;
}
function seamCheck(x, at) {
  const mid = Math.round(at * RATE), half = Math.round(0.03 * RATE);
  const step = (a, b) => { let m = 0; for (let i = Math.max(1, a); i < Math.min(b, x.length); i++) m = Math.max(m, Math.abs(x[i] - x[i - 1])); return m; };
  const near = step(mid - half, mid + half);
  const rest = Math.max(step(0, mid - half), step(mid + half, x.length));
  // The first second after the joint against the same second of the first time round.
  const level = db(rms(x, mid, mid + RATE)) - db(rms(x, Math.round(0.05 * RATE), Math.round(1.05 * RATE)));
  return { ratio: near / rest, level };
}
function wav(chs) {
  const n = chs[0].length;
  const b = Buffer.alloc(44 + n * 4);
  b.write('RIFF', 0); b.writeUInt32LE(36 + n * 4, 4); b.write('WAVEfmt ', 8);
  b.writeUInt32LE(16, 16); b.writeUInt16LE(1, 20); b.writeUInt16LE(2, 22); b.writeUInt32LE(RATE, 24);
  b.writeUInt32LE(RATE * 4, 28); b.writeUInt16LE(4, 32); b.writeUInt16LE(16, 34); b.write('data', 36); b.writeUInt32LE(n * 4, 40);
  for (let i = 0; i < n; i++) for (let c = 0; c < 2; c++) b.writeInt16LE(Math.round(Math.max(-1, Math.min(1, chs[c][i])) * 32767), 44 + i * 4 + c * 2);
  return b;
}

// ---- render ----
await mkdir(out, { recursive: true });
const browser = await openBrowser();
const rows = [];
const problems = [];
try {
  const openPage = async () => {
    const page = await browser.newPage();
    page.on('console', (m) => { if (['warning', 'error'].includes(m.type())) problems.push(`console: ${m.text()}`); });
    page.on('pageerror', (e) => problems.push(`page: ${e.message}`));
    await page.addScriptTag({ content: code });
    return page;
  };
  const pages = await Promise.all(Array.from({ length: PAGES }, openPage));
  const cues = await pages[0].evaluate(() => A.audioCues().map(({ name, group, seconds, seams }) => ({ name, group, seconds, seams })));
  const measure = async (page, cue) => {
    const render = async (limiter) => {
      const r = await page.evaluate(async ({ name, rate, limiter }) => {
        const cue = A.audioCues().find((c) => c.name === name);
        const ctx = new OfflineAudioContext(2, Math.ceil(cue.seconds * rate), rate);
        const synth = new A.Synth(ctx, { limiter, musicLevel: cue.group === 'fx' ? 0 : A.MUSIC_LEVEL ?? 1 });
        const audio = A.createAudioOn(synth);
        let most = 0;
        const step = (f) => { cue.drive(audio, f / 60, f); most = Math.max(most, synth.activeSources); };
        step(0);
        for (let f = 1; f < cue.seconds * 60 - 1; f++) void ctx.suspend(f / 60).then(() => { step(f); return ctx.resume(); });
        const buffer = await ctx.startRendering();
        const text = (c) => {
          const bytes = new Uint8Array(buffer.getChannelData(c).buffer);
          let s = '';
          for (let i = 0; i < bytes.length; i += 32768) s += String.fromCharCode(...bytes.subarray(i, i + 32768));
          return btoa(s);
        };
        return { most, data: [text(0), text(1)] };
      }, { name: cue.name, rate: RATE, limiter });
      return { most: r.most, chs: r.data.map((t) => { const b = Buffer.from(t, 'base64'); return new Float32Array(b.buffer.slice(b.byteOffset, b.byteOffset + b.length)); }) };
    };
    const { chs, most } = await render(true);
    const raw = (await render(false)).chs;
    const mono = chs[0].map((v, i) => (v + chs[1][i]) / 2);
    const clipped = chs.reduce((n, c) => n + c.reduce((m, v) => m + (Math.abs(v) >= 0.999 ? 1 : 0), 0), 0);
    const dc = Math.abs(mono.reduce((a, v) => a + v, 0) / mono.length);
    const seams = (cue.seams ?? []).filter((s) => s < cue.seconds).map((s) => seamCheck(mono, s));
    const row = {
      name: cue.name, group: cue.group, seconds: cue.seconds, peak: db(peakOf(chs)), raw: db(peakOf(raw)),
      loud: loudest(chs), rms: db(Math.sqrt(chs.reduce((s, c) => s + rms(c) ** 2, 0) / 2)), centroid: centroid(mono), clipped, most, seams,
    };
    rows.push(row);
    await writeFile(join(out, `${cue.name}.wav`), wav(chs));
    if (!chs.every((c) => c.every(Number.isFinite))) problems.push(`${cue.name}: not a number`);
    if (row.peak > -1) problems.push(`${cue.name}: peak ${row.peak.toFixed(1)} dBFS is over -1`);
    if (clipped) problems.push(`${cue.name}: ${clipped} clipped samples`);
    if (row.rms < -80) problems.push(`${cue.name}: silent`);
    if (dc > 0.003) problems.push(`${cue.name}: DC offset ${dc.toFixed(4)}`);
    for (const s of seams) {
      if (s.ratio > 1.05) problems.push(`${cue.name}: click at the loop's joint (${s.ratio.toFixed(2)}x)`);
      if (Math.abs(s.level) > 6) problems.push(`${cue.name}: level jumps ${s.level.toFixed(1)} dB over the joint`);
    }
    console.log([
      row.name.padEnd(20), `${row.seconds.toFixed(1)}s`.padStart(6), `peak ${row.peak.toFixed(1)}`.padStart(11), `raw ${row.raw.toFixed(1)}`.padStart(10),
      `loud ${row.loud.toFixed(1)}`.padStart(11), `rms ${row.rms.toFixed(1)}`.padStart(10), `${Math.round(row.centroid)} Hz`.padStart(8), `src ${most}`.padStart(7),
      ...seams.map((s) => `seam ${s.ratio.toFixed(2)}x ${s.level >= 0 ? '+' : ''}${s.level.toFixed(1)} dB`),
    ].join('  '));
  };
  // Longest first, each page taking the next one.
  const queue = cues.filter((c) => !only || c.name.includes(only)).sort((a, b) => b.seconds - a.seconds);
  await Promise.all(pages.map(async (page) => { for (let cue; (cue = queue.shift());) await measure(page, cue); }));
} finally {
  await browser.close();
}
rows.sort((a, b) => a.name.localeCompare(b.name));
await writeFile(join(out, 'measurements.json'), JSON.stringify(rows, null, 1));
console.log(`\n${rows.length} files in ${out}`);
if (problems.length) {
  console.log(`PROBLEMS\n${[...new Set(problems)].map((p) => `  ${p}`).join('\n')}`);
  process.exitCode = 1;
} else console.log('OK: no clipping, every peak under -1 dBFS, clean joints');
