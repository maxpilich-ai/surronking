// Double-clicks "Send message" on a copy's contact form in headless Edge and
// reports what the button showed and where the browser ended up. Stage only:
// the form sends email (printed on stage). The stage log then shows how many went.
// Usage: node notes/2026-12-09-contact-double/double-click.mjs http://localhost:8081
import { spawn } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';

const site = process.argv[2] ?? '';
if (!/^http:\/\/(localhost|127\.0\.0\.1):8081$/.test(site)) { console.error('Stage only: give http://localhost:8081'); process.exit(1); }
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const EDGE = process.platform === 'win32' ? 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe' : 'microsoft-edge';
const PORT = 9224;
const profile = mkdtempSync(path.join(tmpdir(), 'edge-double-'));
const edge = spawn(EDGE, ['--headless=new', `--remote-debugging-port=${PORT}`, `--user-data-dir=${profile}`, '--no-first-run', 'about:blank'], { stdio: 'ignore' });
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
  const send = (method, params = {}) => new Promise((resolve) => { const n = ++id; waiting.set(n, (msg) => resolve(msg.result)); ws.send(JSON.stringify({ id: n, method, params })); });
  const js = async (expression) => (await send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true }))?.result?.value;
  await send('Page.navigate', { url: `${site}/contact` }); await sleep(1500);
  await js(`(() => { document.querySelector('#name').value = 'Browser Double'; document.querySelector('#email').value = 'browser-double@example.com'; document.querySelector('#message').value = 'Double click test ' + Date.now(); return true; })()`);
  // Two real mouse clicks on the button, 80 ms apart.
  const box = await js(`(() => { document.querySelector('button.send').scrollIntoView({ block: 'center' }); const r = document.querySelector('button.send').getBoundingClientRect(); return [r.x + r.width / 2, r.y + r.height / 2]; })()`);
  for (let k = 0; k < 2; k++) {
    await send('Input.dispatchMouseEvent', { type: 'mousePressed', x: box[0], y: box[1], button: 'left', clickCount: k + 1 });
    await send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: box[0], y: box[1], button: 'left', clickCount: k + 1 });
    if (k === 0) console.log('button after first click:', await js(`document.querySelector('button.send')?.textContent`));
    await sleep(80);
  }
  await sleep(2500);
  console.log('ended on:', await js('location.pathname + location.search'), '|', await js(`document.querySelector('#result')?.innerText`));
  ws.close();
} finally {
  edge.kill();
  await sleep(500);
  rmSync(profile, { recursive: true, force: true });
}
