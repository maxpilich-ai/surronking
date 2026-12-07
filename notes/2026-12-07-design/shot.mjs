// Full-page screenshots at true phone and computer widths (handbook, Module 8,
// the review loop). Headless Edge cannot make a window narrower than about
// 500 pixels, so the width is set with the DevTools protocol instead.
//
// Usage: node notes/2026-12-07-design/shot.mjs <url> <out-folder> [name]
//   writes <name>-390.png (phone, 2x) and <name>-1440.png (computer).
// One headless browser at a time; it is closed at the end.
import { spawn } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';

const [url, outDir, name = 'page'] = process.argv.slice(2);
if (!url || !outDir) {
  console.error('Usage: node shot.mjs <url> <out-folder> [name]');
  process.exit(1);
}
const EDGE = process.platform === 'win32'
  ? 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe'
  : 'microsoft-edge';
const PORT = 9223;
const profile = mkdtempSync(path.join(tmpdir(), 'edge-shot-'));
const edge = spawn(EDGE, ['--headless=new', `--remote-debugging-port=${PORT}`, `--user-data-dir=${profile}`, '--no-first-run', '--hide-scrollbars', 'about:blank'], { stdio: 'ignore' });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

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
  const events = [];
  ws.onmessage = (m) => {
    const msg = JSON.parse(m.data);
    if (msg.id && waiting.has(msg.id)) { waiting.get(msg.id)(msg); waiting.delete(msg.id); } else if (msg.method) events.push(msg.method);
  };
  const send = (method, params = {}) => new Promise((resolve, reject) => {
    const n = ++id;
    waiting.set(n, (msg) => (msg.error ? reject(new Error(`${method}: ${msg.error.message}`)) : resolve(msg.result)));
    ws.send(JSON.stringify({ id: n, method, params }));
  });
  await send('Page.enable');
  mkdirSync(outDir, { recursive: true });
  for (const [width, height, scale, mobile] of [[390, 844, 2, true], [1440, 900, 1, false]]) {
    await send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: scale, mobile });
    events.length = 0;
    await send('Page.navigate', { url });
    for (let i = 0; i < 80 && !events.includes('Page.loadEventFired'); i++) await sleep(100);
    await send('Runtime.evaluate', { expression: 'document.fonts.ready.then(() => true)', awaitPromise: true });
    // Scroll through the page like a visitor, so photos that load late (loading="lazy") appear.
    await send('Runtime.evaluate', {
      expression: `(async () => {
        for (let y = 0; y < document.documentElement.scrollHeight; y += innerHeight / 2) { scrollTo(0, y); await new Promise(r => setTimeout(r, 120)); }
        scrollTo(0, 0);
        // Wait for the photos a visitor can see (hidden ones, e.g. other colours, never load), at most 10 s.
        const visible = [...document.images].filter(i => i.offsetParent !== null && !i.complete);
        await Promise.race([
          Promise.all(visible.map(i => new Promise(r => { i.onload = i.onerror = r; }))),
          new Promise(r => setTimeout(r, 10000)),
        ]);
      })()`,
      awaitPromise: true,
    });
    await sleep(300);
    const { result } = await send('Runtime.evaluate', { expression: 'JSON.stringify([document.documentElement.scrollWidth, document.documentElement.scrollHeight])' });
    const [scrollWidth, fullHeight] = JSON.parse(result.value);
    const fonts = (await send('Runtime.evaluate', { expression: '[...document.fonts].filter(f => f.status === "loaded").map(f => f.family + " " + f.weight).join(", ")' })).result.value;
    const shot = await send('Page.captureScreenshot', { format: 'png', captureBeyondViewport: true, clip: { x: 0, y: 0, width, height: fullHeight, scale: 1 } });
    const file = path.join(outDir, `${name}-${width}.png`);
    writeFileSync(file, Buffer.from(shot.data, 'base64'));
    console.log(`${file}  ${width}x${fullHeight}${scrollWidth > width ? `  WIDER THAN SCREEN: ${scrollWidth}px` : ''}  fonts: ${fonts || 'none loaded'}`);
  }
  ws.close();
} finally {
  edge.kill();
  await sleep(300);
  rmSync(profile, { recursive: true, force: true });
}
