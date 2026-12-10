// Real-world audit (owner, 2026-12-10): slow 4G and 3G, iPhone sizes, every page change, tap and
// form, on STAGE only. Records blank moments, jumps, late images and slow responses.
//
//   node notes/2026-12-10-real-world-audit/real-world.mjs <playwright folder> <out folder> [webkit|chromium] [quick]
//
// WebKit (Safari's engine): Playwright can't throttle its network, so every response from stage is
// held back by the round-trip time plus its size at the profile's speed (route-based). Routing
// turns the browser cache off, so every page re-downloads its files: the worst case.
// Chromium: the browser's own throttling (CDP), with the cache on: closer to a real repeat visit.
// Stripe Checkout itself is never loaded: the moment the browser heads to Stripe counts as done.
import { mkdirSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';
import { products } from '../../src/data/products.ts';

const [pwDir, OUT, engineArg = 'webkit', mode = 'full'] = process.argv.slice(2);
const pw = createRequire(path.join(pwDir, 'package.json'))('playwright');
const BASE = 'http://localhost:8081';
mkdirSync(OUT, { recursive: true });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// Lighthouse's "slow 4G" and a plain 3G (Chrome DevTools' "3G" is 300 ms / 1.6 Mbps down;
// this one is slower, like a weak 3G signal).
const PROFILES = {
  'slow-4g': { rttMs: 150, downKbps: 1600, upKbps: 750 },
  '3g': { rttMs: 400, downKbps: 400, upKbps: 400 },
};
const SIZES = mode === 'quick' ? [{ name: 'iPhone 13/14/15', width: 390, height: 844 }] : [
  { name: 'iPhone SE', width: 375, height: 667 },
  { name: 'iPhone 13/14/15', width: 390, height: 844 },
  { name: 'iPhone Pro Max', width: 430, height: 932 },
];

// Runs in every page from its very start: ~60 snapshots a second of what is on screen.
const RECORDER = `(() => {
  const a = (window.__audit = { frames: [], mutations: [] });
  new MutationObserver(() => a.mutations.push(performance.now())).observe(document, { subtree: true, childList: true, attributes: true, characterData: true });
  const loop = () => {
    const vh = innerHeight;
    const shown = (el) => { const r = el.getBoundingClientRect(); return r.bottom > 0 && r.top < vh && r.width > 0 && r.height > 0 && getComputedStyle(el).visibility === 'visible' && el.offsetParent !== null; };
    const imgs = [...document.images].filter(shown);
    const blank = imgs.filter((i) => !(i.complete && i.naturalWidth > 0)).map((i) => (i.currentSrc || i.src).replace(location.origin, ''));
    const tracked = {};
    for (const sel of ['h1', 'main', '.gallery', '.details', '.buy-bar', 'footer', 'form']) {
      const e = document.querySelector(sel);
      if (e) { const r = e.getBoundingClientRect(); tracked[sel] = Math.round(r.top + scrollY); }
    }
    a.frames.push({ t: performance.now(), blank, tracked, fonts: document.fonts ? document.fonts.status : 'n/a', text: !!document.body && document.body.innerText.trim().length > 0, scrollY });
    if (a.frames.length < 3000) requestAnimationFrame(loop);
  };
  requestAnimationFrame(loop);
})();`;

const findings = [];
const timings = [];
const note = (f) => { findings.push(f); console.log(`  ! ${f.where}: ${f.what}`); };

/** What a page load looked like, from the recorder's frames. */
async function analyse(page, where, opts = {}) {
  await sleep(opts.settleMs ?? 1500);
  const a = await page.evaluate(() => ({ frames: window.__audit?.frames ?? [], nav: performance.getEntriesByType('navigation')[0]?.toJSON?.(), paint: performance.getEntriesByType('paint').map((p) => [p.name, p.startTime]) }));
  const frames = a.frames;
  const first = frames.find((f) => f.text);
  const fcp = Object.fromEntries(a.paint)['first-contentful-paint'] ?? first?.t;
  const result = { where, firstTextMs: first ? Math.round(first.t) : null, fcpMs: fcp ? Math.round(fcp) : null, loadMs: a.nav ? Math.round(a.nav.loadEventEnd) : null, blank: {}, jumps: [] };
  // Late images: in view, visible, not yet drawn.
  for (let i = 1; i < frames.length; i++) {
    for (const src of frames[i].blank) result.blank[src] = (result.blank[src] ?? 0) + (frames[i].t - frames[i - 1].t);
  }
  for (const [src, ms] of Object.entries(result.blank)) {
    result.blank[src] = Math.round(ms);
    if (ms > 300) note({ where, what: `image in view but blank for ${Math.round(ms)} ms: ${src}`, kind: 'late image', ms: Math.round(ms) });
  }
  // Jumps: a tracked block moving on the page after it first appeared (no scrolling involved).
  const firstPos = {};
  for (const f of frames) {
    for (const [sel, top] of Object.entries(f.tracked)) {
      if (!(sel in firstPos)) { firstPos[sel] = { top, t: f.t }; continue; }
      const d = Math.abs(top - firstPos[sel].top);
      if (d > 2 && !result.jumps.some((j) => j.sel === sel)) {
        result.jumps.push({ sel, px: d, atMs: Math.round(f.t), fonts: f.fonts });
        note({ where, what: `${sel} moved ${d}px at ${Math.round(f.t)} ms after it first showed (fonts ${f.fonts})`, kind: 'jump', px: d });
      }
    }
  }
  const fontsLoaded = frames.find((f) => f.fonts === 'loaded');
  result.fontsMs = fontsLoaded ? Math.round(fontsLoaded.t) : null;
  if (opts.slowMs && result.firstTextMs > opts.slowMs) note({ where, what: `first text after ${result.firstTextMs} ms`, kind: 'slow page', ms: result.firstTextMs });
  timings.push(result);
  return result;
}

/** Time from a tap until something on screen changes, or the browser starts the next page. */
async function tap(page, where, selector, opts = {}) {
  await page.evaluate(() => { window.__audit.mutations = []; window.__tapAt = performance.now(); });
  const started = Date.now();
  const nav = opts.navigates ? page.waitForEvent('framenavigated', { timeout: 60_000 }).then(() => Date.now()).catch(() => null) : null;
  await page.click(selector, { noWaitAfter: true });
  let feedbackMs = null;
  if (!opts.navigates) {
    await sleep(opts.waitMs ?? 400);
    feedbackMs = await page.evaluate(() => { const m = window.__audit.mutations[0]; return m == null ? null : Math.round(m - window.__tapAt); }).catch(() => null);
  } else {
    // Did the page itself show anything (a "please wait") before the next page came?
    const early = await page.waitForFunction(() => window.__audit.mutations.some((t) => t > window.__tapAt), null, { timeout: 60_000, polling: 16 }).then(() => Date.now()).catch(() => null);
    const navAt = await nav;
    const firstSign = [early, navAt].filter(Boolean).sort((x, y) => x - y)[0];
    feedbackMs = firstSign ? firstSign - started : null;
  }
  timings.push({ where, tap: selector, feedbackMs });
  if (feedbackMs == null || feedbackMs > (opts.slowMs ?? 1000)) note({ where, what: `tap ${selector}: ${feedbackMs == null ? 'no visible response' : `first visible response after ${feedbackMs} ms`}`, kind: 'slow tap', ms: feedbackMs });
  return feedbackMs;
}

async function throttle(context, page, engine, profile) {
  const p = PROFILES[profile];
  if (engine === 'chromium') {
    const cdp = await context.newCDPSession(page);
    await cdp.send('Network.enable');
    await cdp.send('Network.emulateNetworkConditions', { offline: false, latency: p.rttMs, downloadThroughput: (p.downKbps * 1024) / 8, uploadThroughput: (p.upKbps * 1024) / 8 });
    return;
  }
  await context.route('**/*', async (route) => {
    const url = route.request().url();
    if (!url.startsWith(BASE)) return route.continue();
    const up = (route.request().postDataBuffer()?.length ?? 0) * 8 / p.upKbps;
    // Form posts answer with a redirect, which can't be replayed: hold them back, then let them go.
    if (route.request().method() !== 'GET') { await sleep(p.rttMs * 2 + up); return route.continue(); }
    const response = await route.fetch({ maxRedirects: 0 }).catch(() => null);
    if (!response) return route.abort();
    if (response.status() >= 300 && response.status() < 400) { await sleep(p.rttMs); return route.continue(); }
    const body = await response.body();
    await sleep(p.rttMs + up + (body.length * 8) / p.downKbps);
    await route.fulfill({ response, body });
  });
}

async function run(engine, profile, size) {
  const label = `${engine} ${profile} ${size.width}px`;
  console.log(`\n== ${label} (${size.name})`);
  const browser = await pw[engine].launch();
  const context = await browser.newContext({ viewport: { width: size.width, height: size.height }, deviceScaleFactor: 3, isMobile: engine === 'chromium' ? true : undefined, hasTouch: true });
  await context.addInitScript(RECORDER);
  // Stripe is never loaded; heading there counts as the answer to Buy.
  await context.route('https://checkout.stripe.com/**', (route) => route.abort());
  const page = await context.newPage();
  await throttle(context, page, engine, profile);
  const at = (p) => `${label} ${p}`;
  const slowPage = profile === '3g' ? 8000 : 4000;
  try {
    // Every page, opened directly.
    const pages = ['/', ...products.map((p) => `/bikes/${p.slug}`), '/compare', '/help', '/shipping', '/returns', '/about', '/contact', '/terms', '/privacy', '/no-such-page'];
    for (const p of pages) {
      await page.goto(BASE + p, { waitUntil: 'load', timeout: 120_000 });
      const r = await analyse(page, at(`open ${p}`), { slowMs: slowPage });
      console.log(`  open ${p}: text ${r.firstTextMs} ms, load ${r.loadMs} ms, fonts ${r.fontsMs} ms`);
      if (p === '/') await page.screenshot({ path: path.join(OUT, `${engine}-${profile}-${size.width}-home.png`) });
    }

    // Home -> a bike, by tapping its card; the bike page as it arrives.
    await page.goto(BASE + '/', { waitUntil: 'load', timeout: 120_000 });
    await tap(page, at('home'), `a[href="/bikes/${products[1].slug}"]`, { navigates: true, slowMs: slowPage });
    await page.waitForLoadState('load', { timeout: 120_000 });
    await analyse(page, at(`arrive /bikes/${products[1].slug} from home`));

    // Every colour on every bike page, tapped quickly one after another, as soon as the page shows.
    for (const bike of products) {
      await page.goto(`${BASE}/bikes/${bike.slug}`, { waitUntil: 'domcontentloaded', timeout: 120_000 });
      await page.evaluate(() => { window.__audit.frames = []; });
      for (let i = 0; i < bike.colours.length; i++) {
        await page.click(`label[for="colour-${i}"]`);
        await sleep(250);
      }
      await page.waitForLoadState('load', { timeout: 120_000 });
      await analyse(page, at(`colours on /bikes/${bike.slug} while loading`), { settleMs: 500 });
      // Again once loaded: every tap must show its photo at once.
      for (let i = 0; i < bike.colours.length; i++) {
        await page.click(`label[for="colour-${i}"]`);
        const s = await page.evaluate((n) => {
          const shot = document.querySelector(`.shot[data-i="${n}"]`);
          const img = shot.querySelector('img');
          const shown = [...document.querySelectorAll('.shot')].filter((x) => getComputedStyle(x).visibility === 'visible').length;
          return { visible: getComputedStyle(shot).visibility === 'visible', ready: !img || (img.complete && img.naturalWidth > 0), shown };
        }, i);
        timings.push({ where: at(`/bikes/${bike.slug}`), tap: `colour ${i}`, ...s });
        if (!s.visible || !s.ready || s.shown !== 1) note({ where: at(`/bikes/${bike.slug}`), what: `tap colour ${bike.colours[i].name}: ${JSON.stringify(s)}`, kind: 'colour tap' });
      }
      await page.evaluate(() => { window.__audit.frames = []; });
      for (let i = bike.colours.length - 1; i >= 0; i--) { await page.click(`label[for="colour-${i}"]`); await sleep(120); }
      await analyse(page, at(`colour taps on /bikes/${bike.slug} after load`), { settleMs: 300 });
    }

    // A question opens at once.
    await page.goto(`${BASE}/bikes/${products[0].slug}`, { waitUntil: 'load', timeout: 120_000 });
    await page.click('details summary');
    const open = await page.evaluate(() => document.querySelector('details').open);
    if (!open) note({ where: at(`/bikes/${products[0].slug}`), what: 'question did not open at once', kind: 'slow tap' });

    // Buy: how long until the visitor sees anything happen.
    await page.goto(`${BASE}/bikes/${products[0].slug}`, { waitUntil: 'load', timeout: 120_000 });
    await tap(page, at(`/bikes/${products[0].slug}`), '.buy-bar button[type=submit]', { navigates: true, slowMs: 500 });
    await sleep(1000);

    // Header and footer links, one after another (page changes).
    await page.goto(BASE + '/', { waitUntil: 'load', timeout: 120_000 });
    for (const [sel, dest] of [['header a[href="/help"]', '/help'], ['header a[href="/contact"]', '/contact'], ['footer a[href="/returns"]', '/returns'], ['header a[href="/"]', '/']]) {
      if (!(await page.$(sel))) { console.log(`  (no ${sel})`); continue; }
      await tap(page, at(`link to ${dest}`), sel, { navigates: true, slowMs: slowPage });
      await page.waitForLoadState('load', { timeout: 120_000 });
      await analyse(page, at(`arrive ${dest} by link`));
    }
    // Back button.
    const backStart = Date.now();
    await page.goBack({ waitUntil: 'commit', timeout: 120_000 });
    timings.push({ where: at('back button'), feedbackMs: Date.now() - backStart });
    await page.waitForLoadState('load', { timeout: 120_000 });
    await analyse(page, at('after back button'));

    // Contact form: empty send (the server answers with the marked fields).
    await page.goto(BASE + '/contact', { waitUntil: 'load', timeout: 120_000 });
    await tap(page, at('/contact empty send'), 'form[action="/contact"] button[type=submit]', { navigates: true, slowMs: 500 });
    await page.waitForLoadState('load', { timeout: 120_000 });
    await analyse(page, at('/contact after empty send'));
    if (size.width === 390) {
      // One real (stage, logged only) message per run at this size, within the 5-an-hour limit.
      await page.goto(BASE + '/contact', { waitUntil: 'load', timeout: 120_000 });
      await page.fill('#name', 'Audit Rider');
      await page.fill('#email', 'audit@example.com');
      await page.fill('#message', `Real-world audit ${engine} ${profile}: is the Hyper Bee street legal?`);
      await tap(page, at('/contact filled send'), 'form[action="/contact"] button[type=submit]', { navigates: true, slowMs: 500 });
      await page.waitForLoadState('load', { timeout: 120_000 });
      await analyse(page, at('/contact after sending'));
    }
  } catch (e) {
    note({ where: label, what: `audit step failed: ${e.message.split('\n')[0]}`, kind: 'error' });
  } finally {
    await browser.close();
  }
}

const engines = engineArg === 'both' ? ['webkit', 'chromium'] : [engineArg];
for (const engine of engines) for (const profile of Object.keys(PROFILES)) for (const size of SIZES) await run(engine, profile, size);
writeFileSync(path.join(OUT, `results-${engineArg}-${mode}.json`), JSON.stringify({ findings, timings }, null, 2));
const byKind = {};
for (const f of findings) byKind[f.kind] = (byKind[f.kind] ?? 0) + 1;
console.log(`\n${findings.length} findings: ${JSON.stringify(byKind)}`);
