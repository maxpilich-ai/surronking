// Logs in to a copy's /team in a real (headless) Edge, the way the owner will:
// one wrong password, then the right one, then log out. Proves the browser keeps
// the __Host- Secure login cookie on that address, and saves phone-width
// screenshots. The password is read from a file and never printed.
// Usage: node notes/2026-12-09-team-login/browser-login.mjs <site-url> <email> <password-file> <out-folder> [start-at-ISO-time]
import { spawn } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';

const [site, email, passwordFile, outDir, startAt] = process.argv.slice(2);
const password = readFileSync(passwordFile, 'utf8').trim();
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
if (startAt) { const wait = Date.parse(startAt) - Date.now(); if (wait > 0) { console.log(`waiting ${Math.ceil(wait / 1000)} s for the pause to end`); await sleep(wait); } }
const EDGE = process.platform === 'win32' ? 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe' : 'microsoft-edge';
const PORT = 9224;
const profile = mkdtempSync(path.join(tmpdir(), 'edge-login-'));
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
  const settle = async () => { await sleep(400); for (let i = 0; i < 50 && (await js('document.readyState')) !== 'complete'; i++) await sleep(100); await sleep(200); };
  const shot = async (name) => {
    const { data } = await send('Page.captureScreenshot', { format: 'png', captureBeyondViewport: true });
    writeFileSync(path.join(outDir, name), Buffer.from(data, 'base64'));
  };
  const where = async () => `${await js('location.pathname')} | ${await js("(document.querySelector('[role=alert]')?.innerText || document.querySelector('main p')?.innerText || '').trim()")}`;
  const submit = async (pw) => {
    await js(`(() => { document.querySelector('#email').value = ${JSON.stringify(email)}; document.querySelector('#password').value = ${JSON.stringify(pw)}; document.querySelector('form[action="/team/login"]').requestSubmit(); return true; })()`);
    await settle();
  };
  mkdirSync(outDir, { recursive: true });
  await send('Page.enable');
  await send('Emulation.setDeviceMetricsOverride', { width: 390, height: 844, deviceScaleFactor: 2, mobile: true });

  await send('Page.navigate', { url: `${site}/team` }); await settle();
  console.log('1 open /team:            ', await where()); await shot('1-login-390.png');
  await submit(`${password}-wrong`);
  console.log('2 wrong password:        ', await where()); await shot('2-wrong-390.png');
  await submit(password);
  console.log('3 right password:        ', await where()); await shot('3-team-390.png');
  const cookies = (await send('Network.getCookies', { urls: [site] })).cookies.map((c) => `${c.name} httpOnly=${c.httpOnly} secure=${c.secure} sameSite=${c.sameSite}`);
  console.log('  cookie kept by Edge:   ', cookies.join('; ') || 'NONE');
  await send('Page.navigate', { url: `${site}/team` }); await settle();
  console.log('4 open /team again:      ', await where());
  await js("document.querySelector('form[action=\"/team/logout\"]').requestSubmit(), true"); await settle();
  console.log('5 log out:               ', await where());
  await send('Page.navigate', { url: `${site}/team` }); await settle();
  console.log('6 /team after logging out:', await where());
  ws.close();
} finally {
  edge.kill();
  await sleep(500);
  rmSync(profile, { recursive: true, force: true });
}
