// Opens each Stripe payment link in headless Edge and READS the page: product
// name, price, and any extra fields (e.g. colour). It never types, clicks or
// pays. Run: node stripe-check.mjs
import { spawn } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';

const links = {
  '2026 Light Bee X (products.ts: $4,500)': 'https://buy.stripe.com/fZu7sK8crbp19xP59K5gc09',
  '2026 Ultra Bee X HP (products.ts: $5,900)': 'https://buy.stripe.com/dRm9ASfET78L9xPgSs5gc08',
  '2026 Hyper Bee X (products.ts: $3,100)': 'https://buy.stripe.com/3cI3cu1O3akX9xPgSs5gc07',
  '2025 Light Bee X (owner turned off)': 'https://buy.stripe.com/28EdR8eAP8cP6lD1Xy5gc02',
  '2025 Ultra Bee (owner turned off)': 'https://buy.stripe.com/4gM7sK9gvct5cK1gSs5gc01',
  '2025 Hyper Bee (owner turned off)': 'https://buy.stripe.com/4gM00idwL2Sv6lD0Tu5gc00',
};
const profile = mkdtempSync(path.join(tmpdir(), 'edge-test-'));
const edge = spawn('C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe', ['--headless=new', '--remote-debugging-port=9222', `--user-data-dir=${profile}`, '--no-first-run', 'about:blank'], { stdio: 'ignore' });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
try {
  let t; for (let i = 0; i < 60 && !t; i++) { try { t = (await (await fetch('http://127.0.0.1:9222/json/list')).json()).find((x) => x.type === 'page'); } catch { await sleep(250); } }
  const ws = new WebSocket(t.webSocketDebuggerUrl); await new Promise((r) => ws.addEventListener('open', r));
  let id = 0; const w = new Map();
  ws.addEventListener('message', (e) => { const m = JSON.parse(e.data); if (w.has(m.id)) { w.get(m.id)(m); w.delete(m.id); } });
  const send = (method, params = {}) => new Promise((r) => { const n = ++id; w.set(n, r); ws.send(JSON.stringify({ id: n, method, params })); });
  await send('Emulation.setDeviceMetricsOverride', { width: 1280, height: 1000, deviceScaleFactor: 1, mobile: false });
  for (const [label, url] of Object.entries(links)) {
    await send('Page.navigate', { url });
    await sleep(9000);
    const r = await send('Runtime.evaluate', { returnByValue: true, expression: `(() => {
      const text = document.body.innerText.replace(/\\n{2,}/g, '\\n').trim();
      const fields = [...document.querySelectorAll('label, legend')].map((l) => l.textContent.trim()).filter(Boolean);
      return { finalUrl: location.href.split('#')[0].slice(0, 80), text: text.slice(0, 700), fields: [...new Set(fields)].slice(0, 25) };
    })()` });
    const v = r.result.result.value;
    console.log(`\n=== ${label}\n${url}\nopened: ${v.finalUrl}\nform fields: ${v.fields.join(' | ') || 'none'}\npage text (start):\n${v.text}`);
  }
  ws.close();
} catch (e) { console.log('STOPPED: ' + e.message); }
edge.kill(); await sleep(1000); try { rmSync(profile, { recursive: true, force: true }); } catch {}
