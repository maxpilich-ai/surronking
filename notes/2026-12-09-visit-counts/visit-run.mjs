// Stage only. Part 1 walks the site like a visitor from Google in headless Edge
// at phone width: home page, a bike page, picks a colour, presses Buy (Stripe
// test checkout), and prints which daily totals went up. Part 2 logs in to the
// team pages and takes the Funnel, Health and Privacy pages at 390 and 1440.
// The password is read from a file and never printed.
// Usage: node notes/2026-12-09-visit-counts/visit-run.mjs <email> <password-file> <out-folder>
import { spawn } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';

const SITE = 'http://localhost:8081';
const [email, passwordFile, outDir] = process.argv.slice(2);
const password = readFileSync(passwordFile, 'utf8').trim();
process.loadEnvFile('.env.stage');
if (process.env.SITE_COPY !== 'stage') throw new Error('stage only');
const dbFile = path.join(process.env.DATA_DIR, 'surronking.db');
const day = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Chicago', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date());
const snapshot = () => {
  const db = new DatabaseSync(dbFile, { readOnly: true });
  const rows = db.prepare('SELECT kind, key, count FROM daily_counts WHERE day = ?').all(day);
  db.close();
  return new Map(rows.map((r) => [`${r.kind} ${r.key}`, r.count]));
};

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const EDGE = process.platform === 'win32' ? 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe' : 'microsoft-edge';
const PORT = 9224;
const profile = mkdtempSync(path.join(tmpdir(), 'edge-visits-'));
const edge = spawn(EDGE, ['--headless=new', `--remote-debugging-port=${PORT}`, `--user-data-dir=${profile}`, '--no-first-run', '--hide-scrollbars', 'about:blank'], { stdio: 'ignore' });
try {
  let target;
  for (let i = 0; i < 60 && !target; i++) {
    try { target = (await (await fetch(`http://127.0.0.1:${PORT}/json/list`)).json()).find((t) => t.type === 'page'); } catch { await sleep(250); }
  }
  const ws = new WebSocket(target.webSocketDebuggerUrl);
  await new Promise((resolve, reject) => { ws.onopen = resolve; ws.onerror = reject; });
  let id = 0;
  const waiting = new Map();
  ws.onmessage = (m) => { const msg = JSON.parse(m.data); if (msg.id && waiting.has(msg.id)) { waiting.get(msg.id)(msg); waiting.delete(msg.id); } };
  const send = (method, params = {}) => new Promise((resolve, reject) => {
    const n = ++id;
    waiting.set(n, (msg) => (msg.error ? reject(new Error(`${method}: ${msg.error.message}`)) : resolve(msg.result)));
    ws.send(JSON.stringify({ id: n, method, params }));
  });
  const js = async (expression) => (await send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true })).result.value;
  const settle = async () => { await sleep(500); for (let i = 0; i < 50 && (await js('document.readyState')) !== 'complete'; i++) await sleep(100); await sleep(300); };
  const width = (w) => send('Emulation.setDeviceMetricsOverride', w === 390
    ? { width: 390, height: 844, deviceScaleFactor: 2, mobile: true }
    : { width: 1440, height: 900, deviceScaleFactor: 1, mobile: false });
  const shot = async (name) => {
    await js('document.fonts.ready.then(() => true)');
    const { data } = await send('Page.captureScreenshot', { format: 'png', captureBeyondViewport: true });
    writeFileSync(path.join(outDir, name), Buffer.from(data, 'base64'));
  };
  mkdirSync(outDir, { recursive: true });
  await send('Page.enable');
  await width(390);
  await send('Emulation.setUserAgentOverride', { userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1' });

  // Part 1: a visitor from Google.
  const before = snapshot();
  await send('Page.navigate', { url: `${SITE}/`, referrer: 'https://www.google.com/' }); await settle();
  await js('scrollTo(0, document.documentElement.scrollHeight / 2), true'); await sleep(500);
  const bike = await js("document.querySelector('a[href^=\"/bikes/\"]').getAttribute('href')");
  await js(`location.href = ${JSON.stringify(bike)}, true`); await settle();
  await js("document.querySelectorAll('label[data-count=pick-colour]')[1].click(), true"); await sleep(300);
  await js("document.querySelector('form[action=\"/api/checkout\"]').requestSubmit(), true");
  await sleep(6000);
  const landed = new URL(await js('location.href')).host;
  await send('Page.navigate', { url: 'about:blank' }); await sleep(1500);
  const after = snapshot();
  console.log(`visitor walk: home (from Google) -> ${bike} -> picked a colour -> Buy -> landed on ${landed}`);
  for (const [k, v] of after) { const d = v - (before.get(k) ?? 0); if (d) console.log(`  +${d}  ${k}`); }

  // Part 2: screenshots.
  await send('Emulation.setUserAgentOverride', { userAgent: '' });
  await send('Page.navigate', { url: `${SITE}/team/login` }); await settle();
  await js(`(() => { document.querySelector('#email').value = ${JSON.stringify(email)}; document.querySelector('#password').value = ${JSON.stringify(password)}; document.querySelector('form[action="/team/login"]').requestSubmit(); return true; })()`);
  await settle();
  console.log('logged in:', await js('location.pathname'));
  for (const [name, p] of [['funnel', '/team/funnel'], ['health', '/team/health'], ['privacy', '/privacy']]) {
    for (const w of [390, 1440]) { await width(w); await send('Page.navigate', { url: `${SITE}${p}` }); await settle(); await shot(`${name}-${w}.png`); }
  }
  const teamScript = await js("[...document.scripts].some(s => s.textContent.includes('/api/visit'))");
  await send('Page.navigate', { url: `${SITE}/team/funnel` }); await settle();
  console.log('report script on /privacy:', teamScript, '| on /team/funnel:', await js("[...document.scripts].some(s => s.textContent.includes('/api/visit'))"));
  await js("document.querySelector('.link-button').click(), true"); await settle();
  ws.close();
} finally {
  edge.kill();
  await sleep(500);
  rmSync(profile, { recursive: true, force: true });
}
