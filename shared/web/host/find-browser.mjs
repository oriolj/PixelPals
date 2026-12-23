// Which Chromium runs our games and tools. No dependencies: play.mjs works without node_modules.
import { accessSync, constants } from 'node:fs';
import path from 'node:path';

const NAMES = ['chromium', 'google-chrome-stable', 'google-chrome', 'chromium-browser'];

/** $CHROMIUM, else the first known browser in PATH, else null. */
export function findBrowser() {
  if (process.env.CHROMIUM) return process.env.CHROMIUM;
  const dirs = (process.env.PATH ?? '').split(path.delimiter).filter(Boolean);
  for (const name of NAMES) {
    for (const dir of dirs) {
      const file = path.join(dir, name);
      try { accessSync(file, constants.X_OK); return file; } catch { /* next */ }
    }
  }
  return null;
}
export const NO_BROWSER = `no browser found (looked for ${NAMES.join(', ')} in PATH; or set CHROMIUM=/path)`;
