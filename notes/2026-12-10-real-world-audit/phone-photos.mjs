// Which photo files a phone and a computer download on each bike page and the home page (STAGE).
// Phones (375-430 wide, 3x screens) must get only 800-wide copies; a computer the full photos.
//   node notes/2026-12-10-real-world-audit/phone-photos.mjs <playwright folder>
import { createRequire } from 'node:module';
import path from 'node:path';
import { products } from '../../src/data/products.ts';
const pw = createRequire(path.join(process.argv[2], 'package.json'))('playwright');
const BASE = 'http://localhost:8081';
let failed = 0;
const browser = await pw.webkit.launch();
try {
  for (const [label, viewport, dpr, wantSmall] of [['iPhone SE', { width: 375, height: 667 }, 2, true], ['iPhone Pro Max', { width: 430, height: 932 }, 3, true], ['computer', { width: 1440, height: 900 }, 2, false]]) {
    const ctx = await browser.newContext({ viewport, deviceScaleFactor: dpr });
    const page = await ctx.newPage();
    for (const url of ['/', ...products.map((p) => `/bikes/${p.slug}`)]) {
      const got = [];
      page.on('response', (r) => { if (r.url().includes('/photos/')) got.push(r.url().replace(BASE, '')); });
      await page.goto(BASE + url, { waitUntil: 'load' });
      await page.waitForTimeout(300);
      page.removeAllListeners('response');
      const big = got.filter((u) => !u.endsWith('-800.webp'));
      const ok = wantSmall ? big.length === 0 : got.length > 0 && big.length > 0;
      if (!ok) failed++;
      console.log(`${ok ? 'ok  ' : 'FAIL'} ${label} ${url}: ${got.length} photos, ${big.length} full-size${big.length && wantSmall ? ` (${big.join(', ')})` : ''}`);
    }
    await ctx.close();
  }
} finally { await browser.close(); }
console.log(failed ? `${failed} failed` : 'all passed');
process.exitCode = failed ? 1 : 0;
