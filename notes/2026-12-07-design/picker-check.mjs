// Checks the colour picker on a bike page in a headless browser (Module 8, step 3):
// one photo shows, it changes with the colour, and the Buy form sends that colour.
// Usage: node notes/2026-12-07-design/picker-check.mjs  (stage copy on 8081 must be running)
import { spawn } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
const profile = mkdtempSync(path.join(tmpdir(), 'edge-shot-'));
const edge = spawn('C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe', ['--headless=new', '--remote-debugging-port=9224', `--user-data-dir=${profile}`, '--no-first-run', 'about:blank'], { stdio: 'ignore' });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
try {
  let t; for (let i = 0; i < 60 && !t; i++) { try { t = (await (await fetch('http://127.0.0.1:9224/json/list')).json()).find((x) => x.type === 'page'); } catch { await sleep(250); } }
  const ws = new WebSocket(t.webSocketDebuggerUrl); await new Promise((r) => (ws.onopen = r));
  let id = 0; const w = new Map(); ws.onmessage = (m) => { const d = JSON.parse(m.data); if (w.has(d.id)) { w.get(d.id)(d.result); w.delete(d.id); } };
  const send = (method, params = {}) => new Promise((r) => { const n = ++id; w.set(n, r); ws.send(JSON.stringify({ id: n, method, params })); });
  const ev = async (e) => (await send('Runtime.evaluate', { expression: e, awaitPromise: true, returnByValue: true })).result.value;
  await send('Page.navigate', { url: 'http://127.0.0.1:8081/bikes/ultra-bee-x-hp-2026' }); await sleep(2500);
  const shown = `[...document.querySelectorAll('.shot')].filter(s => getComputedStyle(s).display !== 'none').map(s => s.querySelector('img')?.alt)`;
  console.log('on open:', JSON.stringify(await ev(shown)));
  await ev(`document.querySelector('label[for="colour-1"]').click()`); await sleep(300);
  console.log('after clicking Carbon Black:', JSON.stringify(await ev(shown)), '| form colour =', await ev(`new FormData(document.querySelector('form.bike-page')).get('colour')`));
  ws.close();
} finally { edge.kill(); await sleep(300); rmSync(profile, { recursive: true, force: true }); }
