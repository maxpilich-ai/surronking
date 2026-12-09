// On every bike page, clicks each colour and records which photo is visible.
// It must be the photo products.ts lists for that colour, and only one.
// Usage: node notes/2026-12-08-master-audit/colour-switch.mjs <site-url>
import { spawn } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { products } from '../../src/data/products.ts';
const base = process.argv[2] ?? 'http://localhost:8081';
const EDGE = process.platform === 'win32' ? 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe' : 'microsoft-edge';
const PORT = 9229, profile = mkdtempSync(path.join(tmpdir(), 'edge-shot-'));
const edge = spawn(EDGE, ['--headless=new', `--remote-debugging-port=${PORT}`, `--user-data-dir=${profile}`, '--no-first-run', 'about:blank'], { stdio: 'ignore' });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let bad = 0;
try {
  let t; for (let i = 0; i < 60 && !t; i++) { try { t = (await (await fetch(`http://127.0.0.1:${PORT}/json/list`)).json()).find((x) => x.type === 'page'); } catch { await sleep(250); } }
  const ws = new WebSocket(t.webSocketDebuggerUrl); await new Promise((r) => { ws.onopen = r; });
  let id = 0; const w = new Map(); ws.onmessage = (m) => { const x = JSON.parse(m.data); if (x.id && w.has(x.id)) { w.get(x.id)(x.result); w.delete(x.id); } };
  const send = (method, params = {}) => new Promise((r) => { const n = ++id; w.set(n, r); ws.send(JSON.stringify({ id: n, method, params })); });
  const js = async (e) => (await send('Runtime.evaluate', { expression: e, awaitPromise: true, returnByValue: true })).result.value;
  for (const width of [390, 1440]) {
    await send('Emulation.setDeviceMetricsOverride', { width, height: 900, deviceScaleFactor: 1, mobile: width < 600 });
    for (const p of products) {
      await send('Page.navigate', { url: `${base}/bikes/${p.slug}` }); await sleep(1500);
      const def = await js(`document.querySelector('input[name=colour]:checked').value`);
      const expectedDefault = p.defaultColour ?? p.colours[0].name;
      if (def !== expectedDefault) { bad++; console.log(`  WRONG DEFAULT ${p.slug}: ${def}, expected ${expectedDefault}`); }
      for (const c of p.colours) {
        await js(`document.querySelector('input[name=colour][value="${c.name}"]').click()`); await sleep(300);
        const shown = await js(`[...document.querySelectorAll('.gallery .shot')].filter(f => getComputedStyle(f).display !== 'none').map(f => (f.querySelector('img')?.getAttribute('src') ?? 'placeholder') + ' | ' + (f.querySelector('img')?.alt ?? ''))`);
        const ok = shown.length === 1 && shown[0].startsWith(c.photo?.src ?? 'placeholder');
        if (!ok) bad++;
        console.log(`${ok ? 'ok ' : 'BAD'} ${width} ${p.slug} ${c.name}: ${shown.join(' ; ')}`);
      }
    }
  }
  ws.close();
} finally { edge.kill(); await sleep(400); rmSync(profile, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 }); }
console.log(bad ? `${bad} problem(s)` : 'every colour shows its own photo');
