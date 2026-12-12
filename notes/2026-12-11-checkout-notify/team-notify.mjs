// Stage only: a temporary team login, then /team/notify (text and screenshot), the Privacy lines
// and the closed-checkout page; the login is deleted at the end, even on failure.
// Usage (stage running): PLAYWRIGHT_DIR=<folder with playwright installed> node notes/2026-12-11-checkout-notify/team-notify.mjs <screenshot folder>
import { randomBytes } from 'node:crypto';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { pathToFileURL } from 'node:url';
import { parseEnv } from 'node:util';
const root = path.resolve(import.meta.dirname, '..', '..');
const { saveTeamAccount } = await import(pathToFileURL(path.join(root, 'src/lib/auth.ts')).href);
const { openDatabase } = await import(pathToFileURL(path.join(root, 'src/lib/db.ts')).href);
const require = createRequire(process.env.PLAYWRIGHT_DIR ? path.join(process.env.PLAYWRIGHT_DIR, 'package.json') : import.meta.url);
const { chromium } = require('playwright');
const out = process.argv[2];
const settings = parseEnv(readFileSync(path.join(root, '.env.stage'), 'utf8'));
const S = 'http://localhost:8081';
const account = { email: `notify-check-${randomBytes(4).toString('hex')}@example.com`, password: randomBytes(18).toString('base64url') };
let db = openDatabase(settings.DATA_DIR);
await saveTeamAccount(db, { email: account.email, name: 'Notify check', password: account.password });
db.close();
const browser = await chromium.launch();
try {
  const page = await browser.newPage({ viewport: { width: 390, height: 844 } });
  await page.goto(`${S}/team/login`);
  await page.fill('#email', account.email);
  await page.fill('#password', account.password);
  await Promise.all([page.waitForURL(`${S}/team`), page.click('form[action="/team/login"] button[type=submit]')]);
  await page.goto(`${S}/team/notify`);
  console.log('team/notify:', (await page.innerText('main')).slice(0, 700));
  await page.screenshot({ path: `${out}/team-notify.png`, fullPage: true });
  // The CSV download, with the team login; then without it (must be refused).
  const csv = await page.request.get(`${S}/team/notify.csv`);
  const csvText = await csv.text();
  console.log('csv:', csv.status(), csv.headers()['content-type'], csv.headers()['content-disposition'], '|', csvText.split('\r\n').slice(0, 3).join(' / '));
  const anon = await browser.newContext();
  const refused = await anon.request.get(`${S}/team/notify.csv`, { maxRedirects: 0 });
  console.log('csv without login:', refused.status(), refused.headers().location);
  await anon.close();
  // The Buy bar: Buy where checkout is open, "Get notified when ordering opens" where it is closed.
  for (const width of [390, 1440]) {
    await page.setViewportSize({ width, height: 844 });
    await page.goto(`${S}/bikes/hyper-bee-2026`);
    console.log(`buy bar at ${width}:`, JSON.stringify(await page.innerText('.buy-bar .button-main')));
    await page.screenshot({ path: `${out}/bike-${width}.png` });
    const link = page.locator('.buy-bar a.button-main');
    if (await link.count()) {
      await link.click();
      await page.waitForTimeout(400);
      console.log('  after tapping it: at', new URL(page.url()).hash, '; form card on screen:', await page.locator('#notify-email').isVisible());
      await page.screenshot({ path: `${out}/bike-${width}-after-tap.png` });
    }
  }
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto(`${S}/privacy`);
  const p = await page.innerText('main');
  console.log('privacy lines:', p.split('\n').filter((l) => /ordering opens|Last updated|updated/i.test(l)).join(' | '));
  // The closed-checkout page, as live shows it: post the Buy form there directly.
  const r = await page.request.post(`${S}/checkout`, { form: { bike: 'hyper-bee-2026', colour: 'Blue' } });
  const html = await r.text();
  console.log('checkout page:', r.status(), /Ordering opens soon/.test(html), /href="\/bikes\/hyper-bee-2026#notify"/.test(html), /\$3,320 \(tax and shipping included\)/.test(html));
} finally {
  await browser.close();
  db = openDatabase(settings.DATA_DIR);
  db.prepare('DELETE FROM accounts WHERE email = ?').run(account.email);
  db.close();
  console.log('temporary login removed');
}
