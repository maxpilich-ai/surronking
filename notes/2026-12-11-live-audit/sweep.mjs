// Live audit, part 1 (owner, 2026-12-11): every public page of https://surronking.com at phone,
// tablet and computer sizes in Chromium, WebKit (Safari's engine) and Firefox, then slow 4G and 3G.
// READ-ONLY: only GETs and taps; never submits a form. The browser's visit reports (/api/visit)
// are answered locally with 204, so they never reach the site; page views still count on the server.
// One browser at a time (owner's rule 12).
//
//   PLAYWRIGHT_DIR=<folder> node notes/2026-12-11-live-audit/sweep.mjs <out folder> [sizes|throttled|all]
import { mkdirSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';

const pw = createRequire(path.join(process.env.PLAYWRIGHT_DIR, 'package.json'))('playwright');
const SITE = 'https://surronking.com';
const [OUT, mode = 'all'] = process.argv.slice(2);
mkdirSync(OUT, { recursive: true });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const PAGES = ['/', '/bikes/hyper-bee-2026', '/bikes/light-bee-x-2026', '/bikes/light-bee-x2-2026', '/bikes/ultra-bee-x-hp-2026',
  '/compare', '/shipping', '/returns', '/help', '/about', '/contact', '/privacy', '/terms', '/no-such-page'];
const SIZES = [
  { name: 'phone-320', width: 320, height: 568, touch: true },
  { name: 'phone-375', width: 375, height: 667, touch: true },
  { name: 'phone-390', width: 390, height: 844, touch: true },
  { name: 'phone-430', width: 430, height: 932, touch: true },
  { name: 'tablet-768', width: 768, height: 1024, touch: true },
  { name: 'tablet-820', width: 820, height: 1180, touch: true },
  { name: 'tablet-1024', width: 1024, height: 1366, touch: true },
  { name: 'computer-1280', width: 1280, height: 800, touch: false },
  { name: 'computer-1440', width: 1440, height: 900, touch: false },
  { name: 'computer-1920', width: 1920, height: 1080, touch: false },
];
const ENGINES = process.env.ENGINES ? process.env.ENGINES.split(',') : ['chromium', 'webkit', 'firefox'];
const PROFILES = { 'slow-4g': { rttMs: 150, downKbps: 1600 }, '3g': { rttMs: 400, downKbps: 400 } };

const findings = [];
const log = [];
const note = (kind, where, detail) => { findings.push({ kind, where, detail }); };

// Runs in the page: what's wrong with the layout right now.
const INSPECT = `(() => {
  const vw = document.documentElement.clientWidth;
  const wide = [];
  if (document.documentElement.scrollWidth > vw + 1) {
    for (const el of document.querySelectorAll('body *')) {
      const r = el.getBoundingClientRect();
      if (r.width > 0 && (r.right > vw + 1 || r.left < -1) && getComputedStyle(el).position !== 'fixed' && !el.closest('.trap')) {
        wide.push((el.tagName.toLowerCase() + (el.id ? '#' + el.id : '') + (el.className && typeof el.className === 'string' ? '.' + el.className.trim().split(/\\s+/).join('.') : '')) + ' ' + Math.round(r.left) + '..' + Math.round(r.right));
        if (wide.length > 4) break;
      }
    }
  }
  const broken = [...document.images].filter((i) => i.complete && i.naturalWidth === 0 && i.getAttribute('src')).map((i) => i.currentSrc || i.src);
  const notLoaded = [...document.images].filter((i) => !i.complete).map((i) => i.currentSrc || i.src);
  // Text cut off: an element whose text is wider than its box without scrolling.
  const clipped = [...document.querySelectorAll('h1,h2,h3,p,a,button,dt,dd,li,label,span')].filter((el) => {
    const s = getComputedStyle(el);
    return el.scrollWidth > el.clientWidth + 2 && s.overflow !== 'visible' && s.overflowX !== 'auto' && el.clientWidth > 0;
  }).slice(0, 3).map((el) => el.tagName.toLowerCase() + ': ' + el.textContent.trim().slice(0, 40));
  // Tap targets under 24 px (WCAG 2.2 minimum), links inside running text excepted.
  const small = [...document.querySelectorAll('a,button,input,select,textarea,label.colour,summary')].filter((el) => {
    const r = el.getBoundingClientRect();
    if (r.width === 0 || r.height === 0 || el.closest('.trap') || el.type === 'hidden') return false;
    if (el.tagName === 'A' && el.closest('p,li,dd') && !el.className) return false;
    return r.height < 24 || r.width < 24;
  }).slice(0, 3).map((el) => el.tagName.toLowerCase() + ' "' + (el.textContent || el.getAttribute('aria-label') || '').trim().slice(0, 30) + '" ' + Math.round(el.getBoundingClientRect().width) + 'x' + Math.round(el.getBoundingClientRect().height));
  return { scrollWidth: document.documentElement.scrollWidth, vw, wide, broken, notLoaded, clipped, small, title: document.title };
})()`;

// Layout shifts (Chromium only has the API) and the largest paint.
const OBSERVE = `(() => {
  window.__cls = 0; window.__lcp = 0;
  try { new PerformanceObserver((l) => { for (const e of l.getEntries()) if (!e.hadRecentInput) window.__cls += e.value; }).observe({ type: 'layout-shift', buffered: true }); } catch {}
  try { new PerformanceObserver((l) => { for (const e of l.getEntries()) window.__lcp = e.startTime; }).observe({ type: 'largest-contentful-paint', buffered: true }); } catch {}
})()`;

async function newContext(browser, size, profile, engine) {
  const context = await browser.newContext({ viewport: { width: size.width, height: size.height }, hasTouch: size.touch, ...(engine !== 'firefox' && size.touch ? { isMobile: engine === 'chromium' } : {}) });
  await context.addInitScript(OBSERVE);
  await context.route('**/api/visit**', (route) => route.fulfill({ status: 204, body: '' }));
  if (profile && engine !== 'chromium') {
    // WebKit and Firefox can't throttle: hold each response back by round trip + size at the speed.
    await context.route('**/*', async (route) => {
      if (route.request().url().includes('/api/visit')) return route.fulfill({ status: 204, body: '' });
      const response = await route.fetch();
      const body = await response.body();
      await sleep(profile.rttMs + (body.length * 8) / profile.downKbps);
      // The body is already decoded: drop the compression headers, or the browser decodes twice.
      const headers = { ...response.headers() };
      delete headers['content-encoding']; delete headers['content-length'];
      await route.fulfill({ status: response.status(), headers, body });
    });
  }
  return context;
}

async function throttle(page, profile, engine) {
  if (!profile || engine !== 'chromium') return;
  const cdp = await page.context().newCDPSession(page);
  await cdp.send('Network.emulateNetworkConditions', { offline: false, latency: profile.rttMs, downloadThroughput: (profile.downKbps * 1024) / 8, uploadThroughput: (750 * 1024) / 8 });
}

async function visit(page, engine, size, p, profileName) {
  const where = `${engine} ${size.name}${profileName ? ' ' + profileName : ''} ${p}`;
  const errors = [];
  const bad = [];
  const onConsole = (m) => { if (m.type() === 'error' || m.type() === 'warning') errors.push(`${m.type()}: ${m.text().slice(0, 160)}`); };
  const onError = (e) => errors.push(`pageerror: ${e.message.slice(0, 160)}`);
  const onResponse = (r) => { if (r.status() >= 400 && !(p === '/no-such-page' && r.url().endsWith(p))) bad.push(`${r.status()} ${r.url()}`); };
  const onFailed = (r) => { if (!r.url().includes('/api/visit')) bad.push(`failed ${r.failure()?.errorText} ${r.url()}`); };
  page.on('console', onConsole); page.on('pageerror', onError); page.on('response', onResponse); page.on('requestfailed', onFailed);
  const started = Date.now();
  let status = 0;
  try {
    const r = await page.goto(SITE + p, { waitUntil: 'load', timeout: 90_000 });
    status = r?.status() ?? 0;
  } catch (e) { note('load-failed', where, e.message.slice(0, 160)); }
  const loadMs = Date.now() - started;
  // Scroll through the page so lazy images load, then back to the top.
  await page.evaluate(async () => { for (let y = 0; y < document.body.scrollHeight; y += innerHeight * 0.8) { scrollTo(0, y); await new Promise((r) => setTimeout(r, 60)); } scrollTo(0, 0); }).catch(() => {});
  await sleep(profileName ? 1500 : 400);
  const info = await page.evaluate(INSPECT).catch((e) => ({ error: e.message }));
  const perf = await page.evaluate('({ cls: window.__cls, lcp: window.__lcp })').catch(() => ({}));
  page.off('console', onConsole); page.off('pageerror', onError); page.off('response', onResponse); page.off('requestfailed', onFailed);
  const expected = p === '/no-such-page' ? 404 : 200;
  if (status !== expected) note('status', where, `${status}, expected ${expected}`);
  if (info.wide?.length) note('wider-than-screen', where, `page ${info.scrollWidth}px on a ${info.vw}px screen: ${info.wide.join('; ')}`);
  if (info.broken?.length) note('broken-image', where, info.broken.join(' '));
  if (info.notLoaded?.length) note('image-not-loaded', where, info.notLoaded.join(' '));
  if (info.clipped?.length) note('text-cut-off', where, info.clipped.join('; '));
  if (info.small?.length) note('small-tap-target', where, info.small.join('; '));
  if (errors.length) note('console', where, [...new Set(errors)].join(' | '));
  if (bad.length) note('failed-request', where, [...new Set(bad)].join(' | '));
  if (perf.cls > 0.1) note('layout-shift', where, `CLS ${perf.cls.toFixed(3)}`);
  log.push({ where, status, loadMs, lcp: Math.round(perf.lcp || 0), cls: perf.cls ?? null });
  return info;
}

// Tap every colour on a bike page; the photo spot must never be empty (sampled every 30 ms for 3 s).
async function colourTaps(page, engine, size, profileName) {
  const where = `${engine} ${size.name}${profileName ? ' ' + profileName : ''} colour taps`;
  const labels = page.locator('label.colour');
  const n = await labels.count();
  for (let i = n - 1; i >= 0; i--) {
    await labels.nth(i).scrollIntoViewIfNeeded();
    const t0 = Date.now();
    await labels.nth(i).click();
    let blank = 0, firstOk = null;
    while (Date.now() - t0 < 3000) {
      const s = await page.evaluate(() => {
        const shot = [...document.querySelectorAll('.gallery .shot')].find((el) => getComputedStyle(el).visibility === 'visible');
        const img = shot?.querySelector('img');
        return { visible: !!shot, painted: !img || (img.complete && img.naturalWidth > 0) };
      });
      if (!s.visible || !s.painted) blank++;
      else if (firstOk === null) firstOk = Date.now() - t0;
      await sleep(30);
    }
    if (blank) note('blank-photo', where, `colour ${i + 1}: photo spot empty in ${blank} of ~100 samples`);
  }
  // The bottom button leads to the sign-up box.
  const label = await page.locator('.buy-bar .button-main').innerText({ timeout: 60_000 });
  await page.locator('.buy-bar .button-main').click();
  await sleep(profileName ? 1200 : 600);
  const ok = await page.locator('#notify-email').isVisible();
  const inView = await page.locator('#notify').evaluate((el) => { const b = el.getBoundingClientRect(); return b.top >= 0 && b.top < innerHeight; });
  if (label !== 'Get notified when ordering opens' || !ok || !inView) note('notify-button', where, `label "${label}", field visible ${ok}, box on screen ${inView}`);
}

const shots = new Set(['/', '/bikes/ultra-bee-x-hp-2026', '/compare', '/help']);
for (const engine of ENGINES) {
  const browser = await pw[engine].launch();
  try {
    if (mode !== 'throttled') {
      for (const size of SIZES) {
        const context = await newContext(browser, size, null, engine);
        const page = await context.newPage();
        for (const p of PAGES) {
          await visit(page, engine, size, p);
          if (shots.has(p) && ['phone-320', 'tablet-768', 'computer-1440'].includes(size.name)) {
            await page.screenshot({ path: path.join(OUT, `${engine}-${size.name}${p.replace(/\W+/g, '-')}.png`), fullPage: true });
          }
        }
        try {
          await page.goto(`${SITE}/bikes/hyper-bee-2026`, { waitUntil: 'load' });
          await colourTaps(page, engine, size, null);
        } catch (e) {
          note('tap-check-failed', `${engine} ${size.name} colour taps`, e.message.split('\n')[0].slice(0, 200));
        }
        await context.close();
        console.log(`${engine} ${size.name}: done (${findings.length} findings so far)`);
      }
    }
    if (mode !== 'sizes') {
      for (const [profileName, profile] of Object.entries(PROFILES)) {
        const size = SIZES[2];
        const context = await newContext(browser, size, profile, engine);
        const page = await context.newPage();
        await throttle(page, profile, engine);
        for (const p of PAGES) await visit(page, engine, size, p, profileName);
        try {
          await page.goto(`${SITE}/bikes/ultra-bee-x-hp-2026`, { waitUntil: 'load', timeout: 90_000 });
          await colourTaps(page, engine, size, profileName);
        } catch (e) {
          note('tap-check-failed', `${engine} ${profileName} colour taps`, e.message.split('\n')[0].slice(0, 200));
          await page.screenshot({ path: path.join(OUT, `${engine}-${profileName}-tap-failed.png`) }).catch(() => {});
        }
        await context.close();
        console.log(`${engine} ${profileName}: done (${findings.length} findings so far)`);
      }
    }
  } finally {
    await browser.close();
  }
}
writeFileSync(path.join(OUT, 'sweep-findings.json'), JSON.stringify(findings, null, 2));
writeFileSync(path.join(OUT, 'sweep-log.json'), JSON.stringify(log, null, 2));
const byKind = {};
for (const f of findings) (byKind[f.kind] ??= []).push(f);
console.log(`\n${log.length} page loads, ${findings.length} findings`);
for (const [k, list] of Object.entries(byKind)) {
  console.log(`\n== ${k} (${list.length})`);
  const seen = new Map();
  for (const f of list) { const key = f.detail.replace(/\d+(\.\d+)?/g, '#'); if (!seen.has(key)) seen.set(key, []); seen.get(key).push(f.where); }
  for (const [d, wheres] of seen) console.log(`  ${wheres.length}x  ${wheres.slice(0, 4).join(', ')}${wheres.length > 4 ? ', ...' : ''}\n       ${list.find((f) => f.detail.replace(/\d+(\.\d+)?/g, '#') === d).detail.slice(0, 400)}`);
}
const slow = log.filter((l) => /3g|4g/.test(l.where)).sort((a, b) => b.loadMs - a.loadMs).slice(0, 8);
console.log('\nSlowest throttled loads:'); for (const l of slow) console.log(`  ${l.where}: ${l.loadMs} ms${l.lcp ? `, LCP ${l.lcp} ms` : ''}`);
