// Live audit: what visitors see where our email address is written, with and without JavaScript,
// now that Cloudflare's Email Address Obfuscation rewrites it. Read-only page loads.
import { createRequire } from 'node:module';
import path from 'node:path';
const { chromium } = createRequire(path.join(process.env.PLAYWRIGHT_DIR, 'package.json'))('playwright');
const browser = await chromium.launch();
for (const js of [true, false]) {
  const context = await browser.newContext({ javaScriptEnabled: js });
  await context.route('**/api/visit**', (r) => r.fulfill({ status: 204, body: '' }));
  const page = await context.newPage();
  for (const p of ['/contact', '/help', '/privacy']) {
    await page.goto(`https://surronking.com${p}`, { waitUntil: 'load' });
    const text = await page.innerText('body');
    const links = await page.$$eval('a', (as) => as.filter((a) => /email|protected|@/.test(a.textContent + a.href)).map((a) => `${a.textContent.trim()} -> ${a.getAttribute('href')}`));
    console.log(`JavaScript ${js ? 'on ' : 'off'} ${p}: shows address ${text.includes('hello@surronking.com')}, shows "[email protected]" ${text.includes('[email protected]')}; links: ${[...new Set(links)].join(' | ')}`);
  }
  await context.close();
}
await browser.close();
