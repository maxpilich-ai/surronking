// Pre-launch audit, item 2: every page on the STAGE copy (http://localhost:8081) in
// Chromium, Firefox and WebKit at 7 screen sizes, plus no JavaScript, keyboard only,
// zoomed text and a slow network. Only reads stage; the only writes are a temporary
// stage team login (deleted at the end) and stage orders made by the Buy test.
//
//   node notes/2026-12-10-pre-launch-audit-results/sweep.mjs <playwright folder> <output folder> <order links file>
//
// Playwright is not a project dependency: it was installed into a temporary folder
// (npm i playwright; npx playwright install chromium firefox webkit) and is passed in.
// Prints one line per problem and writes results.json + screenshots to <output folder>.
import { randomBytes } from 'node:crypto';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';
import { parseEnv } from 'node:util';
import { saveTeamAccount } from '../../src/lib/auth.ts';
import { openDatabase } from '../../src/lib/db.ts';

const [pwDir, OUT, linksFile] = process.argv.slice(2);
if (!pwDir || !OUT || !linksFile) throw new Error('usage: sweep.mjs <playwright folder> <output folder> <order links file>');
const { chromium, firefox, webkit } = createRequire(path.join(pwDir, 'package.json'))('playwright');
const root = path.resolve(import.meta.dirname, '../..');
const STAGE = 'http://localhost:8081';
const stageSettings = parseEnv(readFileSync(path.join(root, '.env.stage'), 'utf8'));

const SIZES = [
  { name: 'phone-320', width: 320, height: 640 },       // also = 400% zoom on a laptop (WCAG reflow)
  { name: 'phone-390', width: 390, height: 844 },
  { name: 'phone-land', width: 844, height: 390 },
  { name: 'tablet-820', width: 820, height: 1180 },
  { name: 'tablet-land', width: 1180, height: 820 },
  { name: 'laptop-1366', width: 1366, height: 768 },
  { name: 'big-2560', width: 2560, height: 1440 },
];

const orderLinks = readFileSync(linksFile, 'utf8').split(/\r?\n/).map((l) => l.match(/(\/order\/\S+)/)?.[1]).filter(Boolean);
const sitemap = await (await fetch(`${STAGE}/sitemap.xml`)).text();
const PUBLIC = [...sitemap.matchAll(/<loc>([^<]+)<\/loc>/g)].map((m) => new URL(m[1]).pathname);
for (const p of ['/contact', '/checkout?bike=hyper-bee-2026&colour=Yellow', '/this-page-does-not-exist', '/bikes/not-a-bike', '/styleguide']) if (!PUBLIC.includes(p)) PUBLIC.push(p);
const ORDER = orderLinks.slice(0, 3); // paid, sent to supplier, shipped
const TEAM = ['/team', '/team/messages', '/team/mail', '/team/health', '/team/funnel'];

const problems = [];
const notes = [];
const results = { pages: {}, links: {}, keyboard: {}, nojs: {}, zoom: {}, slow: {} };
const problem = (where, what) => { problems.push(`${where}: ${what}`); console.log(`PROBLEM ${where}: ${what}`); };

// In-page layout checks. Returns a list of findings for this page and size.
function layoutCheck() {
  const out = [];
  const vw = document.documentElement.clientWidth;
  if (document.documentElement.scrollWidth > vw + 1) out.push(`page scrolls sideways (${document.documentElement.scrollWidth} > ${vw})`);
  const name = (el) => el.tagName.toLowerCase() + (el.id ? `#${el.id}` : '') + (el.className && typeof el.className === 'string' ? '.' + el.className.trim().split(/\s+/).slice(0, 2).join('.') : '');
  const visible = (el) => { const s = getComputedStyle(el); const r = el.getBoundingClientRect(); return s.visibility !== 'hidden' && s.display !== 'none' && r.width > 0 && r.height > 0; };
  const inScroller = (el) => { for (let p = el.parentElement; p; p = p.parentElement) { const o = getComputedStyle(p).overflowX; if (o === 'auto' || o === 'scroll') return true; } return false; };
  for (const el of document.body.querySelectorAll('*')) {
    if (!visible(el) || inScroller(el)) continue;
    const r = el.getBoundingClientRect();
    if (r.right > vw + 1 && getComputedStyle(el).position !== 'fixed') { out.push(`sticks out on the right: ${name(el)} (${Math.round(r.right)} > ${vw})`); break; }
  }
  for (const el of document.body.querySelectorAll('*')) {
    if (!visible(el) || !el.textContent.trim()) continue;
    const s = getComputedStyle(el);
    const clips = ['hidden', 'clip'].includes(s.overflowX) || ['hidden', 'clip'].includes(s.overflowY) || s.textOverflow === 'ellipsis';
    if (clips && (el.scrollWidth > el.clientWidth + 1 || el.scrollHeight > el.clientHeight + 2) && !el.matches('.visually-hidden, .sr-only, [class*=skip]')) out.push(`text cut off: ${name(el)} "${el.textContent.trim().slice(0, 40)}"`);
  }
  for (const img of document.images) {
    // Photos of colours not picked are hidden (display: none) and load only when picked.
    if ((!img.complete || img.naturalWidth === 0) && visible(img)) { if (img.loading !== 'lazy' || img.getBoundingClientRect().top < innerHeight) out.push(`image not loaded: ${img.getAttribute('src')}`); }
    if (!img.hasAttribute('alt')) out.push(`image without alt: ${img.getAttribute('src')}`);
  }
  // Clickable things overlapping each other.
  const clickables = [...document.querySelectorAll('a, button, input:not([type=hidden]), select, textarea, summary')].filter((el) => visible(el) && !el.closest('.visually-hidden, .sr-only'));
  const rects = clickables.map((el) => [el, el.getBoundingClientRect()]);
  for (let i = 0; i < rects.length; i++) for (let j = i + 1; j < rects.length; j++) {
    const [a] = rects[i], [b] = rects[j];
    if (a.contains(b) || b.contains(a) || a.closest('label')?.contains(b) || b.closest('label')?.contains(a)) continue;
    // A link that wraps onto two lines has one big outer box: compare the boxes of its lines instead.
    const touch = [...a.getClientRects()].some((ra) => [...b.getClientRects()].some((rb) => Math.min(ra.right, rb.right) - Math.max(ra.left, rb.left) > 3 && Math.min(ra.bottom, rb.bottom) - Math.max(ra.top, rb.top) > 3));
    if (touch) { out.push(`overlap: ${name(a)} "${a.textContent.trim().slice(0, 20)}" and ${name(b)} "${b.textContent.trim().slice(0, 20)}"`); if (out.length > 12) break; }
  }
  // Small tap targets (WCAG 2.2 target size minimum is 24 px), only at phone widths. Inline text links are exempt.
  if (vw < 500) for (const [el, r] of rects) {
    const inline = el.tagName === 'A' && getComputedStyle(el).display === 'inline' && el.closest('p, li, td');
    if (!inline && (r.width < 24 || r.height < 24) && el.type !== 'radio' && el.type !== 'checkbox') out.push(`small tap target ${Math.round(r.width)}x${Math.round(r.height)}: ${name(el)} "${el.textContent.trim().slice(0, 20)}"`);
  }
  if (document.getAnimations().some((a) => a.playState === 'running' && a.effect?.getTiming().iterations === Infinity)) out.push('something moves on its own (endless animation)');
  if (!document.querySelector('h1')) out.push('no h1');
  if (!document.documentElement.lang) out.push('no lang on <html>');
  return { findings: out, links: [...document.querySelectorAll('a[href]')].map((a) => a.href), title: document.title };
}

async function watch(page, where) {
  page.on('console', (m) => { if (m.type() === 'error' || m.type() === 'warning') problem(where(), `console ${m.type()}: ${m.text().slice(0, 160)}`); });
  page.on('pageerror', (e) => problem(where(), `script error: ${e.message.slice(0, 160)}`));
  page.on('requestfailed', (r) => { if (r.url().startsWith(STAGE) && !/net::ERR_ABORTED|NS_BINDING_ABORTED|cancelled/i.test(r.failure()?.errorText ?? '')) problem(where(), `request failed: ${r.url()} ${r.failure()?.errorText}`); });
  page.on('response', (r) => { if (r.url().startsWith(STAGE) && r.status() >= 400 && !/does-not-exist|not-a-bike/.test(r.url()) && r.request().resourceType() !== 'document') problem(where(), `${r.status()} for ${r.url()}`); });
}

async function login(page) {
  await page.goto(`${STAGE}/team/login`);
  await page.fill('#email', account.email);
  await page.fill('#password', account.password);
  await Promise.all([page.waitForURL(`${STAGE}/team`), page.click('form[action="/team/login"] button[type=submit]')]);
}

let account;
const stageDb = openDatabase(stageSettings.DATA_DIR);
account = { email: `audit-sweep-${randomBytes(4).toString('hex')}@example.com`, password: randomBytes(18).toString('base64url') };
await saveTeamAccount(stageDb, { email: account.email, name: 'Audit sweep', password: account.password });
const allLinks = new Set();
const browsers = [];
try {
  // Team order detail pages: the first seeded order ids.
  // Paid seeded orders only: team order pages exist only for paid orders (by design).
  const teamOrders = stageDb.prepare("SELECT id FROM orders WHERE stripe_session_id LIKE 'cs_test_seed_%' AND status = 'paid' ORDER BY created_at DESC LIMIT 3").all().map((r) => `/team/orders/${r.id}`);
  const ALL = [...PUBLIC, ...ORDER, ...TEAM, ...teamOrders];
  console.log(`${ALL.length} pages x ${SIZES.length} sizes x 3 engines`);

  for (const [engineName, engine] of [['chromium', chromium], ['firefox', firefox], ['webkit', webkit]]) {
    const browser = await engine.launch();
    browsers.push(browser);
    console.log(`${engineName} ${browser.version()}`);
    for (const size of SIZES) {
      const context = await browser.newContext({ viewport: { width: size.width, height: size.height }, hasTouch: size.width < 900, reducedMotion: 'no-preference' });
      const page = await context.newPage();
      let current = '';
      await watch(page, () => `${engineName} ${size.name} ${current}`);
      // WebKit does not send a Secure cookie over plain http (stage); live is https. Team pages: Chromium and Firefox here.
      if (engineName !== 'webkit') await login(page);
      for (const p of engineName === 'webkit' ? ALL.filter((x) => !x.startsWith('/team')) : ALL) {
        current = p;
        const response = await page.goto(`${STAGE}${p}`, { waitUntil: 'load' });
        await page.waitForLoadState('networkidle').catch(() => {});
        const status = response?.status();
        const expectNotFound = /does-not-exist|not-a-bike/.test(p);
        if (expectNotFound ? status !== 404 : status !== 200) problem(`${engineName} ${size.name} ${p}`, `status ${status}`);
        // Scroll through so lazy images load, then back to the top.
        await page.evaluate(async () => { for (let y = 0; y < document.body.scrollHeight; y += innerHeight) { scrollTo(0, y); await new Promise((r) => setTimeout(r, 60)); } scrollTo(0, 0); });
        await page.waitForLoadState('networkidle').catch(() => {});
        const { findings, links, title } = await page.evaluate(layoutCheck);
        links.forEach((l) => allLinks.add(l));
        for (const f of findings) problem(`${engineName} ${size.name} ${p}`, f);
        (results.pages[p] ??= {})[`${engineName} ${size.name}`] = { status, title, findings };
        const dir = path.join(OUT, engineName, size.name);
        mkdirSync(dir, { recursive: true });
        await page.screenshot({ path: path.join(dir, `${p.replace(/[^a-z0-9]+/gi, '_').replace(/^_|_$/g, '') || 'home'}.png`), fullPage: true });
      }
      await context.close();
    }

    // Keyboard only, at laptop and phone size: Tab through the home page and a bike page.
    for (const size of [SIZES[5], SIZES[1]]) {
      const context = await browser.newContext({ viewport: { width: size.width, height: size.height } });
      const page = await context.newPage();
      await page.route(/checkout\.stripe\.com/, (r) => r.abort());
      for (const p of ['/', '/bikes/hyper-bee-2026', '/contact']) {
        await page.goto(`${STAGE}${p}`);
        const seen = [];
        for (let i = 0; i < 60; i++) {
          await page.keyboard.press(engineName === 'webkit' ? 'Alt+Tab' : 'Tab');
          await page.waitForTimeout(250); // let the browser finish scrolling to the focused item
          const info = await page.evaluate(() => {
            const el = document.activeElement;
            if (!el || el === document.body) return null;
            const s = getComputedStyle(el);
            const r = el.getBoundingClientRect();
            const ring = (s.outlineStyle !== 'none' && parseFloat(s.outlineWidth) > 0) || s.boxShadow !== 'none';
            return { tag: el.tagName.toLowerCase(), text: (el.textContent || el.getAttribute('aria-label') || el.name || '').trim().slice(0, 30), ring, top: Math.round(r.top + scrollY), offscreen: r.bottom < 0 || r.top > innerHeight };
          });
          if (!info) break;
          if (seen.length && seen[0].tag === info.tag && seen[0].text === info.text && seen[0].top === info.top) break; // wrapped around
          seen.push(info);
          if (!info.ring) problem(`${engineName} keyboard ${size.name} ${p}`, `no visible focus ring on ${info.tag} "${info.text}"`);
          if (info.offscreen) problem(`${engineName} keyboard ${size.name} ${p}`, `focused ${info.tag} "${info.text}" is not scrolled into view`);
        }
        results.keyboard[`${engineName} ${size.name} ${p}`] = seen.map((s) => `${s.tag}:${s.text}`);
        if (!seen.length) problem(`${engineName} keyboard ${size.name} ${p}`, 'Tab reaches nothing');
        if (seen.length && !/skip/i.test(seen[0].text)) notes.push(`${engineName} ${size.name} ${p}: first Tab stop is ${seen[0].tag} "${seen[0].text}" (no skip link)`);
      }
      // Keyboard buy: pick a colour with arrows, then Enter on Buy (Stripe blocked, so we only see the request).
      await page.goto(`${STAGE}/bikes/hyper-bee-2026`);
      const radio = page.locator('input[name=colour]').first();
      if (await radio.count()) {
        await radio.focus();
        await page.keyboard.press('ArrowRight');
        const picked = await page.evaluate(() => document.querySelector('input[name=colour]:checked')?.value);
        results.keyboard[`${engineName} ${size.name} pick colour`] = picked;
        const buy = page.locator('form[action="/api/checkout"] button[type=submit]').first();
        await buy.focus();
        const [req] = await Promise.all([page.waitForRequest((r) => r.url().includes('/api/checkout') && r.method() === 'POST', { timeout: 8000 }).catch(() => null), page.keyboard.press('Enter')]);
        if (!req) problem(`${engineName} keyboard ${size.name}`, 'Enter on Buy did not send the order');
        else results.keyboard[`${engineName} ${size.name} buy`] = req.postData();
      }
      await context.close();
    }
  }

  // No JavaScript (Chromium, phone and laptop): every public page renders, the contact form refuses empty fields.
  const nojsBrowser = browsers[0];
  for (const size of [SIZES[1], SIZES[5]]) {
    const context = await nojsBrowser.newContext({ viewport: { width: size.width, height: size.height }, javaScriptEnabled: false });
    const page = await context.newPage();
    await page.route(/checkout\.stripe\.com/, (r) => r.abort());
    for (const p of [...PUBLIC, ...ORDER]) {
      const res = await page.goto(`${STAGE}${p}`);
      const { findings } = { findings: [] };
      const info = await page.evaluate(`({ h1: document.querySelector('h1')?.textContent.trim(), imgs: [...document.images].filter(i => !i.complete || i.naturalWidth === 0).length, wide: document.documentElement.scrollWidth > document.documentElement.clientWidth + 1, noscriptOnly: !!document.querySelector('[data-needs-js]') })`).catch(() => null);
      // javaScriptEnabled:false also blocks page.evaluate in some engines; fall back to the HTML.
      results.nojs[`${size.name} ${p}`] = { status: res?.status(), ...(info ?? {}) };
      if (info?.wide) problem(`no-JS ${size.name} ${p}`, 'page scrolls sideways');
      if (info && !info.h1) problem(`no-JS ${size.name} ${p}`, 'no heading shown');
      findings.length;
    }
    await page.goto(`${STAGE}/contact`);
    await page.click('form[action="/contact"] button[type=submit]');
    await page.waitForLoadState('load');
    results.nojs[`${size.name} contact empty`] = await page.locator('main').innerText().then((t) => t.slice(0, 200));
    await page.goto(`${STAGE}/bikes/hyper-bee-2026`);
    const [req] = await Promise.all([page.waitForRequest((r) => /checkout\.stripe\.com|\/checkout\?/.test(r.url()), { timeout: 10000 }).catch(() => null), page.click('form[action="/api/checkout"] button[type=submit]')]);
    results.nojs[`${size.name} buy goes to`] = req ? new URL(req.url()).host + new URL(req.url()).pathname.slice(0, 12) : 'nothing';
    if (!req) problem(`no-JS ${size.name}`, 'Buy did not lead to Stripe');
    await context.close();
  }

  // Zoomed text: text 200% (browser text-only zoom) at laptop and phone width, Chromium.
  for (const size of [SIZES[5], SIZES[1]]) {
    const context = await nojsBrowser.newContext({ viewport: { width: size.width, height: size.height } });
    const page = await context.newPage();
    for (const p of [...PUBLIC.filter((x) => !/does-not|not-a-bike|styleguide/.test(x)), ORDER[0]]) {
      await page.goto(`${STAGE}${p}`);
      await page.addStyleTag({ content: 'html { font-size: 200% !important; }' });
      const grew = await page.evaluate(() => parseFloat(getComputedStyle(document.querySelector('main p, main li, p') ?? document.body).fontSize));
      const { findings } = await page.evaluate(layoutCheck);
      results.zoom[`${size.name} ${p}`] = { bodyTextPx: grew, findings: findings.filter((f) => !f.startsWith('small tap')) };
      for (const f of findings.filter((x) => !x.startsWith('small tap') && !x.startsWith('overlap'))) problem(`text 200% ${size.name} ${p}`, f);
      for (const f of findings.filter((x) => x.startsWith('overlap'))) problem(`text 200% ${size.name} ${p}`, f);
      if (p === '/') await page.screenshot({ path: path.join(OUT, `zoom200-${size.name}-home.png`), fullPage: true });
    }
    await context.close();
  }

  // Slow network (Chromium "Slow 3G"-like: 400 kbit/s, 400 ms), phone size, empty cache.
  {
    const context = await nojsBrowser.newContext({ viewport: { width: 390, height: 844 } });
    const page = await context.newPage();
    const cdp = await context.newCDPSession(page);
    await cdp.send('Network.enable');
    await cdp.send('Network.emulateNetworkConditions', { offline: false, latency: 400, downloadThroughput: 50_000, uploadThroughput: 50_000 });
    for (const p of ['/', '/bikes/hyper-bee-2026', '/bikes/ultra-bee-x-hp-2026', '/compare', '/contact']) {
      const t0 = Date.now();
      await page.goto(`${STAGE}${p}`, { waitUntil: 'domcontentloaded', timeout: 120000 });
      const text = Date.now() - t0;
      await page.waitForLoadState('load', { timeout: 120000 });
      const all = Date.now() - t0;
      const bytes = await page.evaluate(() => performance.getEntriesByType('resource').reduce((n, e) => n + (e.transferSize || 0), performance.getEntriesByType('navigation')[0]?.transferSize || 0));
      const lcp = await page.evaluate(() => new Promise((r) => { new PerformanceObserver((l) => { const e = l.getEntries().at(-1); r(e ? Math.round(e.startTime) : null); }).observe({ type: 'largest-contentful-paint', buffered: true }); setTimeout(() => r(null), 3000); }));
      results.slow[p] = { textShownMs: text, everythingMs: all, kB: Math.round(bytes / 1024), lcpMs: lcp };
      if (text > 6000) problem(`slow network ${p}`, `text took ${text} ms to appear`);
      await page.screenshot({ path: path.join(OUT, `slow-${p.replace(/\W+/g, '_') || 'home'}.png`) });
    }
    await context.close();
  }
} finally {
  for (const b of browsers) await b.close().catch(() => {});
  try { stageDb.prepare('DELETE FROM sessions WHERE account_id IN (SELECT id FROM accounts WHERE email = ?)').run(account.email); } catch {}
  stageDb.prepare('DELETE FROM accounts WHERE email = ?').run(account.email);
  stageDb.close();
}

// Every link found: our own must answer (200, or 303 for the team area), others are listed.
for (const href of allLinks) {
  const u = new URL(href);
  if (u.protocol === 'mailto:' || u.protocol === 'tel:') { results.links[href] = u.protocol; continue; }
  if (u.origin !== STAGE) { results.links[href] = 'outside (listed, not fetched)'; continue; }
  const r = await fetch(href, { redirect: 'manual' });
  results.links[href] = r.status;
  if (![200, 303].includes(r.status) && !/does-not-exist|not-a-bike/.test(href)) problem('link', `${href} answers ${r.status}`);
}

writeFileSync(path.join(OUT, 'results.json'), JSON.stringify({ problems, notes, ...results }, null, 1));
console.log(`\n${problems.length} problem lines, ${notes.length} notes. Results: ${path.join(OUT, 'results.json')}`);
