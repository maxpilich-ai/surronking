// Second pre-launch audit, owner's item 27: measure the team pages' tap targets on STAGE.
// Makes a throwaway team account (random password, never printed), logs in through the
// form, then measures every row summary on /team and the email/phone links on order pages
// at phone width. Pass: each at least 24 px tall.
//
//   node notes/2026-12-10-pre-launch-audit-2/tap-sizes.mjs <playwright folder>
import { randomBytes } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';
import { parseEnv } from 'node:util';
import { saveTeamAccount } from '../../src/lib/auth.ts';
import { openDatabase } from '../../src/lib/db.ts';

const { chromium } = createRequire(path.join(process.argv[2], 'package.json'))('playwright');
const root = path.resolve(import.meta.dirname, '../..');
const stage = parseEnv(readFileSync(path.join(root, '.env.stage'), 'utf8'));
if (stage.SITE_COPY !== 'stage') throw new Error('not the stage settings');
const BASE = 'http://localhost:8081';
const email = `audit2-tap-${randomBytes(3).toString('hex')}@example.com`;
const password = randomBytes(18).toString('base64url');
let db = openDatabase(stage.DATA_DIR);
await saveTeamAccount(db, { email, name: 'Audit 2 tap test', password });
db.close();

const browser = await chromium.launch();
let small = 0;
try {
  const page = await browser.newPage({ viewport: { width: 390, height: 844 } });
  await page.goto(`${BASE}/team/login`);
  await page.fill('input[name=email]', email);
  await page.fill('input[name=password]', password);
  await Promise.all([page.waitForURL(`${BASE}/team`), page.click('button[type=submit]')]);
  const sizes = await page.$$eval('.records details summary', (els) => els.map((e) => Math.round(e.getBoundingClientRect().height)));
  const low = sizes.filter((h) => h < 24);
  small += low.length;
  console.log(`/team: ${sizes.length} row summaries, heights ${Math.min(...sizes)}-${Math.max(...sizes)} px, under 24: ${low.length}`);
  const links = await page.$$eval('.record-top a', (els) => els.slice(0, 5).map((e) => e.getAttribute('href')));
  for (const href of links) {
    await page.goto(BASE + href);
    const h = await page.$$eval('.facts dd > a', (els) => els.map((e) => `${e.textContent?.includes('@') ? 'email' : 'phone'} ${Math.round(e.getBoundingClientRect().height)}`));
    const under = h.filter((x) => Number(x.split(' ')[1]) < 24);
    small += under.length;
    console.log(`${href.split('?')[0]}: ${h.join(', ') || 'no links'}`);
  }
} finally {
  await browser.close();
  db = openDatabase(stage.DATA_DIR);
  db.prepare('DELETE FROM accounts WHERE email = ?').run(email);
  db.close();
}
console.log(small ? `${small} under 24 px` : 'all at least 24 px');
process.exitCode = small ? 1 : 0;
