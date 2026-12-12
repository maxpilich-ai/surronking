// Go-live check on the real domain (read-only: views and taps, never submits a form).
// Phone sizes in Safari's engine (WebKit), computer in Chromium. For each: every public page loads
// with status 200, no login page, no script errors, every image loaded; on a bike page, tapping a
// colour shows its photo and the bottom button jumps to the sign-up box.
// Usage: PLAYWRIGHT_DIR=<folder with playwright> node notes/2026-12-11-go-live/real-domain.mjs <screenshot folder>
import { createRequire } from 'node:module';
import path from 'node:path';
const require = createRequire(process.env.PLAYWRIGHT_DIR ? path.join(process.env.PLAYWRIGHT_DIR, 'package.json') : import.meta.url);
const { webkit, chromium } = require('playwright');
const SITE = 'https://surronking.com';
const out = process.argv[2];
const PAGES = ['/', '/bikes/hyper-bee-2026', '/bikes/light-bee-x-2026', '/bikes/light-bee-x2-2026', '/bikes/ultra-bee-x-hp-2026',
  '/compare', '/shipping', '/returns', '/help', '/about', '/contact', '/privacy', '/terms'];
const SIZES = [
  { name: 'iphone-se', engine: webkit, viewport: { width: 375, height: 667 }, mobile: true },
  { name: 'iphone-pro-max', engine: webkit, viewport: { width: 430, height: 932 }, mobile: true },
  { name: 'computer', engine: chromium, viewport: { width: 1440, height: 900 }, mobile: false },
];
const problems = [];
for (const size of SIZES) {
  const browser = await size.engine.launch();
  const context = await browser.newContext({ viewport: size.viewport, isMobile: size.mobile && size.engine !== webkit ? true : undefined, hasTouch: size.mobile });
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
  for (const p of PAGES) {
    const started = Date.now();
    const r = await page.goto(SITE + p, { waitUntil: 'load' });
    const ms = Date.now() - started;
    const url = page.url();
    const broken = await page.evaluate(() => [...document.images].filter((i) => i.complete && i.naturalWidth === 0).map((i) => i.currentSrc || i.src));
    const line = `${size.name} ${p}: ${r.status()} in ${ms} ms${broken.length ? `, broken images: ${broken.join(' ')}` : ''}`;
    if (r.status() !== 200 || !url.startsWith(SITE) || /cloudflareaccess/.test(url) || broken.length) problems.push(line);
    console.log(line);
  }
  // A bike page: tap another colour, then the bottom button.
  await page.goto(`${SITE}/bikes/hyper-bee-2026`, { waitUntil: 'load' });
  await page.locator('label.colour').nth(2).click();
  await page.waitForTimeout(800);
  const shown = await page.evaluate(() => {
    const s = [...document.querySelectorAll('.gallery .shot')].find((el) => getComputedStyle(el).visibility === 'visible');
    const img = s?.querySelector('img');
    return img ? { alt: img.alt, loaded: img.complete && img.naturalWidth > 0 } : null;
  });
  console.log(`${size.name} colour tap: ${JSON.stringify(shown)}`);
  if (!shown?.loaded || !/Green/.test(shown.alt)) problems.push(`${size.name}: colour tap did not show the Green photo (${JSON.stringify(shown)})`);
  const label = await page.locator('.buy-bar .button-main').innerText();
  await page.locator('.buy-bar .button-main').click();
  await page.waitForTimeout(800);
  const formVisible = await page.locator('#notify-email').isVisible();
  const inView = await page.locator('#notify').evaluate((el) => { const b = el.getBoundingClientRect(); return b.top >= 0 && b.top < innerHeight; });
  console.log(`${size.name} bottom button "${label}": sign-up box on screen=${inView}, email field visible=${formVisible}`);
  if (label !== 'Get notified when ordering opens' || !formVisible || !inView) problems.push(`${size.name}: bottom button check failed`);
  await page.screenshot({ path: path.join(out, `${size.name}-bike-after-tap.png`) });
  await page.goto(`${SITE}/`, { waitUntil: 'load' });
  await page.screenshot({ path: path.join(out, `${size.name}-home.png`), fullPage: true });
  if (errors.length) problems.push(`${size.name}: script errors: ${errors.join(' | ')}`);
  await browser.close();
}
console.log(problems.length ? `\nPROBLEMS:\n- ${problems.join('\n- ')}` : '\nAll checks passed on https://surronking.com at phone and computer sizes.');
process.exit(problems.length ? 1 : 0);
