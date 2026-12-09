// Screen-sized screenshots at several scroll positions, as a visitor sees them
// (sticky parts like the Buy bar and the bike photo show where they really are,
// which a full-page screenshot can't show).
// Usage: node notes/2026-12-07-design/scrollshots.mjs <url> <out-folder> [name]
//   writes <name>-390-<n>.png (phone, 2x) and <name>-1440-<n>.png at the top,
//   a third and two thirds of the way down, and the very end.
import { spawn } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';

const [url, outDir, name = 'page'] = process.argv.slice(2);
if (!url || !outDir) { console.error('Usage: node scrollshots.mjs <url> <out-folder> [name]'); process.exit(1); }
const EDGE = process.platform === 'win32' ? 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe' : 'microsoft-edge';
const PORT = 9227;
const profile = mkdtempSync(path.join(tmpdir(), 'edge-shot-'));
const edge = spawn(EDGE, ['--headless=new', `--remote-debugging-port=${PORT}`, `--user-data-dir=${profile}`, '--no-first-run', '--hide-scrollbars', 'about:blank'], { stdio: 'ignore' });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
mkdirSync(outDir, { recursive: true });
try {
  let target;
  for (let i = 0; i < 60 && !target; i++) {
    try { target = (await (await fetch(`http://127.0.0.1:${PORT}/json/list`)).json()).find((t) => t.type === 'page'); } catch { await sleep(250); }
  }
  const ws = new WebSocket(target.webSocketDebuggerUrl);
  await new Promise((r) => { ws.onopen = r; });
  let id = 0; const waiting = new Map();
  ws.onmessage = (m) => { const msg = JSON.parse(m.data); if (msg.id && waiting.has(msg.id)) { waiting.get(msg.id)(msg.result); waiting.delete(msg.id); } };
  const send = (method, params = {}) => new Promise((r) => { const n = ++id; waiting.set(n, r); ws.send(JSON.stringify({ id: n, method, params })); });
  const js = async (expression) => (await send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true })).result.value;
  for (const [width, height, scale] of [[390, 844, 2], [1440, 900, 1]]) {
    await send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: scale, mobile: width < 600 });
    await send('Page.navigate', { url });
    await sleep(2500);
    await js('document.fonts.ready.then(() => true)');
    const max = await js('document.documentElement.scrollHeight - innerHeight');
    const stops = [...new Set([0, Math.round(max / 3), Math.round((2 * max) / 3), max])];
    for (const [n, y] of stops.entries()) {
      await js(`(async () => { scrollTo(0, ${y}); await new Promise(r => setTimeout(r, 400)); const imgs = [...document.images].filter(i => i.offsetParent && !i.complete); await Promise.race([Promise.all(imgs.map(i => new Promise(r => { i.onload = i.onerror = r; }))), new Promise(r => setTimeout(r, 5000))]); })()`);
      const shot = await send('Page.captureScreenshot', { format: 'png' });
      const file = path.join(outDir, `${name}-${width}-${n + 1}.png`);
      writeFileSync(file, Buffer.from(shot.data, 'base64'));
      console.log(`${file}  scrolled to ${y} of ${max}`);
    }
  }
  ws.close();
} finally {
  edge.kill(); await sleep(400); rmSync(profile, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 });
}
