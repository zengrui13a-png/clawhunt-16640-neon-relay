import { chromium } from '@playwright/test';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';

const browser = await chromium.launch({
  args: ['--no-sandbox', '--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader']
});
const page = await browser.newPage();
const errors = [];
page.on('pageerror', (e) => errors.push(String(e)));
page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
const fileUrl = `${pathToFileURL(join(process.cwd(), 'reference/index.html')).href}?seed=42&duration=10&humans=1`;
await page.goto(fileUrl);
await page.waitForTimeout(3000);
const s = await page.evaluate(() => (typeof window.__GAME_STATE__ === 'function' ? window.__GAME_STATE__() : null));
console.log(JSON.stringify({ fileUrlWorks: !!s, engineVersion: s && s.engineVersion, tick: s && s.tick, errors }));
await browser.close();
