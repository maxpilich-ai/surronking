// Drives one test checkout on the STAGE copy through Stripe's real (test mode)
// payment page, in headless Edge (same approach as notes/2026-12-07-design/shot.mjs).
//
// Usage: node notes/2026-12-08-stripe-checkout/buy.mjs <mode> <out-folder> [card]
//   mode inspect  open Stripe's page, list the fields in its frames, screenshot it
//        pay      fill it in with the test card (default 4242 4242 4242 4242) and pay
//        abandon  open Stripe's page, then press its back arrow without paying
// Only ever points at http://localhost:8081 (stage, Stripe test keys).
// Stripe's form lives in frames from js.stripe.com, so each frame is driven
// through its own DevTools connection. One headless browser at a time; it is
// closed at the end.
import { spawn } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';

const [mode, outDir, card = '4242424242424242'] = process.argv.slice(2);
if (!['inspect', 'pay', 'abandon'].includes(mode) || !outDir) {
  console.error('Usage: node buy.mjs inspect|pay|abandon <out-folder> [card]');
  process.exit(1);
}
const STAGE = 'http://localhost:8081';
// BIKE, COLOUR, STATE, CITY, ZIP can be set in the environment to try other orders.
const BIKE = process.env.BIKE ?? 'hyper-bee-2026';
const COLOUR = process.env.COLOUR ?? 'Green';
const BUYER = {
  email: 'test.buyer@example.com', name: 'Test Buyer', phone: '6125550100',
  line1: '1 Test Street', city: process.env.CITY ?? 'Minneapolis', state: process.env.STATE ?? 'MN', zip: process.env.ZIP ?? '55401',
};

const EDGE = process.platform === 'win32' ? 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe' : 'microsoft-edge';
const PORT = 9224;
const profile = mkdtempSync(path.join(tmpdir(), 'edge-shot-'));
const edge = spawn(EDGE, ['--headless=new', `--remote-debugging-port=${PORT}`, `--user-data-dir=${profile}`, '--no-first-run', '--hide-scrollbars', 'about:blank'], { stdio: 'ignore' });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const targets = async () => (await (await fetch(`http://127.0.0.1:${PORT}/json/list`)).json());
mkdirSync(outDir, { recursive: true });
const open = [];

/** One DevTools connection (the page, or one frame). */
async function connect(wsUrl) {
  const ws = new WebSocket(wsUrl);
  await new Promise((resolve, reject) => { ws.onopen = resolve; ws.onerror = reject; });
  open.push(ws);
  let id = 0;
  const waiting = new Map();
  ws.onmessage = (m) => {
    const msg = JSON.parse(m.data);
    if (msg.id && waiting.has(msg.id)) { waiting.get(msg.id)(msg); waiting.delete(msg.id); }
  };
  const send = (method, params = {}) => new Promise((resolve, reject) => {
    const n = ++id;
    waiting.set(n, (msg) => (msg.error ? reject(new Error(`${method}: ${msg.error.message}`)) : resolve(msg.result)));
    ws.send(JSON.stringify({ id: n, method, params }));
  });
  const js = async (expression) => (await send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true })).result.value;
  /** Types into the field, as a person would. False if the field isn't there. */
  const type = async (selector, text) => {
    const ok = await js(`(() => { const el = document.querySelector(${JSON.stringify(selector)}); if (!el) return false; el.scrollIntoView({ block: 'center' }); el.focus(); el.select?.(); return true; })()`);
    if (!ok) return false;
    await send('Input.insertText', { text });
    await sleep(200);
    return true;
  };
  const choose = (selector, value) => js(`(() => { const s = document.querySelector(${JSON.stringify(selector)}); if (!s) return false; s.value = ${JSON.stringify(value)}; s.dispatchEvent(new Event('input', { bubbles: true })); s.dispatchEvent(new Event('change', { bubbles: true })); return s.value === ${JSON.stringify(value)}; })()`);
  return { send, js, type, choose };
}

/** The Stripe frame that contains the selector. */
async function frameWith(selector, seconds = 20) {
  for (let i = 0; i < seconds * 2; i++) {
    for (const t of (await targets()).filter((t) => t.type === 'iframe' && t.url.startsWith('https://js.stripe.com/'))) {
      const f = await connect(t.webSocketDebuggerUrl);
      if (await f.js(`!!document.querySelector(${JSON.stringify(selector)})`)) return f;
    }
    await sleep(500);
  }
  throw new Error(`No Stripe frame has ${selector}`);
}

try {
  let target;
  for (let i = 0; i < 60 && !target; i++) {
    try { target = (await targets()).find((t) => t.type === 'page' && t.url === 'about:blank'); } catch { await sleep(250); }
  }
  if (!target) throw new Error('Edge did not start');
  const page = await connect(target.webSocketDebuggerUrl);
  const until = async (expression, what, seconds = 30) => {
    for (let i = 0; i < seconds * 4; i++) { if (await page.js(expression).catch(() => false)) return; await sleep(250); }
    throw new Error(`Timed out waiting for ${what} (at ${await page.js('location.host + location.pathname')})`);
  };
  let shots = 0;
  const shot = async (name) => {
    const h = await page.js('document.documentElement.scrollHeight');
    const s = await page.send('Page.captureScreenshot', { format: 'png', captureBeyondViewport: true, clip: { x: 0, y: 0, width: 1280, height: Math.min(h, 3000), scale: 1 } });
    const file = path.join(outDir, `${String(++shots).padStart(2, '0')}-${name}.png`);
    writeFileSync(file, Buffer.from(s.data, 'base64'));
    console.log(`screenshot ${file}`);
  };

  await page.send('Page.enable');
  await page.send('Emulation.setDeviceMetricsOverride', { width: 1280, height: 900, deviceScaleFactor: 1, mobile: false });

  // 1. Our bike page: pick the colour, press Buy.
  await page.send('Page.navigate', { url: `${STAGE}/bikes/${BIKE}` });
  await until(`document.readyState === 'complete' && !!document.querySelector('input[name=colour]')`, 'the bike page');
  await page.js(`document.querySelector('input[name=colour][value=${JSON.stringify(COLOUR)}]').click()`);
  await page.js(`document.querySelector('form.bike-page button[type=submit]').click()`);
  await until(`location.hostname === 'checkout.stripe.com' && document.readyState === 'complete'`, "Stripe's page");
  const form = await frameWith('#linkAuthentication-emailInput', 30);
  await sleep(1500);
  console.log(`on Stripe's page; it shows: ${await page.js(`document.body.innerText.split('\\n').filter(Boolean).slice(0, 5).join(' / ')`)}`);
  await shot('stripe-page');

  if (mode === 'inspect') {
    for (const t of (await targets()).filter((t) => t.type === 'iframe' && t.url.startsWith('https://js.stripe.com/'))) {
      const f = await connect(t.webSocketDebuggerUrl);
      const fields = await f.js(`[...document.querySelectorAll('input,select,button')].map(e => [e.tagName, e.id, e.name, e.autocomplete].join('|'))`);
      if (fields.length) console.log(t.url.slice(23, 60), fields);
      const inner = await f.js(`[...document.querySelectorAll('iframe')].map(i => { let d; try { d = i.contentDocument; } catch {} return i.src.slice(23, 70) + ' -> ' + (d ? [...d.querySelectorAll('input,select,button,[role=radio],[role=button]')].map(e => [e.tagName, e.id, e.name, e.value, e.getAttribute('data-testid'), e.innerText?.slice(0, 20)].join('|')).join('  ;  ') : 'other site'); })`);
      if (inner.length) console.log('  frames inside:', inner);
      const card = await f.js(`(() => { const w = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT); let n; const out = []; while ((n = w.nextNode())) if (/^(Card|Pay)$/.test(n.textContent.trim())) { const e = n.parentElement; const c = e.closest('button,[role],label,[tabindex]'); const r = (c || e).getBoundingClientRect(); out.push(n.textContent.trim() + ' in ' + (c ? c.tagName + ' role=' + c.getAttribute('role') + ' testid=' + c.getAttribute('data-testid') : e.tagName + '.' + e.className.slice(0, 40)) + ' at ' + Math.round(r.x) + ',' + Math.round(r.y)); } return out; })()`);
      if (card.length) console.log('  text Card/Pay:', card);
    }
    console.log('page buttons:', await page.js(`[...document.querySelectorAll('button,[role=radio],a')].map(e => (e.getAttribute('data-testid') || '') + '|' + e.innerText.slice(0, 30).replace(/\\n/g, ' '))`));
  }

  if (mode === 'abandon') {
    // Stripe's back arrow goes to our cancel_url (the bike page).
    await page.js(`(document.querySelector('a[href^="${STAGE}"]') || document.querySelector('[data-testid="business-link"]')).click()`);
    await until(`location.host === 'localhost:8081'`, 'the way back to our page', 15);
    console.log(`back on our page: ${await page.js('location.pathname')}`);
    await shot('back-on-bike-page');
  }

  if (mode === 'pay') {
    const filled = {
      email: await form.type('#linkAuthentication-emailInput', BUYER.email),
      name: await form.type('#shippingAddress-nameInput', BUYER.name),
      line1: await form.type('#shippingAddress-addressLine1Input', BUYER.line1),
    };
    await form.send('Input.dispatchKeyEvent', { type: 'keyDown', key: 'Escape', windowsVirtualKeyCode: 27 }); // close the address suggestions
    await sleep(500);
    Object.assign(filled, {
      city: await form.type('#shippingAddress-localityInput', BUYER.city),
      state: await form.choose('#shippingAddress-administrativeAreaInput', BUYER.state),
      zip: await form.type('#shippingAddress-postalCodeInput', BUYER.zip),
      phone: await form.type('#shippingAddress-phoneInput', BUYER.phone),
    });
    // Pick "Card" in the list of ways to pay, then fill the card frame.
    filled.cardChosen = await form.js(`(() => { const w = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT); let n; while ((n = w.nextNode())) if (n.textContent.trim() === 'Card') { const b = n.parentElement.closest('[role=button],button'); if (b) { b.scrollIntoView({ block: 'center' }); b.click(); return true; } } return false; })()`);
    const cardFrame = await frameWith('input[name=number], input[autocomplete="cc-number"]', 20);
    Object.assign(filled, {
      card: await cardFrame.type('input[name=number], input[autocomplete="cc-number"]', card),
      expiry: await cardFrame.type('input[name=expiry], input[autocomplete="cc-exp"]', '12 / 34'),
      cvc: await cardFrame.type('input[name=cvc], input[autocomplete="cc-csc"]', '123'),
    });
    // Billing name, if the card form asks for it (it may be on the page or in a frame).
    filled.billingName = await page.type('#billingName', BUYER.name) || await cardFrame.type('input[name=name], input[autocomplete="cc-name"]', BUYER.name);
    // Don't sign up for Stripe's Link.
    await page.js(`(() => { const c = document.querySelector('#enableStripePass'); if (c && c.checked) c.click(); })()`);
    await sleep(800);
    console.log('filled:', JSON.stringify(filled));
    await shot('filled-in');
    await form.js(`(() => { const b = document.querySelector('[data-testid="payment-form-submit-button"]'); b.scrollIntoView({ block: 'center' }); b.click(); })()`);
    // Either back on our confirmation page, or Stripe shows the card error and stays.
    let outcome = 'unknown';
    for (let i = 0; i < 180 && outcome === 'unknown'; i++) {
      await sleep(250);
      const where = await page.js(`location.host + location.pathname`).catch(() => '');
      if (where.startsWith('localhost:8081/order/')) outcome = 'confirmation';
      else if (await form.js(`/declin|insufficient/i.test(document.body.innerText)`).catch(() => false) || await cardFrame.js(`/declin|insufficient|isn.t supported|failed/i.test(document.body.innerText)`).catch(() => false)
        || await page.js(`/declin|insufficient|failed/i.test(document.body.innerText)`).catch(() => false)) outcome = 'declined';
    }
    await sleep(2000);
    if (outcome === 'confirmation') {
      console.log(`back on our page ${await page.js('location.pathname')} (key not shown)`);
      // SAVE_ORDER_URL=<file>: keep the full link (with its key) for later checks, without printing it.
      if (process.env.SAVE_ORDER_URL) writeFileSync(process.env.SAVE_ORDER_URL, await page.js('location.href'));
      console.log(`it says: ${await page.js(`document.querySelector('main').innerText.replace(/\\s+/g, ' ').slice(0, 500)`)}`);
    } else if (outcome === 'declined') {
      const msg = (await form.js(`(document.body.innerText.match(/[^\n]*(declin|insufficient)[^\n]*/i) || [''])[0]`)) || (await cardFrame.js(`(document.body.innerText.match(/[^\\n]*(declin|insufficient)[^\\n]*/i) || [''])[0]`))
        || (await page.js(`(document.body.innerText.match(/[^\\n]*(declin|insufficient|failed)[^\\n]*/i) || [''])[0]`));
      console.log(`Stripe says: "${msg}"; still on ${await page.js('location.hostname')}`);
    } else {
      console.log(`no result after 45 s; on ${await page.js('location.host + location.pathname')}`);
    }
    await shot(outcome);
  }
} finally {
  for (const ws of open) ws.close();
  edge.kill();
  await sleep(500);
  rmSync(profile, { recursive: true, force: true });
}
