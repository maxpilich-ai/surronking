// Owner's iPhone check (2026-12-10): on bike pages the bike sometimes disappeared for a moment after
// tapping a colour. Checks on STAGE, in WebKit (Safari's engine) and Chromium at phone size, on a
// slow network, for every bike page:
//   - every colour's photo has finished loading before any tap;
//   - after each tap, the photo now shown is already loaded, and only that one is visible;
//   - the photo area keeps its height, so the page doesn't jump.
//
//   node notes/2026-12-10-pre-launch-audit-2/color-swap.mjs <playwright folder>
import { createRequire } from 'node:module';
import path from 'node:path';
import { products } from '../../src/data/products.ts';

const pw = createRequire(path.join(process.argv[2], 'package.json'))('playwright');
const BASE = 'http://localhost:8081';
let failed = 0;
const check = (ok, text) => { if (!ok) failed++; console.log(`${ok ? 'ok  ' : 'FAIL'} ${text}`); };

for (const engine of ['webkit', 'chromium']) {
  const browser = await pw[engine].launch();
  try {
    const page = await browser.newPage({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 3 });
    // Slow every photo down, like a phone on a weak signal: a photo first asked for at tap time
    // would leave the spot blank for this long.
    await page.route('**/photos/**', async (route) => { await new Promise((r) => setTimeout(r, 400)); await route.continue(); });
    for (const bike of products) {
      await page.goto(`${BASE}/bikes/${bike.slug}`, { waitUntil: 'load' });
      const loaded = await page.$$eval('.shot img', (imgs) => imgs.map((i) => i.complete && i.naturalWidth > 0));
      check(loaded.length > 0 && loaded.every(Boolean), `${engine} ${bike.slug}: all ${loaded.length} colour photos loaded before any tap`);
      const heights = new Set();
      for (let i = 0; i < bike.colours.length; i++) {
        await page.click(`label[for="colour-${i}"]`);
        // Read in the same moment as the tap took effect: is the shown photo ready?
        const state = await page.$$eval('.shot', (shots) => shots.map((s) => ({
          visible: getComputedStyle(s).visibility === 'visible',
          ready: !s.querySelector('img') || (s.querySelector('img').complete && s.querySelector('img').naturalWidth > 0),
        })));
        const shown = state.filter((s) => s.visible);
        check(shown.length === 1 && state[i].visible && state[i].ready, `${engine} ${bike.slug}: tap ${bike.colours[i].name}: its photo shows at once, ready`);
        heights.add(Math.round(await page.$eval('.gallery', (g) => g.getBoundingClientRect().height)));
      }
      check(heights.size === 1, `${engine} ${bike.slug}: photo area keeps its height (${[...heights].join(', ')} px)`);
    }
  } finally {
    await browser.close();
  }
}
console.log(failed ? `${failed} failed` : 'all passed');
process.exitCode = failed ? 1 : 0;
