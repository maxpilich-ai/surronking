// Usage: node gate-probe.mjs <old-site base URL> <folder for screenshots>
//   e.g. node gate-probe.mjs http://127.0.0.1:8095 some-temp-folder
// Windows only as written (Edge path). Blocks Stripe, FormSubmit and Google; ticks nothing.
// Measures the old site's entry gate (before Enter Site) at each size.
import { spawn } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
const [base, out] = process.argv.slice(2);
const SIZES = [[320,568,1],[390,844,1],[430,932,1],[768,1024,1],[1024,768,1],[1024,1366,1],[1280,800,0],[1440,900,0],[1920,1080,0],[2560,1440,0],[3840,2160,0],[568,320,1],[844,390,1]];
const profile = mkdtempSync(path.join(tmpdir(), 'edge-gate-'));
const edge = spawn('C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe', ['--headless=new','--remote-debugging-port=9223',`--user-data-dir=${profile}`,'--no-first-run','--mute-audio','--hide-scrollbars','about:blank'], { stdio: 'ignore' });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let t; for (let i = 0; i < 60 && !t; i++) { try { t = (await (await fetch('http://127.0.0.1:9223/json/list')).json()).find((x) => x.type === 'page'); } catch { await sleep(250); } }
const ws = new WebSocket(t.webSocketDebuggerUrl); await new Promise((r) => ws.addEventListener('open', r));
let id = 0; const wait = new Map();
ws.addEventListener('message', (e) => { const m = JSON.parse(e.data); if (m.id && wait.has(m.id)) { wait.get(m.id)(m); wait.delete(m.id); } });
const send = (method, params = {}) => new Promise((r) => { const n = ++id; wait.set(n, r); ws.send(JSON.stringify({ id: n, method, params })); });
await send('Network.enable');
await send('Network.setBlockedURLs', { urls: ['*stripe.com*','*formsubmit*','*google*','*gstatic*'] });
try {
  for (const [w, h, touch] of SIZES) {
    await send('Emulation.setDeviceMetricsOverride', { width: w, height: h, deviceScaleFactor: 1, mobile: !!touch });
    await send('Page.navigate', { url: base + '/' }); await sleep(2500);
    const r = (await send('Runtime.evaluate', { returnByValue: true, expression: `(() => {
      const g = document.querySelector('.entry-gate'), t = document.querySelector('.entry-gate .entry-text'), b = document.getElementById('entryGateBtn');
      const gr = g.getBoundingClientRect(), tr = t.getBoundingClientRect(), br = b.getBoundingClientRect();
      const cs = getComputedStyle(t);
      return { gateTop: Math.round(gr.top), gateBottom: Math.round(gr.bottom), vh: innerHeight, btnVisible: br.top >= 0 && br.bottom <= innerHeight,
        textBox: Math.round(tr.top)+'-'+Math.round(tr.bottom), textScrolls: t.scrollHeight > t.clientHeight, textFull: t.scrollHeight, textShown: t.clientHeight,
        fontPx: cs.fontSize, overflowY: cs.overflowY, endsWith: t.textContent.trim().slice(-60) };
    })()` })).result.result.value;
    console.log(`${w}x${h}`, JSON.stringify(r));
    if ([320, 1440, 568].includes(w)) { const s = await send('Page.captureScreenshot', { format: 'png' }); writeFileSync(path.join(out, `gate-${w}x${h}.png`), Buffer.from(s.result.data, 'base64')); }
  }
} finally { ws.close(); edge.kill(); await sleep(800); try { rmSync(profile, { recursive: true, force: true }); } catch {} }
