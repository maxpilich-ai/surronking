// Page weight as a phone downloads it (handbook Module 8: home page under 1 MB).
// Opens the page in headless Edge at 390x844, scrolls to the end so lazy photos
// load, and adds up the bytes that came over the network, by kind.
// Usage: node notes/2026-12-07-design/weight.mjs <url>
import { spawn } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';

const url = process.argv[2];
if (!url) { console.error('Usage: node weight.mjs <url>'); process.exit(1); }
const EDGE = process.platform === 'win32' ? 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe' : 'microsoft-edge';
const PORT = 9226;
const profile = mkdtempSync(path.join(tmpdir(), 'edge-shot-'));
const edge = spawn(EDGE, ['--headless=new', `--remote-debugging-port=${PORT}`, `--user-data-dir=${profile}`, '--no-first-run', 'about:blank'], { stdio: 'ignore' });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
try {
  let target;
  for (let i = 0; i < 60 && !target; i++) {
    try { target = (await (await fetch(`http://127.0.0.1:${PORT}/json/list`)).json()).find((t) => t.type === 'page'); } catch { await sleep(250); }
  }
  const ws = new WebSocket(target.webSocketDebuggerUrl);
  await new Promise((r) => { ws.onopen = r; });
  let id = 0; const waiting = new Map(); const types = new Map(); const bytes = new Map();
  ws.onmessage = (m) => {
    const msg = JSON.parse(m.data);
    if (msg.id && waiting.has(msg.id)) { waiting.get(msg.id)(msg.result); waiting.delete(msg.id); }
    if (msg.method === 'Network.responseReceived') types.set(msg.params.requestId, `${msg.params.type} ${msg.params.response.url}`);
    if (msg.method === 'Network.loadingFinished') bytes.set(msg.params.requestId, msg.params.encodedDataLength);
  };
  const send = (method, params = {}) => new Promise((r) => { const n = ++id; waiting.set(n, r); ws.send(JSON.stringify({ id: n, method, params })); });
  await send('Network.enable');
  await send('Network.setCacheDisabled', { cacheDisabled: true });
  await send('Emulation.setDeviceMetricsOverride', { width: 390, height: 844, deviceScaleFactor: 3, mobile: true });
  await send('Page.navigate', { url });
  await sleep(3000);
  await send('Runtime.evaluate', { expression: `(async () => { for (let y = 0; y < document.documentElement.scrollHeight; y += 400) { scrollTo(0, y); await new Promise(r => setTimeout(r, 150)); } })()`, awaitPromise: true });
  await sleep(2500);
  const byKind = {}; let total = 0;
  for (const [rid, b] of bytes) {
    const [kind, u] = (types.get(rid) ?? 'Other ?').split(' ');
    byKind[kind] = (byKind[kind] ?? 0) + b; total += b;
    if (kind === 'Image') console.log(`  ${(b / 1024).toFixed(0).padStart(5)} KB  ${new URL(u).pathname}`);
  }
  console.log(Object.entries(byKind).map(([k, b]) => `${k} ${(b / 1024).toFixed(0)} KB`).join(', '));
  console.log(`TOTAL ${(total / 1024).toFixed(0)} KB (phone at 3x, after scrolling to the end)`);
  ws.close();
} finally {
  edge.kill(); await sleep(400); rmSync(profile, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 });
}
