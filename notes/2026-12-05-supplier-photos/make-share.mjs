// Makes the 1200x630 JPEG used for Google/link previews (og:image) from a
// supplier photo: the bike centred on a light background (transparent PNGs
// turn black in some preview apps). Uses headless Edge's canvas.
// Usage: node make-share.mjs <in.png> <out.jpg>
import { spawn } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
const [input, output] = process.argv.slice(2);
const profile = mkdtempSync(path.join(tmpdir(), 'edge-share-'));
const edge = spawn('C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe', ['--headless=new', '--remote-debugging-port=9223', `--user-data-dir=${profile}`, '--no-first-run', 'about:blank'], { stdio: 'ignore' });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
try {
  let t; for (let i = 0; i < 40 && !t; i++) { try { t = (await (await fetch('http://127.0.0.1:9223/json/list')).json()).find((x) => x.type === 'page'); } catch { await sleep(250); } }
  const ws = new WebSocket(t.webSocketDebuggerUrl); await new Promise((r) => ws.addEventListener('open', r));
  let id = 0; const w = new Map(); ws.addEventListener('message', (e) => { const m = JSON.parse(e.data); if (w.has(m.id)) { w.get(m.id)(m); w.delete(m.id); } });
  const send = (method, params) => new Promise((r) => { const n = ++id; w.set(n, r); ws.send(JSON.stringify({ id: n, method, params })); });
  const b64 = readFileSync(input).toString('base64');
  const r = await send('Runtime.evaluate', { returnByValue: true, awaitPromise: true, expression: `(async () => {
    const im = new Image(); im.src = 'data:image/png;base64,${b64}'; await im.decode();
    const c = document.createElement('canvas'); c.width = 1200; c.height = 630;
    const g = c.getContext('2d'); g.fillStyle = '#f4f4f6'; g.fillRect(0, 0, 1200, 630);
    const s = Math.min(1140 / im.naturalWidth, 590 / im.naturalHeight);
    const w = im.naturalWidth * s, h = im.naturalHeight * s;
    g.imageSmoothingQuality = 'high'; g.drawImage(im, (1200 - w) / 2, (630 - h) / 2, w, h);
    return c.toDataURL('image/jpeg', 0.85).split(',')[1];
  })()` });
  writeFileSync(output, Buffer.from(r.result.result.value, 'base64'));
  console.log(`${output}: 1200x630, ${Math.round(readFileSync(output).length / 1024)} KB`);
  ws.close();
} finally { edge.kill(); await sleep(800); try { rmSync(profile, { recursive: true, force: true }); } catch {} }
