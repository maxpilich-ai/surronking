// The temporary checkout page, shown when a copy has no Stripe keys: press Buy
// on a bike page and screenshot where it lands, at phone and computer width.
// Usage: node notes/2026-12-08-master-audit/fallback.mjs <site-url> <out-folder>
import { spawn } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
const [base, out] = process.argv.slice(2); mkdirSync(out, { recursive: true });
const EDGE = process.platform === 'win32' ? 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe' : 'microsoft-edge';
const PORT = 9230, profile = mkdtempSync(path.join(tmpdir(), 'edge-shot-'));
const edge = spawn(EDGE, ['--headless=new', `--remote-debugging-port=${PORT}`, `--user-data-dir=${profile}`, '--no-first-run', '--hide-scrollbars', 'about:blank'], { stdio: 'ignore' });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
try {
  let t; for (let i = 0; i < 60 && !t; i++) { try { t = (await (await fetch(`http://127.0.0.1:${PORT}/json/list`)).json()).find((x) => x.type === 'page'); } catch { await sleep(250); } }
  const ws = new WebSocket(t.webSocketDebuggerUrl); await new Promise((r) => { ws.onopen = r; });
  let id = 0; const w = new Map(); ws.onmessage = (m) => { const x = JSON.parse(m.data); if (x.id && w.has(x.id)) { w.get(x.id)(x.result); w.delete(x.id); } };
  const send = (method, params = {}) => new Promise((r) => { const n = ++id; w.set(n, r); ws.send(JSON.stringify({ id: n, method, params })); });
  const js = async (e) => (await send('Runtime.evaluate', { expression: e, awaitPromise: true, returnByValue: true })).result.value;
  for (const [width, height, scale] of [[390, 844, 2], [1440, 900, 1]]) {
    await send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: scale, mobile: width < 600 });
    await send('Page.navigate', { url: `${base}/bikes/light-bee-x-2026` }); await sleep(1500);
    await js(`document.querySelector('input[name=colour][value=Purple]').click(); document.querySelector('form.bike-page button[type=submit]').click()`);
    await sleep(2500);
    console.log(`${width}: landed on ${await js('location.pathname')}; says: ${await js(`document.querySelector('main')?.innerText.replace(/\s+/g, ' ').slice(0, 400)`)}`);
    const h = await js('document.documentElement.scrollHeight');
    const s = await send('Page.captureScreenshot', { format: 'png', captureBeyondViewport: true, clip: { x: 0, y: 0, width, height: h, scale: 1 } });
    writeFileSync(path.join(out, `checkout-fallback-${width}.png`), Buffer.from(s.data, 'base64'));
  }
  ws.close();
} finally { edge.kill(); await sleep(400); rmSync(profile, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 }); }
