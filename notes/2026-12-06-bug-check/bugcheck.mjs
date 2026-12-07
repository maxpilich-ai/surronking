// Full bug check of both sites in headless Edge at 11 screen sizes.
//
// For every page and size it checks: sideways scrolling, content beyond the
// screen, cut-off text, overlapping text/images, broken images, links (local
// files load, #anchors exist), that every onclick calls a function that
// exists, console errors and failed requests. On the home pages it also
// clicks every colour (photo and alt text must match products.ts), checks
// every fact on each bike card against products.ts, checks each BUY NOW
// link, adds each bike to the cart and checks the checkout link, opens and
// closes every FAQ answer, policy pop-up, the cart and the phone menu, and
// checks that scrolling is unlocked afterwards. Full-page screenshots are
// saved to <out>/shots/ (git-ignored: they show contact details).
//
// Safety: Stripe, FormSubmit and Google are blocked; window.open only
// records the address; form submits are cancelled; no form is filled in,
// no submit/newsletter button is pressed, nothing is paid.
//
// Usage: node bugcheck.mjs <old-site base URL> <new-site base URL> <out folder> [size names...]
//   e.g. node bugcheck.mjs http://127.0.0.1:8095 http://127.0.0.1:8081 notes/2026-12-06-bug-check
// Windows only as written (Edge path); a one-off checking script, not app code.
import { spawn } from 'node:child_process';
import { mkdtempSync, mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';

const [oldBase, newBase, outDir, ...onlySizes] = process.argv.slice(2);
const { products } = await import('../../src/data/products.ts');
const policies = await import('../../src/data/policies.ts');
const shotsDir = path.join(outDir, 'shots');
mkdirSync(shotsDir, { recursive: true });

const SIZES = [
  { name: '320', width: 320, height: 568, touch: true },
  { name: '390', width: 390, height: 844, touch: true },
  { name: '430', width: 430, height: 932, touch: true },
  { name: '768x1024', width: 768, height: 1024, touch: true },
  { name: '1024x768', width: 1024, height: 768, touch: true },
  { name: '1024x1366', width: 1024, height: 1366, touch: true },
  { name: '1280', width: 1280, height: 800, touch: false },
  { name: '1440', width: 1440, height: 900, touch: false },
  { name: '1920', width: 1920, height: 1080, touch: false },
  { name: '2560', width: 2560, height: 1440, touch: false },
  { name: '3840', width: 3840, height: 2160, touch: false },
].filter((s) => !onlySizes.length || onlySizes.includes(s.name));

const PAGES = [
  { site: 'old', url: oldBase + '/', kind: 'old-home' },
  { site: 'old', url: oldBase + '/blog.html', kind: 'blog' },
  { site: 'old', url: oldBase + '/404.html', kind: 'plain' },
  { site: 'new', url: newBase + '/', kind: 'new-home' },
];

const EDGE = 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe';
const profile = mkdtempSync(path.join(tmpdir(), 'edge-bugcheck-'));
const edge = spawn(EDGE, ['--headless=new', '--remote-debugging-port=9222', `--user-data-dir=${profile}`, '--no-first-run', '--mute-audio', '--hide-scrollbars', 'about:blank'], { stdio: 'ignore' });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// Contact details must not end up in the committed report. Only the public address hello@surronking.com is kept.
const redact = (s) => String(s)
  .replace(/[\w.+-]+@[\w-]+\.[\w.]+/g, (m) => (m === 'hello@surronking.com' ? m : '[email]'))
  .replace(/(?<![\w-])(?:\+?1[\s.-]?)?\(?\d{3}\)?[\s.-]?\d{3}[\s.-]?\d{4}(?![\w-])/g, '[phone]');

const SAFE = `
  window.__opened = [];
  window.open = (u) => { window.__opened.push(String(u)); return null; };
  document.addEventListener('submit', (e) => { e.preventDefault(); e.stopImmediatePropagation(); window.__blockedSubmit = (window.__blockedSubmit || 0) + 1; }, true);
  HTMLFormElement.prototype.submit = function () { window.__blockedSubmit = (window.__blockedSubmit || 0) + 1; };
`;

let ws, id = 0, events = [];
const requestUrls = new Map();
const waiting = new Map();
async function connect() {
  let t;
  for (let i = 0; i < 60 && !t; i++) { try { t = (await (await fetch('http://127.0.0.1:9222/json/list')).json()).find((x) => x.type === 'page'); } catch { await sleep(250); } }
  ws = new WebSocket(t.webSocketDebuggerUrl);
  await new Promise((r) => ws.addEventListener('open', r));
  ws.addEventListener('message', (e) => {
    const m = JSON.parse(e.data);
    if (m.id && waiting.has(m.id)) { waiting.get(m.id)(m); waiting.delete(m.id); }
    if (m.method === 'Network.requestWillBeSent') requestUrls.set(m.params.requestId, m.params.request.url);
    if (m.method) events.push(m);
  });
}
const send = (method, params = {}) => new Promise((r) => { const n = ++id; waiting.set(n, r); ws.send(JSON.stringify({ id: n, method, params })); });
const js = async (expr) => {
  const r = await send('Runtime.evaluate', { expression: expr, awaitPromise: true, returnByValue: true });
  if (r.result?.exceptionDetails) throw new Error('in page: ' + (r.result.exceptionDetails.exception?.description ?? r.result.exceptionDetails.text).split('\n')[0]);
  return r.result?.result?.value;
};

function problemsFrom(evts) {
  const out = [];
  for (const m of evts) {
    if (m.method === 'Runtime.exceptionThrown') out.push('JS error: ' + (m.params.exceptionDetails.exception?.description ?? m.params.exceptionDetails.text).split('\n')[0]);
    if (m.method === 'Runtime.consoleAPICalled' && m.params.type === 'error') out.push('console.error: ' + m.params.args.map((a) => a.value ?? a.description).join(' ').slice(0, 200));
    if (m.method === 'Log.entryAdded' && m.params.entry.level === 'error' && !/ERR_BLOCKED_BY_CLIENT/.test(m.params.entry.text)) out.push('console: ' + m.params.entry.text.slice(0, 200) + (m.params.entry.url ? ' ' + m.params.entry.url : ''));
    if (m.method === 'Network.responseReceived' && m.params.response.status >= 400) out.push(`HTTP ${m.params.response.status}: ${m.params.response.url}`);
    if (m.method === 'Network.loadingFailed' && !m.params.blockedReason && !/BLOCKED/.test(m.params.errorText) && !m.params.canceled) out.push(`failed to load (${m.params.errorText}): ${m.params.type} ${requestUrls.get(m.params.requestId) ?? ''}`);
  }
  return [...new Set(out)];
}

async function load(url, size) {
  await send('Emulation.setDeviceMetricsOverride', { width: size.width, height: size.height, deviceScaleFactor: 1, mobile: size.touch });
  await send('Emulation.setTouchEmulationEnabled', { enabled: size.touch, maxTouchPoints: size.touch ? 5 : 0 });
  events = [];
  await send('Page.navigate', { url });
  for (let i = 0; i < 60 && !events.some((m) => m.method === 'Page.loadEventFired'); i++) await sleep(250);
  await sleep(800);
}

// ---- Generic in-page checks ----------------------------------------------
const LAYOUT = `(async () => {
  const W = innerWidth, H = innerHeight;
  // Scroll through so lazy images load and scroll-in animations finish.
  for (let y = 0; y < document.documentElement.scrollHeight; y += H * 0.7) { scrollTo(0, y); await new Promise((r) => setTimeout(r, 90)); }
  document.querySelectorAll('img[loading="lazy"]').forEach((i) => (i.loading = 'eager'));
  scrollTo(0, document.documentElement.scrollHeight); await new Promise((r) => setTimeout(r, 900)); scrollTo(0, 0); await new Promise((r) => setTimeout(r, 400));
  const name = (el) => el.id ? '#' + el.id : el.tagName.toLowerCase() + (typeof el.className === 'string' && el.className.trim() ? '.' + el.className.trim().split(/\\s+/).slice(0, 2).join('.') : '');
  const where = (el) => { const p = []; let e = el; for (let i = 0; e && e !== document.body && i < 3; i++, e = e.parentElement) p.unshift(name(e)); return p.join(' > '); };
  const shown = (el) => {
    for (let e = el; e; e = e.parentElement) { const s = getComputedStyle(e); if (s.display === 'none' || s.visibility === 'hidden' || parseFloat(s.opacity) < 0.05) return false; }
    if (el.closest('.sr-only, .visually-hidden')) return false; // for screen readers only, hidden on purpose
    const r = el.getBoundingClientRect(); if (r.width <= 0.5 || r.height <= 0.5) return false;
    // Fully hidden inside a box that clips its content (e.g. a closed FAQ answer).
    for (let e = el.parentElement; e && e !== document.body; e = e.parentElement) {
      const s = getComputedStyle(e);
      if (s.overflowX === 'visible' && s.overflowY === 'visible') continue;
      const c = e.getBoundingClientRect();
      if (Math.min(r.right, c.right) - Math.max(r.left, c.left) < 1 || Math.min(r.bottom, c.bottom) - Math.max(r.top, c.top) < 1) return false;
    }
    return true;
  };
  // Decoration: no text, picture or control inside (glows, shapes); allowed past the edge.
  const decoration = (el) => !el.textContent.trim() && !el.querySelector('img, video, button, input, select, textarea, a') && !['IMG', 'VIDEO', 'BUTTON', 'INPUT', 'SELECT', 'TEXTAREA', 'A'].includes(el.tagName);
  const fixedish = (el) => { for (let e = el; e && e !== document.documentElement; e = e.parentElement) { const p = getComputedStyle(e).position; if (p === 'fixed' || p === 'sticky') return true; } return false; };
  const clipper = (el) => { for (let e = el.parentElement; e && e !== document.body; e = e.parentElement) { const s = getComputedStyle(e); if (s.overflowX !== 'visible' || s.overflowY !== 'visible') return e; } return null; };
  const ownText = (el) => [...el.childNodes].some((n) => n.nodeType === 3 && n.textContent.trim().length > 0);
  const all = [...document.body.querySelectorAll('*')].filter((el) => !['SCRIPT', 'STYLE', 'NOSCRIPT', 'BR', 'svg', 'path', 'SOURCE'].includes(el.tagName));
  const vis = all.filter(shown);
  const absTop = (r) => r.top + scrollY;

  // 1. Sideways scrolling, and things beyond the screen edge (even when the page hides the scrollbar).
  const overflowPx = Math.max(document.documentElement.scrollWidth, document.body.scrollWidth) - W;
  const beyond = [];
  for (const el of vis) {
    if (fixedish(el) || decoration(el)) continue;
    const r = el.getBoundingClientRect();
    if (r.right <= W + 1 && r.left >= -1) continue;
    const c = clipper(el); if (c) { const cr = c.getBoundingClientRect(); if (cr.right <= W + 1 && cr.left >= -1) continue; }
    let p = el.parentElement, parentToo = false;
    while (p && p !== document.body) { const pr = p.getBoundingClientRect(); if (pr.right > W + 1 || pr.left < -1) { parentToo = true; break; } p = p.parentElement; }
    if (!parentToo) beyond.push(where(el) + ' (' + Math.round(r.left) + '..' + Math.round(r.right) + 'px)');
  }

  // 2. Cut-off text: text wider than a box that hides overflow, or text sticking out of a clipping box.
  const cut = [];
  for (const el of vis) {
    if (!ownText(el) || fixedish(el)) continue;
    const s = getComputedStyle(el);
    if ((s.overflowX === 'hidden' || s.overflowX === 'clip' || s.textOverflow === 'ellipsis') && el.scrollWidth > el.clientWidth + 2) { cut.push(where(el) + ' "' + el.textContent.trim().slice(0, 40) + '" (text ' + el.scrollWidth + 'px in a ' + el.clientWidth + 'px box)'); continue; }
    const c = clipper(el); if (!c) continue;
    const cs = getComputedStyle(c);
    if (['auto', 'scroll'].includes(cs.overflowX) || ['auto', 'scroll'].includes(cs.overflowY)) continue; // the visitor can scroll it
    if (c.closest('.marquee-section, .marquee')) continue; // moving banner, clipped on purpose
    if (c.getBoundingClientRect().height < 2) continue; // collapsed box (closed answer): hidden on purpose
    const r = el.getBoundingClientRect(), cr = c.getBoundingClientRect();
    const outX = Math.max(0, cr.left - r.left, r.right - cr.right), outY = Math.max(0, cr.top - r.top, r.bottom - cr.bottom);
    if (outX > 3 || outY > 3) cut.push(where(el) + ' "' + el.textContent.trim().slice(0, 40) + '" sticks out of ' + name(c) + ' by ' + Math.round(Math.max(outX, outY)) + 'px');
  }

  // 3. Overlaps between pieces of text, images and controls (not counting a box and what is inside it).
  const items = vis.filter((el) => !fixedish(el) && (ownText(el) || ['IMG', 'VIDEO', 'BUTTON', 'INPUT', 'SELECT', 'TEXTAREA'].includes(el.tagName)))
    .map((el) => ({ el, r: el.getBoundingClientRect() }));
  const overlaps = [];
  items.sort((a, b) => a.r.top - b.r.top);
  for (let i = 0; i < items.length; i++) {
    const a = items[i];
    for (let j = i + 1; j < items.length && items[j].r.top < a.r.bottom; j++) {
      const b = items[j];
      if (a.el.contains(b.el) || b.el.contains(a.el)) continue;
      const badge = (e) => /badge/.test(String(e.className)) && getComputedStyle(e).position === 'absolute';
      if ((badge(a.el) && b.el.tagName === 'IMG') || (badge(b.el) && a.el.tagName === 'IMG')) continue; // corner badge on a photo, by design
      const x = Math.min(a.r.right, b.r.right) - Math.max(a.r.left, b.r.left), y = Math.min(a.r.bottom, b.r.bottom) - Math.max(a.r.top, b.r.top);
      if (x <= 2 || y <= 2) continue;
      const small = Math.min(a.r.width * a.r.height, b.r.width * b.r.height);
      if (x * y < 0.2 * small || x * y < 40) continue;
      overlaps.push(where(a.el) + ' "' + (a.el.textContent || a.el.getAttribute('src') || '').trim().slice(0, 25) + '"  x  ' + where(b.el) + ' "' + (b.el.textContent || b.el.getAttribute('src') || '').trim().slice(0, 25) + '" at y=' + Math.round(absTop(a.r)));
    }
  }

  // 4. Broken images.
  const broken = [...document.images].filter((i) => i.getAttribute('src') && !/google|stripe|gstatic/.test(i.src) && !(i.complete && i.naturalWidth > 0)).map((i) => i.getAttribute('src'));

  // 5. Links.
  const links = [...document.querySelectorAll('a[href]')].map((a) => ({ href: a.getAttribute('href'), abs: a.href, text: (a.textContent || a.getAttribute('aria-label') || '').trim().replace(/\\s+/g, ' ').slice(0, 30), shown: shown(a) }));
  const badAnchors = links.filter((l) => l.href.startsWith('#') && l.href.length > 1 && !document.getElementById(decodeURIComponent(l.href.slice(1)))).map((l) => l.href);
  const local = [...new Set(links.filter((l) => l.abs.startsWith(location.origin) && !l.href.startsWith('#')).map((l) => l.abs))];
  const external = [...new Set(links.filter((l) => /^https?:/.test(l.abs) && !l.abs.startsWith(location.origin)).map((l) => l.abs))];
  const contact = links.filter((l) => /^(mailto|tel|sms):/.test(l.href)).map((l) => l.href.split(':')[0] + (/^(mailto|tel|sms):[^\\s]+$/.test(l.href.split('?')[0]) ? ' ok' : ' MALFORMED'));

  // 6. Every inline handler calls a function that exists.
  const missingFns = new Set();
  for (const el of document.querySelectorAll('[onclick], [onkeydown], [onchange], [onsubmit], [oninput]')) {
    for (const attr of ['onclick', 'onkeydown', 'onchange', 'onsubmit', 'oninput']) {
      const code = el.getAttribute(attr); if (!code) continue;
      for (const m of code.matchAll(/(?:^|[;{\\s(])([A-Za-z_$][\\w$]*)\\(/g)) {
        const fn = m[1];
        if (['if', 'function', 'return', 'getElementById', 'preventDefault', 'scrollIntoView', 'stopPropagation'].includes(fn)) continue;
        if (typeof window[fn] !== 'function') missingFns.add(attr + ': ' + fn + '()');
      }
    }
  }

  // 7. Phone checks (handbook: phone width first): small text and small tap targets, counted.
  let tiny = 0, smallTaps = 0;
  for (const el of vis) {
    if (ownText(el) && parseFloat(getComputedStyle(el).fontSize) < 12) tiny++;
    if (W < 500 && el.matches('a, button, [role=button], input, select')) { const r = el.getBoundingClientRect(); if (r.height < 24 || r.width < 24) smallTaps++; }
  }
  return { title: document.title, height: document.documentElement.scrollHeight, overflowPx, beyond: beyond.slice(0, 12), beyondCount: beyond.length, cut: cut.slice(0, 12), cutCount: cut.length, overlaps: overlaps.slice(0, 15), overlapCount: overlaps.length, broken, badAnchors, local, external, contact: [...new Set(contact)], missingFns: [...missingFns], tiny, smallTaps };
})()`;

// ---- Old home page: facts, colours, cart, FAQ, pop-ups, menu ---------------
const OLD_HOME = (expected) => `(async () => {
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  const out = [];
  const bad = (s) => out.push('PROBLEM ' + s);
  const ok = (s) => out.push('ok ' + s);
  const locked = () => document.body.style.overflow === 'hidden';
  const expected = ${JSON.stringify(expected)};
  const loads = (src) => new Promise((r) => { const im = new Image(); im.onload = () => r([im.naturalWidth, im.naturalHeight]); im.onerror = () => r(null); im.src = src; });
  const cards = [...document.querySelectorAll('#bikes .product-card')];
  if (cards.length !== expected.length) bad('cards: ' + cards.length + ' on the page, ' + expected.length + ' in products.ts');
  const ld = [...document.querySelectorAll('script[type="application/ld+json"]')].flatMap((s) => [JSON.parse(s.textContent)].flat()).filter((x) => x['@type'] === 'Product');
  for (const p of expected) {
    const card = cards.find((c) => c.querySelector('.product-name').textContent.trim() === p.name);
    if (!card) { bad(p.name + ': no card'); continue; }
    const spec = (label) => [...card.querySelectorAll('.spec-item')].find((s) => s.querySelector('.spec-label').textContent.trim() === label)?.querySelector('.spec-value').innerText.replace(/\\s+/g, ' ').trim() ?? '';
    const facts = [
      ['price', spec('Price').startsWith(p.priceText)],
      ['motor', spec('Motor') === p.motorKw + 'kW'],
      ['range', spec('Range') === (p.rangeUpTo ? 'Up to ' : '') + p.rangeMiles + ' miles'],
      ['top speed', spec('Top Speed') === p.topSpeedMph + ' MPH'],
      ['speedometer', card.querySelector('.speedo-num').dataset.target === String(p.topSpeedMph)],
      ['weight', spec('Weight') === p.weightLbs + ' lbs'],
      ['add-to-cart price', (card.querySelector('.btn-cart').getAttribute('onclick') || '').includes("'" + p.name + "', " + p.priceUsd + ',')],
      ['BUY NOW link', card.querySelector('a.btn-buy').href === p.link],
      ['colour note', /You'll confirm your colour at checkout\\./.test(card.innerText)],
      ['Google data', ld.some((x) => x.name === p.name && Number(x.offers.price) === p.priceUsd && x.offers.availability.endsWith('MadeToOrder'))],
      ['colours', [...card.querySelectorAll('.swatch-tooltip')].map((t) => t.textContent).join('|') === p.colours.map((c) => c.name).join('|')],
      ['default colour', card.querySelector('.color-swatch.active .swatch-tooltip')?.textContent === p.defaultColour],
    ];
    const wrong = facts.filter(([, good]) => !good).map(([f]) => f);
    wrong.length ? bad(p.name + ': wrong ' + wrong.join(', ') + ' (specs on card: ' + [...card.querySelectorAll('.spec-item')].map((s) => s.innerText.replace(/\\s+/g, ' ')).join(' / ') + ')') : ok(p.name + ': all ' + facts.length + ' facts match products.ts');
    // Colours: click each, check photo and alt text.
    const img = card.querySelector('.product-img');
    for (const c of p.colours) {
      const sw = [...card.querySelectorAll('.color-swatch')].find((s) => s.querySelector('.swatch-tooltip').textContent === c.name);
      sw.click(); await wait(150);
      const size = await loads(img.src);
      const good = size && c.photo && size[0] === c.photo.width && size[1] === c.photo.height && img.alt === p.name + ' - ' + c.name && img.getBoundingClientRect().width > 0;
      good ? ok('  ' + c.name + ' -> ' + img.getAttribute('src') + ' ' + size.join('x')) : bad('  ' + c.name + ' -> ' + img.getAttribute('src') + ' ' + (size ? size.join('x') : 'NOT LOADED') + ', alt "' + img.alt + '", expected ' + (c.photo ? c.photo.width + 'x' + c.photo.height : 'a photo'));
    }
    // Back to the default colour.
    [...card.querySelectorAll('.color-swatch')].find((s) => s.querySelector('.swatch-tooltip').textContent === p.defaultColour)?.click();
    // Cart: add, check out (records the address), empty.
    cart = []; saveCart(); renderCart();
    card.querySelector('.btn-cart').click(); await wait(200);
    window.__opened = []; checkoutFromCart(); await wait(100);
    window.__opened[0] === p.link ? ok('  cart checkout opens its own Stripe link') : bad('  cart checkout opened ' + (window.__opened[0] || 'nothing') + ', expected ' + p.link);
    cart = []; saveCart(); renderCart();
  }
  // Cart drawer opens inside the screen, shows the colour note, closes and unlocks.
  cards[0].querySelector('.btn-cart').click(); await wait(200);
  document.getElementById('cartDrawer').style.transition = 'none';
  toggleCart(); await wait(450);
  const dr = document.getElementById('cartDrawer').getBoundingClientRect();
  if (!document.getElementById('cartDrawer').classList.contains('open')) bad('cart drawer did not get the "open" class');
  const drawerOk = dr.left >= -1 && dr.right <= innerWidth + 1 && dr.width > 200 && /You'll confirm your colour at checkout/.test(document.getElementById('cartDrawer').innerText) && document.getElementById('cartCheckoutBtn').getBoundingClientRect().bottom <= innerHeight + 1;
  drawerOk ? ok('cart drawer fits the screen, CHECKOUT visible, colour note shown') : bad('cart drawer: ' + Math.round(dr.left) + '..' + Math.round(dr.right) + 'px, CHECKOUT bottom ' + Math.round(document.getElementById('cartCheckoutBtn').getBoundingClientRect().bottom) + ' of ' + innerHeight);
  toggleCart(); await wait(450);
  cart = []; saveCart(); renderCart();
  locked() ? bad('scrolling still locked after closing the cart') : ok('cart closes and scrolling unlocks');
  // FAQ: open and close each answer.
  const qs = [...document.querySelectorAll('.faq-question')];
  for (const q of qs) if (q.getAttribute('aria-expanded') === 'true' || q.parentElement.classList.contains('open')) { q.click(); await wait(450); }
  let faqBad = 0;
  for (const q of qs) {
    q.click(); await wait(450);
    const a = q.parentElement.querySelector('.faq-answer');
    if (q.getAttribute('aria-expanded') !== 'true' || a.getBoundingClientRect().height < 10 || a.scrollHeight > a.clientHeight + 2) { faqBad++; bad('FAQ "' + q.innerText.trim().slice(0, 40) + '" did not open fully (answer ' + a.clientHeight + ' of ' + a.scrollHeight + 'px)'); }
    q.click(); await wait(450);
    if (q.getAttribute('aria-expanded') !== 'false') { faqBad++; bad('FAQ "' + q.innerText.trim().slice(0, 40) + '" did not close'); }
  }
  if (!faqBad) ok('FAQ: all ' + qs.length + ' answers open fully and close');
  // Policy pop-ups from every visible link.
  for (const el of [...document.querySelectorAll('[onclick^="openPolicy"]')]) {
    const key = el.getAttribute('onclick').match(/openPolicy\\('(\\w+)'\\)/)[1];
    el.scrollIntoView({ block: 'center' }); el.click(); await wait(350);
    const ov = document.getElementById('policyOverlay'), box = document.getElementById('policyContent');
    const br = box.getBoundingClientRect();
    const good = ov.classList.contains('open') && box.innerText.length > 100 && br.left >= -1 && br.right <= innerWidth + 1 && locked();
    document.querySelector('#policyOverlay [onclick="closePolicy()"]').click(); await wait(350);
    good && !ov.classList.contains('open') && !locked() ? ok('policy "' + key + '" opens inside the screen and closes') : bad('policy "' + key + '": open=' + good + ', still open after close=' + ov.classList.contains('open') + ', locked=' + locked());
  }
  // Phone menu, when the hamburger is visible.
  const ham = document.querySelector('.hamburger');
  if (ham && getComputedStyle(ham).display !== 'none' && ham.getBoundingClientRect().width > 0) {
    ham.click(); await wait(400);
    const menu = document.querySelector('.mobile-menu'); const mr = menu.getBoundingClientRect();
    const opened = getComputedStyle(menu).display !== 'none' && mr.width > 0 && mr.right <= innerWidth + 1 && mr.left >= -1;
    const link = menu.querySelector('a[href^="#"]');
    link.click(); await wait(500);
    opened && !locked() ? ok('phone menu opens, a link closes it, scrolling unlocked') : bad('phone menu: opened=' + opened + ', locked after link=' + locked());
  }
  // Review stars set the rating; the bike list has every model.
  const star = document.querySelector('.star[data-rating="4"]'); star.click(); await wait(100);
  document.getElementById('rRating').value === '4' ? ok('review stars set the rating') : bad('review stars: rating "' + document.getElementById('rRating').value + '"');
  const opts = [...document.querySelectorAll('#rBike option')].map((o) => o.value).filter(Boolean);
  expected.every((p) => opts.some((o) => p.name.endsWith(o) || p.name.includes(o + ' '))) ? ok('review form lists every bike: ' + opts.join(', ')) : bad('review form bikes: ' + opts.join(', '));
  window.__blockedSubmit ? bad('a form tried to submit') : ok('no form was submitted');
  return out;
})()`;

// ---- New home page: facts and the colour picker ----------------------------
const NEW_HOME = (expected, texts) => `(async () => {
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  const out = []; const bad = (s) => out.push('PROBLEM ' + s); const ok = (s) => out.push('ok ' + s);
  const expected = ${JSON.stringify(expected)}; const texts = ${JSON.stringify(texts)};
  const arts = [...document.querySelectorAll('article.bike')];
  if (arts.length !== expected.length) bad(arts.length + ' bikes on the page, ' + expected.length + ' in products.ts');
  for (const t of texts) document.body.innerText.includes(t) ? ok('says: ' + t.slice(0, 60)) : bad('missing: ' + t);
  for (const p of expected) {
    const a = arts.find((x) => x.querySelector('h2').textContent.trim() === p.name);
    if (!a) { bad(p.name + ': not on the page'); continue; }
    const text = a.innerText;
    const missing = [p.priceText, p.summary, ...p.numbers.map(String), ...p.colours.map((c) => c.name), "You'll confirm your colour at checkout."].filter((x) => !text.includes(x));
    missing.length ? bad(p.name + ': missing ' + missing.join(', ')) : ok(p.name + ': price, summary, every spec number and colour present');
    for (const [i, c] of p.colours.entries()) {
      a.querySelectorAll('.colours label')[i].click(); await wait(80);
      const visible = [...a.querySelectorAll('.shot')].filter((f) => getComputedStyle(f).display !== 'none');
      const img = visible[0]?.querySelector('img');
      const good = visible.length === 1 && (c.photo ? img && img.getAttribute('src') === c.photo.src && img.complete && img.naturalWidth === c.photo.width : !img);
      good ? ok('  ' + c.name + ' -> ' + (img ? img.getAttribute('src') : 'placeholder')) : bad('  ' + c.name + ' -> ' + visible.length + ' photos shown, ' + (img ? img.getAttribute('src') + ' ' + img.naturalWidth : 'no img') + ', expected ' + (c.photo ? c.photo.src : 'placeholder'));
    }
  }
  return out;
})()`;

async function shoot(label) {
  // Full page in slices of at most 6000 CSS px; big screens at half scale.
  const { contentSize, cssContentSize } = await send('Page.getLayoutMetrics').then((m) => m.result);
  const size = cssContentSize ?? contentSize;
  const scale = size.width > 1500 ? 0.5 : 1;
  const files = [];
  for (let y = 0, part = 1; y < size.height; y += 6000, part++) {
    const h = Math.min(6000, size.height - y);
    const r = await send('Page.captureScreenshot', { format: 'jpeg', quality: 60, captureBeyondViewport: true, clip: { x: 0, y, width: size.width, height: h, scale } });
    const f = `${label}-part${part}.jpg`;
    writeFileSync(path.join(shotsDir, f), Buffer.from(r.result.data, 'base64'));
    files.push(f);
  }
  return files;
}

const expectedOld = products.map((p) => ({ name: p.name, priceUsd: p.priceUsd, priceText: '$' + p.priceUsd.toLocaleString('en-US'), motorKw: p.motorKw, rangeMiles: p.rangeMiles, rangeUpTo: !!p.rangeUpTo, topSpeedMph: p.topSpeedMph, weightLbs: p.weightLbs, link: p.legacyPaymentLink, colours: p.colours, defaultColour: p.defaultColour }));
const expectedNew = products.map((p) => {
  const numbers = new Set([p.motorKw, p.topSpeedMph, p.rangeMiles, p.weightLbs, p.boost?.kw, p.torque?.value, p.rangeAtMph, p.charge?.hours, ...(p.acceleration ?? []).flatMap((a) => [a.toMph, a.seconds]), ...(p.battery ? Object.values(p.battery) : [])].filter((x) => x !== undefined).map((n) => n.toLocaleString('en-US')));
  return { name: p.name, priceText: '$' + p.priceUsd.toLocaleString('en-US'), summary: p.summary, numbers: [...numbers], colours: p.colours };
});
const newTexts = [policies.damage.text, policies.shipping.assembly, policies.about.owner, `Delivered in ${policies.delivery.minWeeks} to ${policies.delivery.maxWeeks} weeks.`];

const report = [`# Bug check, ${new Date().toISOString().slice(0, 16).replace('T', ' ')} UTC`, '', `Old site: ${oldBase} (legacy-live worktree). New site: ${newBase} (stage copy).`, ''];
const say = (s) => report.push(redact(s));
const summary = [];
const linkCache = new Map();
async function checkLocal(url) {
  if (!linkCache.has(url)) { try { const r = await fetch(url.split('#')[0]); linkCache.set(url, r.status); } catch (e) { linkCache.set(url, 'failed: ' + e.message); } }
  return linkCache.get(url);
}

await connect();
for (const d of ['Runtime', 'Log', 'Page', 'Network']) await send(d + '.enable');
await send('Network.setBlockedURLs', { urls: ['*stripe.com*', '*formsubmit*', '*google*', '*gstatic*', '*googletagmanager*', '*doubleclick*'] });
await send('Network.setCacheDisabled', { cacheDisabled: true });
await send('Page.addScriptToEvaluateOnNewDocument', { source: SAFE });

try {
  for (const page of PAGES) {
    for (const size of SIZES) {
      const label = `${page.site}-${page.url.split('/').pop().replace('.html', '') || 'home'}-${size.name}`;
      await load(page.url, size);
      if (page.kind === 'old-home') {
        await js(`document.getElementById('entryGateBtn')?.click()`);
        await sleep(600);
      }
      const loadProblems = problemsFrom(events);
      const c = await js(LAYOUT);
      const scrollProblems = problemsFrom(events).filter((p) => !loadProblems.includes(p));
      const linkProblems = [];
      for (const u of c.local) { const st = await checkLocal(u); if (st !== 200) linkProblems.push(`${u.replace(/^https?:\/\/[^/]+/, '')} -> ${st}`); }
      const lines = [];
      const flag = (cond, text) => { lines.push(`- ${cond ? 'PROBLEM' : 'ok'}: ${text}`); if (cond) summary.push(`${label}: ${text.split('\n')[0]}`); };
      flag(c.overflowPx > 1, `sideways scrolling: page is ${c.overflowPx > 0 ? c.overflowPx + 'px wider than the screen' : 'not wider than the screen'}`);
      flag(c.beyondCount > 0, `content beyond the screen edge: ${c.beyondCount}${c.beyond.length ? '\n    ' + c.beyond.join('\n    ') : ''}`);
      flag(c.cutCount > 0, `cut-off text: ${c.cutCount}${c.cut.length ? '\n    ' + c.cut.join('\n    ') : ''}`);
      flag(c.overlapCount > 0, `overlaps: ${c.overlapCount}${c.overlaps.length ? '\n    ' + c.overlaps.join('\n    ') : ''}`);
      flag(c.broken.length > 0, `broken images: ${c.broken.length ? c.broken.join(', ') : 'none'}`);
      flag(c.badAnchors.length + linkProblems.length > 0, `links: ${c.local.length} local checked, ${c.badAnchors.length} missing #anchors${c.badAnchors.length ? ' (' + c.badAnchors.join(', ') + ')' : ''}${linkProblems.length ? ', broken: ' + linkProblems.join(', ') : ''}`);
      flag(c.contact.some((x) => x.endsWith('MALFORMED')), `contact links: ${c.contact.join(', ') || 'none'}`);
      flag(c.missingFns.length > 0, `inline handlers calling missing functions: ${c.missingFns.join(', ') || 'none'}`);
      const errs = [...loadProblems, ...scrollProblems];
      flag(errs.length > 0, `console errors and failed requests: ${errs.length ? '\n    ' + errs.join('\n    ') : 'none'}`);
      lines.push(`- info: page ${c.height}px tall; text under 12px: ${c.tiny}${size.width < 500 ? `; tap targets under 24px: ${c.smallTaps}` : ''}`);
      let interactive = [];
      if (page.kind === 'old-home') {
        await js('scrollTo(0, 0)');
        const before = events.length;
        interactive = await js(OLD_HOME(expectedOld));
        const e2 = problemsFrom(events.slice(before));
        if (e2.length) interactive.push('PROBLEM errors while clicking: ' + e2.join(' | '));
      }
      if (page.kind === 'new-home') interactive = await js(NEW_HOME(expectedNew, newTexts));
      for (const l of interactive) if (l.startsWith('PROBLEM')) summary.push(`${label}: ${l.slice(8)}`);
      if (page.kind === 'old-home') { await load(page.url, size); await js(`document.getElementById('entryGateBtn')?.click()`); await sleep(500); await js(LAYOUT); }
      if (page.kind !== 'old-home' && interactive.length) { await load(page.url, size); await js(LAYOUT); }
      const files = await shoot(label);
      say(`\n## ${label} (${size.width}x${size.height}${size.touch ? ', touch' : ''}): "${c.title}"\n` + lines.join('\n') + (interactive.length ? '\n- clicks:\n    ' + interactive.join('\n    ') : '') + `\n- screenshots: ${files.join(', ')}`);
      console.log(`${label}: ${lines.filter((l) => l.includes('PROBLEM')).length + interactive.filter((l) => l.startsWith('PROBLEM')).length} problem lines`);
    }
  }
} catch (e) {
  say('\nSTOPPED: ' + e.message);
  console.log('STOPPED: ' + e.message);
}

// /healthz on the stage copy.
try {
  const r = await fetch(newBase + '/healthz');
  say(`\n## /healthz (stage)\n- ${r.status} "${(await r.text()).trim().slice(0, 80)}"`);
  if (r.status !== 200) summary.push('/healthz: ' + r.status);
} catch (e) { say('\n## /healthz\n- failed: ' + e.message); summary.push('/healthz failed'); }

report.splice(4, 0, '## Summary of problems', '', ...(summary.length ? [...new Set(summary)].map((s) => '- ' + redact(s)) : ['- none']), '');
writeFileSync(path.join(outDir, 'report.md'), report.join('\n') + '\n');
console.log(`\n${summary.length} problem(s). Report: ${path.join(outDir, 'report.md')}`);
ws.close();
edge.kill(); await sleep(1000); try { rmSync(profile, { recursive: true, force: true }); } catch {}
