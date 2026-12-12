// The last part of `npm run check` (Module 12): a headless browser walks the main
// paths on the STAGE copy at phone width (390) and computer width (1440), saves
// screenshots in check-shots/, and fails on the first problem:
//   home -> a bike page -> pick a colour -> Buy -> Stripe's test checkout with the
//   test card 4242... -> our confirmation page (paid) -> the contact form (refuses
//   empty fields; sends one message at phone width) -> team login and log out.
// It fails on any script error, console error or failed file on our pages, and
// scans every page's HTML for keys, key values and server-only code.
//
// Only ever talks to the stage copy (http://localhost:8081, Stripe test keys,
// MAIL_MODE=log). It also starts and stops, by itself:
//   - Stripe's CLI forwarder (`stripe listen`), so the test payment reaches stage;
//     its output is never printed (it shows a signing secret);
//   - a temporary team login on stage (deleted at the end, even on failure).
// It is in scripts/ because finding the browser and the Stripe CLI differs per OS.
import { spawn } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { parseEnv } from 'node:util';
import { saveTeamAccount } from '../src/lib/auth.ts';
import { checkoutNotify } from '../src/data/policies.ts';
import { MESSAGES } from '../src/lib/contact.ts';
import { openDatabase } from '../src/lib/db.ts';
import { findInBrowserText, knownSecretValues } from '../tools/secrets.ts';

const root = path.resolve(import.meta.dirname, '..');
const STAGE = 'http://localhost:8081';
const SHOTS = path.join(root, 'check-shots');
const BIKE = 'hyper-bee-2026';
const WIDTHS = [
  { name: 'phone', width: 390, height: 844, scale: 2, mobile: true },
  { name: 'computer', width: 1440, height: 900, scale: 1, mobile: false },
];
const BUYER = { email: 'check.buyer@example.com', name: 'Check Buyer', phone: '6125550100', line1: '1 Test Street', city: 'Minneapolis', state: 'MN', zip: '55401' };
const DEVTOOLS_PORT = 9225;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const stageSettings = parseEnv(readFileSync(path.join(root, '.env.stage'), 'utf8'));
if (stageSettings.SITE_COPY !== 'stage' || stageSettings.MAIL_MODE !== 'log' || stageSettings.PORT !== '8081') {
  console.error('FAILED: .env.stage must say SITE_COPY=stage, MAIL_MODE=log, PORT=8081.');
  process.exit(1);
}

// ---- Things started here, all stopped in `finally` ------------------------------------
let edge;
let profile;
let forwarder;
let account;
const sockets = [];
const problems = [];
const passed = [];
const secrets = knownSecretValues();

function browserPath() {
  const candidates = process.platform === 'win32'
    ? ['C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe', 'C:/Program Files/Microsoft/Edge/Application/msedge.exe', 'C:/Program Files/Google/Chrome/Application/chrome.exe']
    : process.platform === 'darwin'
      ? ['/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge', '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome']
      : ['/usr/bin/microsoft-edge', '/usr/bin/google-chrome', '/usr/bin/chromium', '/usr/bin/chromium-browser'];
  const found = candidates.find((p) => existsSync(p));
  if (!found) throw new Error(`no Edge or Chrome found (looked in: ${candidates.join(', ')})`);
  return found;
}

/** Starts `stripe listen` forwarding test events to stage; resolves when it is ready. Never prints its output. */
function startForwarder() {
  const events = 'checkout.session.completed,checkout.session.async_payment_succeeded,checkout.session.async_payment_failed,checkout.session.expired';
  return new Promise((resolve, reject) => {
    const child = spawn('stripe', ['listen', '--events', events, '--forward-to', 'localhost:8081/api/stripe/webhook'], { stdio: ['ignore', 'pipe', 'pipe'] });
    forwarder = child;
    let seen = '';
    const timer = setTimeout(() => reject(new Error("Stripe's forwarder did not get ready in 30 seconds (is the Stripe CLI logged in? run: stripe login)")), 30_000);
    const watch = (chunk) => {
      seen += chunk.toString();
      if (/Ready!/.test(seen)) { clearTimeout(timer); resolve(); }
    };
    child.stdout.on('data', watch);
    child.stderr.on('data', watch);
    child.on('error', (error) => { clearTimeout(timer); reject(new Error(`cannot start the Stripe CLI ("stripe"): ${error.message}. Install it (notes/2026-12-08-stripe-checkout/README.md).`)); });
    child.on('exit', (code) => { clearTimeout(timer); reject(new Error(`the Stripe CLI stopped (code ${code}) before it was ready`)); });
  });
}

async function connect(wsUrl) {
  const ws = new WebSocket(wsUrl);
  await new Promise((resolve, reject) => { ws.onopen = resolve; ws.onerror = reject; });
  sockets.push(ws);
  let id = 0;
  const waiting = new Map();
  const listeners = [];
  ws.onmessage = (m) => {
    const msg = JSON.parse(m.data);
    if (msg.id && waiting.has(msg.id)) { waiting.get(msg.id)(msg); waiting.delete(msg.id); }
    else if (msg.method) for (const l of listeners) l(msg);
  };
  const send = (method, params = {}) => new Promise((resolve, reject) => {
    const n = ++id;
    waiting.set(n, (msg) => (msg.error ? reject(new Error(`${method}: ${msg.error.message}`)) : resolve(msg.result)));
    ws.send(JSON.stringify({ id: n, method, params }));
  });
  const js = async (expression) => {
    const r = await send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true });
    if (r.exceptionDetails) throw new Error(`in the page: ${r.exceptionDetails.exception?.description ?? r.exceptionDetails.text}`);
    return r.result.value;
  };
  const type = async (selector, text) => {
    const ok = await js(`(() => { const el = document.querySelector(${JSON.stringify(selector)}); if (!el) return false; el.scrollIntoView({ block: 'center' }); el.focus(); if ('value' in el) { el.value = ''; el.dispatchEvent(new Event('input', { bubbles: true })); } return true; })()`);
    if (!ok) return false;
    await send('Input.insertText', { text });
    await sleep(150);
    return true;
  };
  /** Sets a field on OUR pages and confirms it holds exactly that (browser autofill must not add to it). */
  const fill = async (selector, text) => {
    const value = await js(`(() => { const el = document.querySelector(${JSON.stringify(selector)}); if (!el) return null; el.scrollIntoView({ block: 'center' }); el.value = ${JSON.stringify(text)}; el.dispatchEvent(new Event('input', { bubbles: true })); return el.value; })()`);
    if (value !== text) throw new Error(value === null ? `the field ${selector} is missing` : `the field ${selector} does not hold what was typed`);
  };
  const choose = (selector, value) => js(`(() => { const s = document.querySelector(${JSON.stringify(selector)}); if (!s) return false; s.value = ${JSON.stringify(value)}; s.dispatchEvent(new Event('input', { bubbles: true })); s.dispatchEvent(new Event('change', { bubbles: true })); return s.value === ${JSON.stringify(value)}; })()`);
  return { send, js, type, fill, choose, on: (l) => listeners.push(l) };
}

const targets = async () => (await (await fetch(`http://127.0.0.1:${DEVTOOLS_PORT}/json/list`)).json());

async function stripeFrameWith(selector, seconds = 30) {
  for (let i = 0; i < seconds * 2; i++) {
    for (const t of (await targets()).filter((t) => t.type === 'iframe' && t.url.startsWith('https://js.stripe.com/'))) {
      const f = await connect(t.webSocketDebuggerUrl);
      if (await f.js(`!!document.querySelector(${JSON.stringify(selector)})`).catch(() => false)) return f;
    }
    await sleep(500);
  }
  throw new Error(`Stripe's page never showed ${selector}`);
}

// ---- One walk at one width --------------------------------------------------------------
async function walk(size) {
  const created = await (await fetch(`http://127.0.0.1:${DEVTOOLS_PORT}/json/new?about:blank`, { method: 'PUT' })).json();
  const page = await connect(created.webSocketDebuggerUrl);
  let current = '';
  let step = '';
  const onStage = () => current.startsWith(STAGE);
  page.on((msg) => {
    if (msg.method === 'Page.frameNavigated' && !msg.params.frame.parentId) current = msg.params.frame.url;
    if (!onStage()) return;
    const where = `${size.name}, ${step}`;
    if (msg.method === 'Runtime.exceptionThrown') problems.push(`${where}: script error: ${msg.params.exceptionDetails.exception?.description?.split('\n')[0] ?? msg.params.exceptionDetails.text}`);
    if (msg.method === 'Runtime.consoleAPICalled' && msg.params.type === 'error') problems.push(`${where}: console error: ${msg.params.args.map((a) => a.value ?? a.description).join(' ').slice(0, 200)}`);
    // The browser's own messages: a script the content security policy blocked shows up here.
    if (msg.method === 'Log.entryAdded' && msg.params.entry.level === 'error' && msg.params.entry.source !== 'network') problems.push(`${where}: browser error (${msg.params.entry.source}): ${msg.params.entry.text.slice(0, 200)}`);
    if (msg.method === 'Network.responseReceived' && msg.params.response.url.startsWith(STAGE)) {
      const { status, url } = msg.params.response;
      if (msg.params.type === 'Document') {
        const csp = Object.entries(msg.params.response.headers).find(([k]) => k.toLowerCase() === 'content-security-policy')?.[1] ?? '';
        if (!csp.includes("script-src 'self'")) problems.push(`${where}: ${url.slice(STAGE.length)} has no script-src 'self' rule in its Content-Security-Policy`);
      }
      // Pages check their own content; a 4xx page can be right (a refused form). Files and 5xx never are.
      if (status >= 500 || (status >= 400 && msg.params.type !== 'Document')) problems.push(`${where}: ${url.slice(STAGE.length)} answered ${status}`);
    }
    if (msg.method === 'Network.loadingFailed' && !msg.params.canceled && msg.params.type !== 'Ping') problems.push(`${where}: a file failed to load (${msg.params.errorText})`);
  });
  await page.send('Page.enable');
  await page.send('Runtime.enable');
  await page.send('Network.enable');
  await page.send('Log.enable');
  await page.send('Emulation.setDeviceMetricsOverride', { width: size.width, height: size.height, deviceScaleFactor: size.scale, mobile: size.mobile });

  const until = async (expression, what, seconds = 30) => {
    for (let i = 0; i < seconds * 4; i++) {
      if (await page.js(expression).catch(() => false)) return;
      await sleep(250);
    }
    throw new Error(`timed out waiting for ${what} (at ${await page.js('location.host + location.pathname').catch(() => '?')})`);
  };
  const go = async (pathname, ready, what) => {
    await page.send('Page.navigate', { url: STAGE + pathname });
    await until(`location.href.startsWith(${JSON.stringify(STAGE + pathname.split('?')[0])}) && document.readyState === 'complete' && (${ready})`, what);
  };
  let shots = 0;
  const shot = async (name) => {
    await sleep(300);
    const h = await page.js('document.documentElement.scrollHeight');
    const s = await page.send('Page.captureScreenshot', { format: 'png', captureBeyondViewport: true, clip: { x: 0, y: 0, width: size.width, height: Math.min(h, 4000), scale: 1 } });
    writeFileSync(path.join(SHOTS, `${size.name}-${String(++shots).padStart(2, '0')}-${name}.png`), Buffer.from(s.data, 'base64'));
  };
  const scanPage = async () => {
    const html = await page.js('document.documentElement.outerHTML');
    for (const f of findInBrowserText(html, secrets)) problems.push(`${size.name}, ${step}: the page's HTML (line ${f.line}) has ${f.kind}`);
    // Module 13: every script is a file (JSON-LD is data, never run).
    const inline = await page.js(`[...document.scripts].filter((s) => !s.src && s.type !== 'application/ld+json').length`);
    if (inline > 0) problems.push(`${size.name}, ${step}: the page has ${inline} script(s) written into it; scripts must be files`);
  };
  const run = async (name, body) => {
    step = name;
    try {
      await body();
    } catch (error) {
      problems.push(`${size.name}, ${name}: ${error.message}`);
      await shot(`FAILED-${name.replace(/\W+/g, '-')}`).catch(() => {});
    }
    if (problems.length) throw new Error('stop');
    passed.push(`${size.name}: ${name}`);
  };

  await run('home page', async () => {
    await go('/', `!!document.querySelector('h1') && document.querySelectorAll('a.bike-card').length > 0`, 'the home page');
    const cards = await page.js(`document.querySelectorAll('a.bike-card').length`);
    if (cards !== 4) throw new Error(`expected 4 bikes on the home page, found ${cards}`);
    await scanPage();
    await shot('home');
  });

  await run('bike page and colour', async () => {
    await go(`/bikes/${BIKE}`, `!!document.querySelector('input[name=colour]')`, 'the bike page');
    const picked = await page.js(`(() => {
      const inputs = [...document.querySelectorAll('input[name=colour]')];
      const other = inputs.find((i) => !i.checked);
      if (!other) return null;
      document.querySelector('label[for="' + other.id + '"]').scrollIntoView({ block: 'center' });
      document.querySelector('label[for="' + other.id + '"]').click();
      return other.checked ? other.value : null;
    })()`);
    if (!picked) throw new Error('could not pick a different colour');
    await scanPage();
    await shot(`bike-${picked.toLowerCase().replace(/\W+/g, '-')}`);
  });

  if (size.name === 'phone') {
    await run('get notified when ordering opens', async () => {
      await go(`/bikes/${BIKE}`, `!!document.querySelector('#notify-email')`, 'the bike page');
      await page.js(`document.querySelector('#notify-email').scrollIntoView({ block: 'center' })`);
      await page.fill('#notify-email', 'check.walk@example.com');
      await page.js(`document.querySelector('button[form="notify-form"]').click()`);
      await until(`location.search.includes('notify=') && document.readyState === 'complete'`, 'the bike page after signing up', 20);
      const said = await page.js(`document.querySelector('#notify')?.innerText ?? ''`);
      if (!said.includes(checkoutNotify.saved)) throw new Error(`the bike page did not confirm the sign-up (it says: ${said.slice(0, 200)})`);
      await scanPage();
      await shot('notify-saved');
    });
  }

  await run('checkout with the test card', async () => {
    await page.js(`document.querySelector('form.bike-page .buy-bar button[type=submit]').click()`);
    await until(`location.hostname === 'checkout.stripe.com' && document.readyState === 'complete'`, "Stripe's checkout page", 45);
    const form = await stripeFrameWith('#linkAuthentication-emailInput');
    await sleep(1000);
    const filled = [
      await form.type('#linkAuthentication-emailInput', BUYER.email),
      await form.type('#shippingAddress-nameInput', BUYER.name),
      await form.type('#shippingAddress-addressLine1Input', BUYER.line1),
    ];
    await form.send('Input.dispatchKeyEvent', { type: 'keyDown', key: 'Escape', windowsVirtualKeyCode: 27 });
    await sleep(400);
    filled.push(
      await form.type('#shippingAddress-localityInput', BUYER.city),
      await form.choose('#shippingAddress-administrativeAreaInput', BUYER.state),
      await form.type('#shippingAddress-postalCodeInput', BUYER.zip),
      await form.type('#shippingAddress-phoneInput', BUYER.phone),
    );
    await form.js(`(() => { const w = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT); let n; while ((n = w.nextNode())) if (n.textContent.trim() === 'Card') { const b = n.parentElement.closest('[role=button],button'); if (b) { b.scrollIntoView({ block: 'center' }); b.click(); return true; } } return false; })()`);
    const card = await stripeFrameWith('input[name=number], input[autocomplete="cc-number"]', 20);
    filled.push(
      await card.type('input[name=number], input[autocomplete="cc-number"]', '4242424242424242'),
      await card.type('input[name=expiry], input[autocomplete="cc-exp"]', '12 / 34'),
      await card.type('input[name=cvc], input[autocomplete="cc-csc"]', '123'),
    );
    (await page.type('#billingName', BUYER.name)) || (await card.type('input[name=name], input[autocomplete="cc-name"]', BUYER.name));
    await page.js(`(() => { const c = document.querySelector('#enableStripePass'); if (c && c.checked) c.click(); })()`);
    if (filled.includes(false)) throw new Error(`a field on Stripe's page was not found (filled: ${filled.join(',')})`);
    await sleep(600);
    await form.js(`(() => { const b = document.querySelector('[data-testid="payment-form-submit-button"]'); b.scrollIntoView({ block: 'center' }); b.click(); })()`);
    await until(`location.href.startsWith(${JSON.stringify(`${STAGE}/order/`)}) && document.readyState === 'complete'`, 'the way back to our confirmation page', 60);
    // The payment reaches stage through Stripe's forwarder; the page says so once it has.
    for (let i = 0; i < 20; i++) {
      if (await page.js(`document.body.innerText.includes('We have your order and your payment')`)) break;
      await sleep(1500);
      await page.send('Page.reload');
      await until(`document.readyState === 'complete'`, 'the confirmation page');
    }
    if (!(await page.js(`document.body.innerText.includes('We have your order and your payment')`))) throw new Error('the confirmation page never showed the payment as received (is the forwarder delivering events?)');
    await scanPage();
    await shot('confirmation');
  });

  await run('contact form refuses empty fields', async () => {
    await go('/contact', `!!document.querySelector('form[action="/contact"]')`, 'the contact page');
    await page.js(`document.querySelector('form[action="/contact"] button[type=submit]').click()`);
    await until(`document.readyState === 'complete' && document.body.innerText.includes(${JSON.stringify(MESSAGES.invalid)})`, 'the "fix the marked fields" message', 15);
    await scanPage();
    await shot('contact-refused');
  });

  if (size.name === 'phone') {
    await run('contact form sends', async () => {
      await go('/contact', `!!document.querySelector('form[action="/contact"]')`, 'the contact page');
      const text = `Automatic check of the contact form on stage, ${new Date().toISOString()}.`;
      await page.fill('#name', 'Check Walk');
      await page.fill('#email', 'check.walk@example.com');
      await page.fill('#message', text);
      await page.js(`document.querySelector('form[action="/contact"] button[type=submit]').click()`);
      await until(`document.readyState === 'complete' && [${JSON.stringify(MESSAGES.sent)}, ${JSON.stringify(MESSAGES.limited)}].some((m) => document.body.innerText.includes(m))`, 'the result of sending', 20);
      if (await page.js(`document.body.innerText.includes(${JSON.stringify(MESSAGES.limited)})`)) {
        throw new Error('stage refused the message: 5 were sent from this PC in the last hour (restart stage to reset the limit)');
      }
      await shot('contact-sent');
    });
  }

  await run('team login and log out', async () => {
    await page.send('Page.navigate', { url: `${STAGE}/team` });
    await until(`location.pathname === '/team/login' && document.readyState === 'complete'`, 'the redirect to the team login');
    await page.fill('#email', account.email);
    await page.fill('#password', account.password);
    await page.js(`document.querySelector('form[action="/team/login"] button[type=submit]').click()`);
    await until(`location.pathname === '/team' && document.readyState === 'complete' && !!document.querySelector('h1')`, 'the Orders page after logging in', 20);
    const heading = await page.js(`document.querySelector('h1').innerText`);
    if (heading !== 'Orders') throw new Error(`after logging in, the page says "${heading}", expected "Orders"`);
    await scanPage();
    await shot('team-orders');
    await page.js(`document.querySelector('form[action="/team/logout"] button').click()`);
    await until(`location.pathname === '/team/login' && document.readyState === 'complete'`, 'the login page after logging out');
    await page.send('Page.navigate', { url: `${STAGE}/team` });
    await until(`location.pathname === '/team/login' && document.readyState === 'complete'`, 'the team area to be locked again after logging out');
  });
}

// ---- Main --------------------------------------------------------------------------------
const started = Date.now();
try {
  // 1. Stage is running, and running the current stage build.
  let home;
  try {
    const health = await fetch(`${STAGE}/healthz`);
    if ((await health.text()).trim() !== 'ok') throw new Error();
    home = await (await fetch(`${STAGE}/`)).text();
  } catch {
    throw new Error('the stage copy is not running on port 8081. Start it with "npm run stage" and run the check again.');
  }
  const css = home.match(/\/_astro\/[\w.-]+\.css/)?.[0];
  if (!css || !existsSync(path.join(root, 'dist-stage', 'client', css))) {
    throw new Error('the stage copy that is running is not serving the latest stage build. Stop stage and run "npm run stage" again.');
  }
  passed.push('stage is running the latest stage build');

  rmSync(SHOTS, { recursive: true, force: true });
  mkdirSync(SHOTS, { recursive: true });

  // 2. A temporary team login on stage.
  const stageDb = openDatabase(stageSettings.DATA_DIR);
  account = { email: `check-walk-${randomBytes(4).toString('hex')}@example.com`, password: randomBytes(18).toString('base64url') };
  await saveTeamAccount(stageDb, { email: account.email, name: 'Automatic check', password: account.password });
  stageDb.close();

  // 3. Stripe's forwarder and the browser.
  await startForwarder();
  profile = mkdtempSync(path.join(tmpdir(), 'surronking-check-'));
  edge = spawn(browserPath(), ['--headless=new', `--remote-debugging-port=${DEVTOOLS_PORT}`, `--user-data-dir=${profile}`,
    // InPrivate, no sync: Edge otherwise fills email fields from the Windows account, even in a new profile.
    ...(process.platform === 'win32' ? ['--inprivate'] : []), '--disable-sync', '--no-first-run', '--hide-scrollbars', 'about:blank'], { stdio: 'ignore' });
  for (let i = 0; i < 60; i++) {
    try { await targets(); break; } catch { await sleep(250); }
  }

  for (const size of WIDTHS) await walk(size);
} catch (error) {
  if (error.message !== 'stop') problems.push(error.message);
} finally {
  for (const ws of sockets) try { ws.close(); } catch {}
  if (edge) { edge.kill(); await sleep(700); }
  if (profile) rmSync(profile, { recursive: true, force: true, maxRetries: 5, retryDelay: 300 });
  if (forwarder) forwarder.kill();
  if (account) {
    try {
      const db = openDatabase(stageSettings.DATA_DIR);
      db.prepare('DELETE FROM accounts WHERE email = ?').run(account.email);
      db.close();
    } catch (error) {
      problems.push(`could not remove the temporary stage login ${account.email}: ${error.message}`);
    }
  }
}

console.log(`\nbrowser-check (stage, ${Math.round((Date.now() - started) / 1000)} s):`);
for (const p of passed) console.log(`  ok    ${p}`);
if (problems.length) {
  for (const p of problems) console.log(`  FAIL  ${p}`);
  console.log(`\nFAILED. Screenshots so far: ${SHOTS}`);
  process.exit(1);
}
console.log(`\nAll paths passed at phone and computer width, with no script errors. Screenshots: ${SHOTS}`);
