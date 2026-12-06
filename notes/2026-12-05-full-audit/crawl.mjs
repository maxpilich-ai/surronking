// Browser audit: opens every page in headless Edge at phone (390px) and
// computer (1440px) width and reports errors, failed files, missing images,
// broken links, things wider than the screen, and buttons that fail.
// It also saves all visible text (for the truth check) and screenshots.
//
// Safety: Stripe, FormSubmit and Google are blocked; window.open is disabled;
// no form is ever submitted (submit buttons are skipped, and form submission
// is cancelled in the page).
//
// Usage: node crawl.mjs <base-url> <out-folder> <page> [<page> ...]
//   e.g. node crawl.mjs http://127.0.0.1:8095 C:/tmp/out / /blog.html /404.html
import { spawn } from 'node:child_process';
import { mkdtempSync, mkdirSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';

const [base, outDir, ...pages] = process.argv.slice(2);
mkdirSync(outDir, { recursive: true });
const EDGE = 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe';
const profile = mkdtempSync(path.join(tmpdir(), 'edge-test-'));
const edge = spawn(EDGE, ['--headless=new', '--remote-debugging-port=9222', `--user-data-dir=${profile}`, '--no-first-run', '--mute-audio', 'about:blank'], { stdio: 'ignore' });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const report = [];
const say = (s) => { report.push(s); };

const SAFE = `
  window.open = () => null;
  document.addEventListener('submit', (e) => { e.preventDefault(); e.stopImmediatePropagation(); window.__blockedSubmit = (window.__blockedSubmit || 0) + 1; }, true);
  HTMLFormElement.prototype.submit = function () { window.__blockedSubmit = (window.__blockedSubmit || 0) + 1; };
`;

let ws, id = 0;
const waiting = new Map();
let events = [];
async function connect() {
  let t;
  for (let i = 0; i < 60 && !t; i++) { try { t = (await (await fetch('http://127.0.0.1:9222/json/list')).json()).find((x) => x.type === 'page'); } catch { await sleep(250); } }
  ws = new WebSocket(t.webSocketDebuggerUrl);
  await new Promise((r) => ws.addEventListener('open', r));
  ws.addEventListener('message', (e) => {
    const m = JSON.parse(e.data);
    if (m.id && waiting.has(m.id)) { waiting.get(m.id)(m); waiting.delete(m.id); }
    if (m.method) events.push(m);
  });
}
const send = (method, params = {}) => new Promise((r) => { const n = ++id; waiting.set(n, r); ws.send(JSON.stringify({ id: n, method, params })); });
const js = async (expr) => {
  const r = await send('Runtime.evaluate', { expression: expr, awaitPromise: true, returnByValue: true });
  if (r.result?.exceptionDetails) return { __error: r.result.exceptionDetails.exception?.description ?? r.result.exceptionDetails.text };
  return r.result?.result?.value;
};

function problemsFrom(evts) {
  const out = [];
  for (const m of evts) {
    if (m.method === 'Runtime.exceptionThrown') out.push('JS error: ' + (m.params.exceptionDetails.exception?.description ?? m.params.exceptionDetails.text).split('\n')[0]);
    if (m.method === 'Runtime.consoleAPICalled' && (m.params.type === 'error' || m.params.type === 'warning')) out.push(`console.${m.params.type}: ` + m.params.args.map((a) => a.value ?? a.description).join(' ').slice(0, 200));
    if (m.method === 'Network.responseReceived' && m.params.response.status >= 400) out.push(`HTTP ${m.params.response.status}: ${m.params.response.url}`);
    if (m.method === 'Network.loadingFailed' && m.params.errorText !== 'net::ERR_BLOCKED_BY_CLIENT' && !m.params.canceled) out.push(`failed to load (${m.params.errorText}): ${m.params.type}`);
  }
  return [...new Set(out)];
}

async function load(url, size) {
  await send('Emulation.setDeviceMetricsOverride', size);
  events = [];
  await send('Page.navigate', { url });
  for (let i = 0; i < 40 && !events.some((m) => m.method === 'Page.loadEventFired'); i++) await sleep(250);
  await sleep(1200);
}

// In-page checks run after the page has loaded.
const PAGE_CHECKS = `(async () => {
  const W = innerWidth;
  // Scroll through the page so lazy images load.
  for (let y = 0; y < document.documentElement.scrollHeight; y += innerHeight * 0.8) { scrollTo(0, y); await new Promise((r) => setTimeout(r, 120)); }
  document.querySelectorAll('img[loading="lazy"]').forEach((i) => (i.loading = 'eager'));
  await new Promise((r) => setTimeout(r, 1500));
  scrollTo(0, 0);
  const visible = (el) => { const s = getComputedStyle(el); const r = el.getBoundingClientRect(); return s.display !== 'none' && s.visibility !== 'hidden' && r.width > 0 && r.height > 0; };
  const imgs = [...document.images].map((i) => ({ src: i.getAttribute('src'), ok: i.complete && i.naturalWidth > 0, shown: visible(i) }));
  const brokenImgs = imgs.filter((i) => !i.ok && i.src && !/google|stripe|gstatic/.test(i.src)).map((i) => i.src + (i.shown ? '' : ' (hidden)'));
  // Links
  const links = [...document.querySelectorAll('a[href]')].map((a) => ({ href: a.getAttribute('href'), abs: a.href, text: (a.textContent || a.getAttribute('aria-label') || '').trim().slice(0, 40) }));
  const missingAnchors = links.filter((l) => l.href.startsWith('#') && l.href.length > 1 && !document.getElementById(decodeURIComponent(l.href.slice(1)))).map((l) => l.href + ' "' + l.text + '"');
  const local = [...new Set(links.filter((l) => l.abs.startsWith(location.origin) && !l.href.startsWith('#')).map((l) => l.abs.split('#')[0]))];
  const external = [...new Set(links.filter((l) => /^https?:/.test(l.abs) && !l.abs.startsWith(location.origin)).map((l) => l.abs))];
  const mailto = [...new Set(links.filter((l) => /^(mailto|tel|sms):/.test(l.href)).map((l) => l.href.split('?')[0]))];
  // Wider than the screen
  const overflowPx = document.documentElement.scrollWidth - W;
  const wide = [];
  if (overflowPx > 1) {
    for (const el of document.body.querySelectorAll('*')) {
      if (!visible(el)) continue;
      const r = el.getBoundingClientRect();
      if (r.right > W + 1 || r.left < -1) {
        let p = el.parentElement, parentAlsoWide = false;
        while (p && p !== document.body) { const pr = p.getBoundingClientRect(); if (pr.right > W + 1 || pr.left < -1) { parentAlsoWide = true; break; } p = p.parentElement; }
        if (!parentAlsoWide) wide.push((el.id ? '#' + el.id : el.tagName.toLowerCase() + (el.className && typeof el.className === 'string' ? '.' + el.className.trim().split(/\\s+/).join('.') : '')) + ' right=' + Math.round(r.right));
      }
    }
  }
  // Text too small to read on a phone, and tap targets too small
  const tiny = new Set(); const smallTaps = new Set();
  for (const el of document.body.querySelectorAll('*')) {
    if (!visible(el)) continue;
    const own = [...el.childNodes].some((n) => n.nodeType === 3 && n.textContent.trim().length > 2);
    if (own && parseFloat(getComputedStyle(el).fontSize) < 12) tiny.add(el.textContent.trim().slice(0, 50));
    if (el.matches('a, button, [role=button], input, select') && W < 500) { const r = el.getBoundingClientRect(); if (r.height < 32 || r.width < 32) smallTaps.add((el.textContent || el.getAttribute('aria-label') || el.tagName).trim().slice(0, 30) + ' ' + Math.round(r.width) + 'x' + Math.round(r.height)); }
  }
  // Things that move on their own (handbook rule 9)
  const anim = new Set();
  for (const el of document.body.querySelectorAll('*')) { if (!visible(el)) continue; const s = getComputedStyle(el); if (s.animationName !== 'none' && s.animationIterationCount === 'infinite') anim.add((el.id ? '#' + el.id : el.tagName.toLowerCase() + '.' + String(el.className).split(' ')[0]) + ' (' + s.animationName + ')'); }
  return { title: document.title, imgs: imgs.length, brokenImgs, missingAnchors, local, external, mailto, overflowPx, wide: wide.slice(0, 10), tiny: [...tiny].slice(0, 15), tinyCount: tiny.size, smallTaps: [...smallTaps].slice(0, 15), smallTapCount: smallTaps.size, anim: [...anim] };
})()`;

// All visible text, one block per line, plus text that is only shown on demand.
const TEXT_DUMP = `(() => {
  const lines = [];
  const walk = (node) => {
    if (node.nodeType === 3) { const t = node.textContent.replace(/\\s+/g, ' ').trim(); if (t) lines.push(t); return; }
    if (node.nodeType !== 1) return;
    if (['SCRIPT', 'STYLE', 'NOSCRIPT', 'SVG', 'TEMPLATE'].includes(node.tagName)) return;
    const block = /^(P|DIV|LI|H[1-6]|SECTION|ARTICLE|TR|TD|TH|DT|DD|BUTTON|A|LABEL|OPTION|FIGCAPTION|SPAN|SUMMARY|BLOCKQUOTE)$/.test(node.tagName);
    if (block) lines.push('\\n');
    for (const c of node.childNodes) walk(c);
    for (const a of ['placeholder', 'aria-label', 'alt', 'title']) if (node.getAttribute && node.getAttribute(a)) lines.push('[' + a + ': ' + node.getAttribute(a) + ']');
  };
  walk(document.body);
  let text = lines.join(' ').replace(/ *\\n */g, '\\n').replace(/\\n{2,}/g, '\\n').trim();
  const head = [...document.querySelectorAll('meta[name=description], meta[property^="og:"], meta[name^="twitter:"], meta[name=keywords]')].map((m) => (m.getAttribute('name') || m.getAttribute('property')) + ': ' + m.content);
  const ld = [...document.querySelectorAll('script[type="application/ld+json"]')].map((s) => s.textContent.replace(/\\s+/g, ' '));
  let extra = '';
  if (window.policyData) extra += '\\n\\n=== POLICY POP-UPS (policyData) ===\\n' + Object.entries(policyData).map(([k, v]) => '--- ' + k + ': ' + (v.title || '') + '\\n' + String(v.content || '').replace(/<[^>]+>/g, '\\n').replace(/\\n\\s*\\n+/g, '\\n')).join('\\n');
  const scripts = [...document.scripts].map((s) => s.textContent).join('\\n');
  const toasts = [...scripts.matchAll(/showToast\\(\\s*(['"\`])([^'"\`]+)\\1/g)].map((m) => m[2]);
  const alerts = [...scripts.matchAll(/alert\\(\\s*(['"\`])([^'"\`]+)\\1/g)].map((m) => m[2]);
  extra += '\\n\\n=== MESSAGES SHOWN BY SCRIPT (toasts, alerts) ===\\n' + [...new Set([...toasts, ...alerts])].join('\\n');
  const typing = scripts.match(/typingTexts\\s*=\\s*\\[([\\s\\S]*?)\\]/);
  if (typing) extra += '\\n\\n=== TYPING TEXTS ===\\n' + typing[1];
  return '=== ' + location.pathname + ' (' + document.title + ') ===\\n\\n=== HEAD ===\\n' + head.join('\\n') + '\\n\\n=== GOOGLE DATA (JSON-LD) ===\\n' + ld.join('\\n') + '\\n\\n=== PAGE TEXT (including hidden parts) ===\\n' + text + extra;
})()`;

async function clickEverything(url, size, label) {
  // Collect every clickable thing once, then click each on a fresh page.
  await load(url, size);
  const targets = await js(`(() => {
    const els = [...document.querySelectorAll('button, [onclick], [role=button], summary, .faq-question, .color-swatch')];
    return els.map((el, i) => {
      el.setAttribute('data-audit-i', i);
      const inForm = !!el.closest('form');
      const isSubmit = (el.tagName === 'BUTTON' && (el.type === 'submit' || (inForm && !el.getAttribute('type')))) || el.type === 'submit';
      return { i, text: (el.textContent || el.getAttribute('aria-label') || el.title || '').trim().replace(/\\s+/g, ' ').slice(0, 40), onclick: (el.getAttribute('onclick') || '').slice(0, 80), skip: isSubmit ? 'submit button (not clicked)' : '' };
    });
  })()`);
  const results = [];
  for (const t of targets) {
    if (t.skip) { results.push(`  skipped: "${t.text}" (${t.skip})`); continue; }
    await load(url, size);
    await js(`document.getElementById('entryGateBtn') && getComputedStyle(document.getElementById('entryGateBtn')).display !== 'none' && ${JSON.stringify(t.onclick)}.indexOf('acceptEntryGate') < 0 ? document.getElementById('entryGateBtn').click() : null`);
    await sleep(300);
    const before = events.length;
    const r = await js(`(async () => {
      const els = [...document.querySelectorAll('button, [onclick], [role=button], summary, .faq-question, .color-swatch')];
      const el = els[${t.i}];
      if (!el) return 'not found after reload';
      const vis = (() => { const s = getComputedStyle(el); const b = el.getBoundingClientRect(); return s.display !== 'none' && s.visibility !== 'hidden' && b.width > 0; })();
      const lockedBefore = getComputedStyle(document.body).overflow;
      el.scrollIntoView({ block: 'center' });
      el.click();
      await new Promise((r) => setTimeout(r, 500));
      return (vis ? '' : '(hidden element) ') + 'scroll ' + lockedBefore + '->' + getComputedStyle(document.body).overflow;
    })()`);
    const errs = problemsFrom(events.slice(before)).filter((e) => !/HTTP 404: .*favicon/.test(e));
    const err = typeof r === 'object' && r?.__error ? r.__error : '';
    results.push(`  ${errs.length || err ? 'PROBLEM' : 'ok     '} "${t.text}" ${t.onclick ? '[' + t.onclick + ']' : ''} ${typeof r === 'string' ? r : ''} ${err} ${errs.join(' | ')}`);
  }
  say(`\n#### Click-through: ${label} (${targets.length} clickable things)\n` + results.join('\n'));
}

async function main() {
  await connect();
  for (const d of ['Runtime', 'Log', 'Page', 'Network']) await send(d + '.enable');
  await send('Network.setBlockedURLs', { urls: ['*stripe.com*', '*formsubmit*', '*google*', '*gstatic*', '*googletagmanager*', '*doubleclick*'] });
  await send('Network.setCacheDisabled', { cacheDisabled: true });
  await send('Page.addScriptToEvaluateOnNewDocument', { source: SAFE });
  const sizes = { phone: { width: 390, height: 844, deviceScaleFactor: 1, mobile: true }, computer: { width: 1440, height: 900, deviceScaleFactor: 1, mobile: false } };
  const allLocal = new Set();
  const allExternal = new Set();
  for (const page of pages) {
    for (const [sizeName, size] of Object.entries(sizes)) {
      const url = base + page;
      await load(url, size);
      const loadProblems = problemsFrom(events);
      const c = await js(PAGE_CHECKS);
      const afterProblems = problemsFrom(events).filter((p) => !loadProblems.includes(p));
      say(`\n### ${page} at ${sizeName} (${size.width}px): "${c.title}"`);
      say(`- errors/failed files on load: ${loadProblems.length ? '\n    ' + loadProblems.join('\n    ') : 'none'}`);
      if (afterProblems.length) say(`- errors while scrolling: \n    ${afterProblems.join('\n    ')}`);
      say(`- images: ${c.imgs}, broken: ${c.brokenImgs.length ? c.brokenImgs.join(', ') : 'none'}`);
      say(`- links to missing page sections: ${c.missingAnchors.length ? c.missingAnchors.join(', ') : 'none'}`);
      say(`- wider than the screen: ${c.overflowPx > 1 ? c.overflowPx + 'px too wide, caused by: ' + c.wide.join(', ') : 'no'}`);
      say(`- text smaller than 12px: ${c.tinyCount}${c.tinyCount ? ' e.g. ' + c.tiny.slice(0, 6).map((t) => '"' + t + '"').join(', ') : ''}`);
      if (size.width < 500) say(`- tap targets smaller than 32px: ${c.smallTapCount}${c.smallTapCount ? ' e.g. ' + c.smallTaps.slice(0, 8).join(', ') : ''}`);
      say(`- endless animations (rule 9: nothing moves on its own): ${c.anim.length ? c.anim.join(', ') : 'none'}`);
      c.local.forEach((u) => allLocal.add(u));
      c.external.forEach((u) => allExternal.add(u));
      if (sizeName === 'phone') say(`- email/phone links: ${c.mailto.join(', ') || 'none'}`);
      const shot = await send('Page.captureScreenshot', { format: 'png' });
      writeFileSync(path.join(outDir, `${page.replace(/[^a-z0-9]+/gi, '_') || 'home'}-${sizeName}-top.png`), Buffer.from(shot.result.data, 'base64'));
      if (sizeName === 'computer') writeFileSync(path.join(outDir, `${page.replace(/[^a-z0-9]+/gi, '_') || 'home'}-text.txt`), await js(TEXT_DUMP));
    }
  }
  // Every local link must answer.
  const linkResults = [];
  for (const u of allLocal) { try { const r = await fetch(u); linkResults.push(`${r.status === 200 ? 'ok ' : 'BAD'} ${r.status} ${u}`); } catch (e) { linkResults.push(`BAD ${u} ${e.message}`); } }
  say(`\n### Links to this site's own pages\n${linkResults.join('\n') || 'none'}`);
  say(`\n### Links to other sites (not opened)\n${[...allExternal].join('\n') || 'none'}`);
  for (const page of pages) {
    for (const [sizeName, size] of Object.entries(sizes)) await clickEverything(base + page, size, `${page} at ${sizeName}`);
  }
}

try { await main(); } catch (e) { say('CRAWL STOPPED: ' + e.stack); }
finally {
  try { ws?.close(); } catch {}
  edge.kill(); await sleep(1000);
  try { rmSync(profile, { recursive: true, force: true }); } catch {}
  writeFileSync(path.join(outDir, 'crawl-report.md'), report.join('\n'));
  console.log(report.join('\n'));
}
