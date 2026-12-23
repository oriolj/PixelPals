// The one way our tools start a browser: system Chromium, headless, on the real GPU.
import { chromium } from 'playwright-core';
import { findBrowser, NO_BROWSER } from '../host/find-browser.mjs';

export async function openBrowser({ headless = true } = {}) {
  const executablePath = findBrowser();
  if (!executablePath) throw new Error(NO_BROWSER);
  return chromium.launch({
    executablePath,
    headless,
    args: ['--use-angle=gl-egl', '--ignore-gpu-blocklist', '--autoplay-policy=no-user-gesture-required'],
  });
}

/** A page that collects every error, so a black screen always says why. */
export async function openPage(browser, url, { width = 1280, height = 720 } = {}) {
  const page = await browser.newPage({ viewport: { width, height } });
  const errors = [];
  page.on('pageerror', (e) => errors.push(`pageerror: ${e.message}`));
  page.on('console', (m) => {
    if (m.type() === 'error' || (m.type() === 'warning' && /THREE|shader|WebGL/i.test(m.text()))) errors.push(`${m.type()}: ${m.text()}`);
  });
  await page.goto(url);
  await page.waitForFunction(() => window.__game?.ready, null, { timeout: 20000 }).catch(() => errors.push('window.__game never became ready'));
  return { page, errors };
}
