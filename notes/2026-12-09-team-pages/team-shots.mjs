// Logs in to a copy's team pages in headless Edge, takes every team page at
// phone (390) and computer (1440) width, and walks one order through its steps
// the way the owner will: Preview, then Save (and send). Stage only: it changes
// orders. The password is read from a file and never printed.
// Usage: node notes/2026-12-09-team-pages/team-shots.mjs <site-url> <email> <password-file> <out-folder>
import { spawn } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';

const [site, email, passwordFile, outDir] = process.argv.slice(2);
if (!/^http:\/\/(localhost|127\.0\.0\.1):8081$/.test(site ?? '')) { console.error('Stage only: give http://localhost:8081'); process.exit(1); }
const password = readFileSync(passwordFile, 'utf8').trim();
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const EDGE = process.platform === 'win32' ? 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe' : 'microsoft-edge';
const PORT = 9224;
const profile = mkdtempSync(path.join(tmpdir(), 'edge-team-'));
const edge = spawn(EDGE, ['--headless=new', `--remote-debugging-port=${PORT}`, `--user-data-dir=${profile}`, '--no-first-run', '--hide-scrollbars', 'about:blank'], { stdio: 'ignore' });
try {
  let target;
  for (let i = 0; i < 60 && !target; i++) {
    try { target = (await (await fetch(`http://127.0.0.1:${PORT}/json/list`)).json()).find((t) => t.type === 'page'); } catch { await sleep(250); }
  }
  if (!target) throw new Error('Edge did not start');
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
  const settle = async () => { await sleep(400); for (let i = 0; i < 50 && (await js('document.readyState')) !== 'complete'; i++) await sleep(100); await js('document.fonts.ready.then(() => true)'); await sleep(200); };
  const width = async (w) => send('Emulation.setDeviceMetricsOverride', w === 390
    ? { width: 390, height: 844, deviceScaleFactor: 2, mobile: true }
    : { width: 1440, height: 900, deviceScaleFactor: 1, mobile: false });
  const shot = async (name) => {
    const { data } = await send('Page.captureScreenshot', { format: 'png', captureBeyondViewport: true });
    writeFileSync(path.join(outDir, name), Buffer.from(data, 'base64'));
  };
  const go = async (p) => { await send('Page.navigate', { url: `${site}${p}` }); await settle(); };
  const say = async (label) => console.log(`${label.padEnd(34)} ${await js('location.pathname + location.search')} | ${await js("(document.querySelector('.notice')?.innerText || document.querySelector('h1')?.innerText || '').trim()")}`);
  const click = async (selector) => { await js(`(() => { document.querySelector(${JSON.stringify(selector)}).click(); return true; })()`); await settle(); };

  mkdirSync(outDir, { recursive: true });
  await send('Page.enable');
  await width(390);
  await go('/team');
  await js(`(() => { document.querySelector('#email').value = ${JSON.stringify(email)}; document.querySelector('#password').value = ${JSON.stringify(password)}; document.querySelector('form[action="/team/login"]').requestSubmit(); return true; })()`);
  await settle();
  await say('logged in');

  // Every page at both widths, before anything changes.
  const firstOrder = await js("document.querySelector('.records a')?.getAttribute('href')");
  for (const [name, p] of [['orders', '/team'], ['order', firstOrder], ['messages', '/team/messages'], ['mail', '/team/mail'], ['health', '/team/health']]) {
    for (const w of [390, 1440]) { await width(w); await go(p); await shot(`${name}-${w}.png`); }
    await say(`page ${name}`);
  }

  // Walk orders through their steps at phone width, as the owner will.
  await width(390);
  await go('/team');
  const byState = await js("Object.fromEntries([...document.querySelectorAll('.records li')].filter(li => li.querySelector('a')).map(li => [li.querySelector('.state').innerText, li.querySelector('a').getAttribute('href')]))");
  console.log('orders by state:', JSON.stringify(byState));

  // 1. Paid -> Sent to supplier (no email).
  await go(byState['Paid']);
  await click('button[value="preview"]');
  await say('preview Sent to supplier'); await shot('step1-preview-390.png');
  await click('button[value="save"]');
  await say('saved Sent to supplier'); await shot('step1-saved-390.png');

  // 2. Sent to supplier -> Shipped: first with no tracking (refused), then with it.
  await go(byState['Sent to supplier']);
  await js("document.querySelector('input[value=shipped]').checked = true, true");
  await click('button[value="preview"]');
  await say('shipped without tracking'); await shot('step2-missing-390.png');
  await js("(() => { document.querySelector('#carrier') && (document.querySelector('#carrier').value = 'UPS'); document.querySelector('#tracking_number').value = '1Z 999 AA1 0123456784'; document.querySelector('#tracking_url').value = 'https://www.example.com/track/1Z999AA10123456784'; return true; })()");
  await click('button[value="preview"]');
  await say('preview Shipped'); await shot('step2-preview-390.png');
  await width(1440); await shot('step2-preview-1440.png'); await width(390);
  await click('button[value="save"]');
  await say('saved Shipped'); await shot('step2-saved-390.png');

  // 3. Cancelled without the refund box: refused.
  await go(byState['Outside area']);
  await click('button[value="preview"]');
  await say('cancel without refund box'); await shot('step3-refund-box-390.png');

  // 4. Logged out: team pages send you to the login.
  await go('/team'); await click('.link-button');
  await go('/team/health');
  await say('after logging out');
  ws.close();
} finally {
  edge.kill();
  await sleep(500);
  rmSync(profile, { recursive: true, force: true });
}
