// Old site: opens and closes every pop-up (cart, phone menu, policy, email,
// entry gate terms) and checks the page can still scroll afterwards. The old
// code counts open pop-ups (lockBody/unlockBody); a missed close leaves the
// page frozen. Run: node overlay-check.mjs http://127.0.0.1:8095/
import { spawn } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
const site = process.argv[2];
const profile = mkdtempSync(path.join(tmpdir(), 'edge-test-'));
const edge = spawn('C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe', ['--headless=new', '--remote-debugging-port=9222', `--user-data-dir=${profile}`, '--no-first-run', '--mute-audio', 'about:blank'], { stdio: 'ignore' });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
try {
  let t; for (let i = 0; i < 60 && !t; i++) { try { t = (await (await fetch('http://127.0.0.1:9222/json/list')).json()).find((x) => x.type === 'page'); } catch { await sleep(250); } }
  const ws = new WebSocket(t.webSocketDebuggerUrl); await new Promise((r) => ws.addEventListener('open', r));
  let id = 0; const w = new Map(); const errors = [];
  ws.addEventListener('message', (e) => { const m = JSON.parse(e.data); if (w.has(m.id)) { w.get(m.id)(m); w.delete(m.id); } if (m.method === 'Runtime.exceptionThrown') errors.push(m.params.exceptionDetails.exception?.description?.split('\n')[0]); });
  const send = (method, params = {}) => new Promise((r) => { const n = ++id; w.set(n, r); ws.send(JSON.stringify({ id: n, method, params })); });
  const js = async (e) => (await send('Runtime.evaluate', { expression: e, returnByValue: true, awaitPromise: true })).result.result.value;
  await send('Runtime.enable'); await send('Network.enable');
  await send('Network.setBlockedURLs', { urls: ['*stripe.com*', '*formsubmit*', '*google*', '*gstatic*'] });
  await send('Page.addScriptToEvaluateOnNewDocument', { source: 'window.open = () => null;' });
  for (const [label, size] of [['phone', { width: 390, height: 844, deviceScaleFactor: 1, mobile: true }], ['computer', { width: 1440, height: 900, deviceScaleFactor: 1, mobile: false }]]) {
    await send('Emulation.setDeviceMetricsOverride', size);
    await send('Page.navigate', { url: site }); await sleep(2500);
    const out = await js(`(async () => {
      const wait = (ms) => new Promise((r) => setTimeout(r, ms));
      const canScroll = () => { const before = scrollY; scrollTo({ top: before + 300, behavior: 'instant' }); const moved = scrollY !== before; scrollTo({ top: before, behavior: 'instant' }); return moved && getComputedStyle(document.body).overflow !== 'hidden' && getComputedStyle(document.body).position !== 'fixed'; };
      const rows = [];
      // Entry gate: open the terms from the gate, close them, then enter.
      openPolicy('terms'); await wait(300); closePolicy(); await wait(300);
      document.getElementById('entryGateBtn').click(); await wait(800);
      rows.push('entry gate: terms opened+closed, then Enter Site -> page scrolls: ' + canScroll());
      const pairs = [
        ['cart', () => toggleCart(), () => toggleCart()],
        ['phone menu', () => toggleMenu(), () => closeMenu()],
        ['shipping policy', () => openPolicy('shipping'), () => closePolicy()],
        ['terms', () => openPolicy('terms'), () => closePolicy()],
        ['email pop-up', () => showEmailIntercept(), () => closeEmailIntercept()],
      ];
      for (const [name, open, close] of pairs) {
        open(); await wait(400); const lockedWhileOpen = !canScroll(); close(); await wait(400);
        rows.push(name + ': locked while open: ' + lockedWhileOpen + ', scrolls after closing: ' + canScroll());
      }
      // Two at once: cart, then a policy from inside it, closed in reverse order.
      toggleCart(); await wait(300); openPolicy('returns'); await wait(300); closePolicy(); await wait(300); toggleCart(); await wait(400);
      rows.push('cart + policy together, both closed: scrolls: ' + canScroll());
      // Escape key closes things?
      openPolicy('privacy'); await wait(300); document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true })); await wait(400);
      rows.push('policy + Escape key: closed: ' + (getComputedStyle(document.getElementById('policyModal') || document.body).display === 'none' || !document.querySelector('.policy-overlay.active, .policy-modal.active')) + ', scrolls: ' + canScroll());
      return rows;
    })()`);
    console.log(`\n${label}:\n  ` + (Array.isArray(out) ? out.join('\n  ') : JSON.stringify(out)));
  }
  console.log(errors.length ? '\nJS errors: ' + errors.join(' | ') : '\nno JavaScript errors');
  ws.close();
} catch (e) { console.log('STOPPED: ' + e.message); }
edge.kill(); await sleep(1000); try { rmSync(profile, { recursive: true, force: true }); } catch {}
