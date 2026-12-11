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
  await page.goto(`${S}/privacy`);
  const p = await page.innerText('main');
  console.log('privacy lines:', p.split('\n').filter((l) => /checkout opens|Last updated|updated/i.test(l)).join(' | '));
  // The closed-checkout page, as live shows it: post the Buy form there directly.
  const r = await page.request.post(`${S}/checkout`, { form: { bike: 'hyper-bee-2026', colour: 'Blue' } });
  const html = await r.text();
  console.log('checkout page:', r.status(), /Checkout opens soon/.test(html), /href="\/bikes\/hyper-bee-2026#notify"/.test(html), /\$3,320 \(tax and shipping included\)/.test(html));
} finally {
  await browser.close();
  db = openDatabase(settings.DATA_DIR);
  db.prepare('DELETE FROM accounts WHERE email = ?').run(account.email);
  db.close();
  console.log('temporary login removed');
}
