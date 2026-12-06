// Makes a smaller web copy of a supplier photo with headless Edge (no image
// library needed): draws it on a canvas at the new width, keeps transparency,
// saves WebP. Also prints the average colour of the bike's painted parts
// (opaque, saturated or dark pixels) to help pick a swatch.
// Usage: node resize.mjs <in.png> <out.webp> <width> [quality 0-1]
// Windows only as written (Edge path); it's a one-off helper, not app code.
import { spawn } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';

const [input, output, widthArg, qualityArg] = process.argv.slice(2);
const width = Number(widthArg);
const quality = Number(qualityArg ?? 0.9);
const profile = mkdtempSync(path.join(tmpdir(), 'edge-resize-'));
const edge = spawn('C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
  ['--headless=new', '--remote-debugging-port=9223', `--user-data-dir=${profile}`, '--no-first-run', 'about:blank'], { stdio: 'ignore' });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
try {
  let t;
  for (let i = 0; i < 40 && !t; i++) {
    try { t = (await (await fetch('http://127.0.0.1:9223/json/list')).json()).find((x) => x.type === 'page'); } catch { await sleep(250); }
  }
  const ws = new WebSocket(t.webSocketDebuggerUrl);
  await new Promise((r) => ws.addEventListener('open', r));
  let id = 0; const waiting = new Map();
  ws.addEventListener('message', (e) => { const m = JSON.parse(e.data); if (waiting.has(m.id)) { waiting.get(m.id)(m); waiting.delete(m.id); } });
  const send = (method, params) => new Promise((r) => { const n = ++id; waiting.set(n, r); ws.send(JSON.stringify({ id: n, method, params })); });
  const b64 = readFileSync(input).toString('base64');
  const r = await send('Runtime.evaluate', { returnByValue: true, awaitPromise: true, expression: `(async () => {
    const im = new Image(); im.src = 'data:image/png;base64,${b64}'; await im.decode();
    const w = ${width}, h = Math.round(im.naturalHeight * w / im.naturalWidth);
    const c = document.createElement('canvas'); c.width = w; c.height = h;
    const g = c.getContext('2d'); g.imageSmoothingQuality = 'high'; g.drawImage(im, 0, 0, w, h);
    // Average of the strongly coloured pixels (the paint, not tyres, metal or
    // background), grouped by rough hue so two-colour graphics stay apart.
    const d = g.getImageData(0, 0, w, h).data; const groups = {};
    for (let i = 0; i < d.length; i += 4) {
      if (d[i + 3] < 250) continue;
      const [r, gr, b] = [d[i], d[i + 1], d[i + 2]];
      const max = Math.max(r, gr, b), min = Math.min(r, gr, b);
      if (max - min < 90) continue;
      let hue = max === r ? (gr - b) / (max - min) : max === gr ? 2 + (b - r) / (max - min) : 4 + (r - gr) / (max - min);
      hue = Math.round(((hue * 60 + 360) % 360) / 30) * 30 % 360;
      const k = groups[hue] ??= { r: 0, g: 0, b: 0, n: 0 }; k.r += r; k.g += gr; k.b += b; k.n++;
    }
    const hex = (v, n) => Math.round(v / n).toString(16).padStart(2, '0');
    const total = Object.values(groups).reduce((s, k) => s + k.n, 0);
    const avg = Object.entries(groups).filter(([, k]) => k.n > total * 0.1).sort((a, b) => b[1].n - a[1].n)
      .map(([hue, k]) => '#' + hex(k.r, k.n) + hex(k.g, k.n) + hex(k.b, k.n) + ' (hue ' + hue + ', ' + Math.round(100 * k.n / total) + '%)').join(', ');
    return { w, h, avg, data: c.toDataURL('image/webp', ${quality}).split(',')[1] };
  })()` });
  const v = r.result.result.value;
  writeFileSync(output, Buffer.from(v.data, 'base64'));
  console.log(`${path.basename(output)}: ${v.w}x${v.h}, ${Math.round(Buffer.from(v.data, 'base64').length / 1024)} KB, average paint colour ${v.avg}`);
  ws.close();
} finally {
  edge.kill(); await sleep(800); try { rmSync(profile, { recursive: true, force: true }); } catch {}
}
