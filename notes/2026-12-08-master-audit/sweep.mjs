// Master audit, page sweep. Visits every page at 390x844 (phone) and 1440x900
// (computer) in headless Edge, scrolls through it, and records:
//   - screenshots at the top, 1/3, 2/3 and the end (as a visitor sees them)
//   - automatic checks: wider than the screen, photos that failed, tap targets
//     under 24x24 px (WCAG 2.2; links inside sentences are exempt), text under
//     12 px, cut-off text, more than one h1, images without alt, duplicate ids,
//     browser errors, failed or 4xx/5xx downloads
//   - every link and the page's visible text (for the link, fact and wording checks)
// Usage: node notes/2026-12-08-master-audit/sweep.mjs <out-folder> <url> [url...]
//   A "key=" in a URL is never written to the output.
import { spawn } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';

const [outDir, ...urls] = process.argv.slice(2);
if (!outDir || !urls.length) { console.error('Usage: node sweep.mjs <out-folder> <url> [url...]'); process.exit(1); }
const hide = (u) => u.replace(/key=[^&#]+/g, 'key=[hidden]');
const EDGE = process.platform === 'win32' ? 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe' : 'microsoft-edge';
const PORT = 9228;
const profile = mkdtempSync(path.join(tmpdir(), 'edge-shot-'));
const edge = spawn(EDGE, ['--headless=new', `--remote-debugging-port=${PORT}`, `--user-data-dir=${profile}`, '--no-first-run', '--hide-scrollbars', 'about:blank'], { stdio: 'ignore' });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
mkdirSync(outDir, { recursive: true });

// Runs inside the page.
const CHECKS = `(() => {
  const vis = (e) => { const r = e.getBoundingClientRect(); const s = getComputedStyle(e); return r.width > 0 && r.height > 0 && s.visibility !== 'hidden' && s.display !== 'none'; };
  const name = (e) => e.tagName.toLowerCase() + (e.id ? '#' + e.id : '') + (e.className && typeof e.className === 'string' ? '.' + e.className.trim().split(/\\s+/).slice(0, 2).join('.') : '') + ' "' + (e.innerText || e.value || e.alt || '').trim().slice(0, 30).replace(/\\n/g, ' ') + '"';
  const problems = [];
  const W = document.documentElement.clientWidth;
  if (document.documentElement.scrollWidth > W + 1) {
    const wide = [...document.querySelectorAll('body *')].filter((e) => vis(e) && e.getBoundingClientRect().right > W + 1 && !e.closest('.table-scroll, [data-scroll]')).slice(0, 5).map(name);
    problems.push('WIDER THAN SCREEN (' + document.documentElement.scrollWidth + ' > ' + W + '): ' + wide.join(' ; '));
  }
  for (const img of document.images) if (vis(img) && img.complete && img.naturalWidth === 0) problems.push('PHOTO FAILED: ' + img.currentSrc);
  for (const img of document.images) if (!img.hasAttribute('alt')) problems.push('NO ALT: ' + img.src);
  const inSentence = (e) => e.tagName === 'A' && e.closest('p, li, dd, td, figcaption') && (e.closest('p, li, dd, td, figcaption').innerText.trim().length > e.innerText.trim().length + 3);
  for (const e of document.querySelectorAll('a[href], button, input:not([type=hidden]), select, textarea, summary, label.colour')) {
    if (!vis(e) || inSentence(e)) continue;
    const r = (e.matches('input[type=radio], input[type=checkbox]') && e.closest('label') ? e.closest('label') : e).getBoundingClientRect();
    if (r.width < 24 || r.height < 24) problems.push('SMALL TAP TARGET ' + Math.round(r.width) + 'x' + Math.round(r.height) + ': ' + name(e));
  }
  const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT); let n; const small = new Set();
  while ((n = walker.nextNode())) { const e = n.parentElement; if (!n.textContent.trim() || !vis(e)) continue; const fs = parseFloat(getComputedStyle(e).fontSize); if (fs < 12) small.add(fs + 'px ' + name(e)); }
  for (const s of small) problems.push('SMALL TEXT ' + s);
  for (const e of document.querySelectorAll('body *')) {
    const s = getComputedStyle(e);
    if (vis(e) && (s.overflow === 'hidden' || s.overflowX === 'hidden' || s.textOverflow === 'ellipsis') && e.scrollWidth > e.clientWidth + 2 && e.innerText.trim() && !e.closest('.table-scroll') && e.tagName !== 'BODY') problems.push('CUT OFF: ' + name(e));
  }
  const h1 = document.querySelectorAll('h1').length; if (h1 !== 1) problems.push('H1 COUNT ' + h1);
  const ids = {}; for (const e of document.querySelectorAll('[id]')) ids[e.id] = (ids[e.id] || 0) + 1;
  for (const [id, c] of Object.entries(ids)) if (c > 1) problems.push('DUPLICATE ID ' + id + ' x' + c);
  for (const a of document.querySelectorAll('a[href^="#"]')) { const id = decodeURIComponent(a.getAttribute('href').slice(1)); if (id && !document.getElementById(id)) problems.push('ANCHOR WITH NO TARGET: ' + a.getAttribute('href')); }
  for (const a of document.querySelectorAll('a')) if (!a.innerText.trim() && !a.getAttribute('aria-label') && !a.querySelector('img[alt]:not([alt=""])')) problems.push('LINK WITHOUT TEXT: ' + a.getAttribute('href'));
  const links = [...document.querySelectorAll('a[href]')].map((a) => ({ href: a.href, text: a.innerText.trim().replace(/\\s+/g, ' ').slice(0, 60) }));
  const forms = [...document.forms].map((f) => ({ action: f.action, method: f.method }));
  const photos = [...document.images].map((i) => ({ src: i.currentSrc || i.src, alt: i.alt, shown: vis(i), w: i.naturalWidth, h: i.naturalHeight }));
  return { problems, links, forms, photos, title: document.title, text: document.body.innerText };
})()`;

try {
  let target;
  for (let i = 0; i < 60 && !target; i++) {
    try { target = (await (await fetch(`http://127.0.0.1:${PORT}/json/list`)).json()).find((t) => t.type === 'page'); } catch { await sleep(250); }
  }
  const ws = new WebSocket(target.webSocketDebuggerUrl);
  await new Promise((r) => { ws.onopen = r; });
  let id = 0; const waiting = new Map(); let netProblems = []; let consoleProblems = [];
  ws.onmessage = (m) => {
    const msg = JSON.parse(m.data);
    if (msg.id && waiting.has(msg.id)) { waiting.get(msg.id)(msg.result); waiting.delete(msg.id); }
    if (msg.method === 'Network.responseReceived' && msg.params.response.status >= 400 && msg.params.type !== 'Document') netProblems.push(`HTTP ${msg.params.response.status}: ${hide(msg.params.response.url)}`);
    if (msg.method === 'Network.loadingFailed' && !msg.params.canceled) netProblems.push(`DOWNLOAD FAILED (${msg.params.errorText}): ${msg.params.type}`);
    if (msg.method === 'Runtime.exceptionThrown') consoleProblems.push('SCRIPT ERROR: ' + (msg.params.exceptionDetails.exception?.description ?? msg.params.exceptionDetails.text).split('\n')[0]);
    if (msg.method === 'Log.entryAdded' && msg.params.entry.level === 'error') consoleProblems.push('CONSOLE: ' + hide(msg.params.entry.text).slice(0, 160));
  };
  const send = (method, params = {}) => new Promise((r) => { const n = ++id; waiting.set(n, r); ws.send(JSON.stringify({ id: n, method, params })); });
  const js = async (expression) => (await send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true })).result?.value;
  await send('Network.enable'); await send('Runtime.enable'); await send('Log.enable'); await send('Page.enable');

  const report = [];
  for (const url of urls) {
    const slug = (new URL(url).pathname.replace(/^\/|\/$/g, '').replace(/[^a-z0-9]+/gi, '-') || 'home');
    for (const [width, height, scale] of [[390, 844, 2], [1440, 900, 1]]) {
      netProblems = []; consoleProblems = [];
      await send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: scale, mobile: width < 600 });
      const nav = await send('Page.navigate', { url });
      await sleep(2000);
      await js('document.fonts.ready.then(() => true)');
      const status = await js(`performance.getEntriesByType('navigation')[0]?.responseStatus ?? 0`);
      const max = await js('document.documentElement.scrollHeight - innerHeight');
      const stops = [...new Set([0, Math.round(max / 3), Math.round((2 * max) / 3), max])];
      for (const [n, y] of stops.entries()) {
        await js(`(async () => { scrollTo(0, ${y}); await new Promise(r => setTimeout(r, 350)); const imgs = [...document.images].filter(i => i.getBoundingClientRect().bottom > 0 && i.getBoundingClientRect().top < innerHeight && !i.complete); await Promise.race([Promise.all(imgs.map(i => new Promise(r => { i.onload = i.onerror = r; }))), new Promise(r => setTimeout(r, 5000))]); })()`);
        const shot = await send('Page.captureScreenshot', { format: 'png' });
        writeFileSync(path.join(outDir, `${slug}-${width}-${n + 1}.png`), Buffer.from(shot.data, 'base64'));
      }
      const r = await js(CHECKS);
      const problems = [...new Set([...r.problems, ...netProblems, ...consoleProblems])];
      report.push({ url: hide(url), slug, width, status, title: r.title, problems, links: r.links.map((l) => ({ ...l, href: hide(l.href) })), forms: r.forms, photos: r.photos.map((p) => ({ ...p, src: hide(p.src) })), text: r.text, stops: stops.length });
      console.log(`${width === 390 ? 'phone   ' : 'computer'} ${status} ${hide(url)}  ${problems.length ? problems.length + ' problem(s)' : 'ok'}`);
      for (const p of problems) console.log(`    - ${p}`);
    }
  }
  writeFileSync(path.join(outDir, 'sweep.json'), JSON.stringify(report, null, 1));
  ws.close();
} finally {
  edge.kill(); await sleep(400); rmSync(profile, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 });
}
