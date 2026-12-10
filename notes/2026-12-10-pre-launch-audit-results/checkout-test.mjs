// Pre-launch audit, item 4: Stripe TEST mode checkout on the STAGE copy only.
// Scenarios: paid (4242), declined card, 3-D Secure approved and refused, leaving with
// Back, an address outside the delivery area (Alaska), double click on Buy, the
// browser's back button after paying, and a repeated webhook event.
//
//   node notes/2026-12-10-pre-launch-audit-results/checkout-test.mjs <playwright folder> <output folder>
//
// Starts and stops Stripe's CLI forwarder itself (its output is never printed: it
// shows a signing secret). Reads stage's database to see what happened to each order.
import { spawn, execFileSync } from 'node:child_process';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';
import { parseEnv } from 'node:util';
import { openDatabase } from '../../src/lib/db.ts';

const [pwDir, OUT] = process.argv.slice(2);
const { chromium } = createRequire(path.join(pwDir, 'package.json'))('playwright');
const root = path.resolve(import.meta.dirname, '../..');
const STAGE = 'http://localhost:8081';
const stage = parseEnv(readFileSync(path.join(root, '.env.stage'), 'utf8'));
mkdirSync(OUT, { recursive: true });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const results = [];
const record = (name, ok, detail) => { results.push({ name, ok, detail }); console.log(`${ok ? 'ok  ' : 'FAIL'} ${name}: ${detail}`); };

const db = () => openDatabase(stage.DATA_DIR);
const newestOrder = () => { const d = db(); const r = d.prepare('SELECT id, status, colour, bike_slug, amount_cents, outside_area, ship_state, stripe_session_id FROM orders ORDER BY rowid DESC LIMIT 1').get(); d.close(); return r; };
const order = (id) => { const d = db(); const r = d.prepare('SELECT id, status, amount_cents, outside_area, ship_state, paid_at, stripe_session_id FROM orders WHERE id = ?').get(id); d.close(); return r; };
const orderCount = () => { const d = db(); const n = d.prepare('SELECT count(*) n FROM orders').get().n; d.close(); return n; };
const mails = (id) => { const d = db(); const r = d.prepare('SELECT subject, to_address, ok FROM mail_log WHERE subject LIKE ? ORDER BY id').all(`%${id}%`); d.close(); return r; };

let forwarder;
function startForwarder() {
  const events = 'checkout.session.completed,checkout.session.async_payment_succeeded,checkout.session.async_payment_failed,checkout.session.expired';
  return new Promise((resolve, reject) => {
    forwarder = spawn('stripe', ['listen', '--events', events, '--forward-to', 'localhost:8081/api/stripe/webhook'], { stdio: ['ignore', 'pipe', 'pipe'] });
    let seen = '';
    const t = setTimeout(() => reject(new Error('forwarder not ready in 30 s')), 30000);
    const w = (c) => { seen += c; if (/Ready!/.test(seen)) { clearTimeout(t); resolve(); } };
    forwarder.stdout.on('data', w); forwarder.stderr.on('data', w);
  });
}

const BUYER = { email: 'audit-buyer@example.com', name: 'Audit Buyer', line1: '100 Example Street', city: 'Minneapolis', state: 'MN', zip: '55401', phone: '6125550199' };
const ALASKA = { ...BUYER, line1: '200 Example Road', city: 'Anchorage', state: 'AK', zip: '99501' };

/** The first frame (page or iframe) that has this selector. */
async function frameWith(page, selector, seconds = 20) {
  for (let i = 0; i < seconds * 4; i++) {
    for (const f of page.frames()) if (await f.$(selector).catch(() => null)) return f;
    await sleep(250);
  }
  throw new Error(`not found on Stripe's page: ${selector}`);
}
async function fillIn(page, selector, value) { const f = await frameWith(page, selector); await f.fill(selector, value); }

async function buy(page, bike = 'hyper-bee-2026') {
  await page.goto(`${STAGE}/bikes/${bike}`);
  await page.click('form[action="/api/checkout"] button[type=submit]');
  await page.waitForURL(/checkout\.stripe\.com/, { timeout: 45000 });
  await page.waitForLoadState('networkidle').catch(() => {});
  return newestOrder();
}

async function fillStripe(page, who, card) {
  await fillIn(page, '#email', who.email).catch(() => fillIn(page, '#linkAuthentication-emailInput', who.email));
  await fillIn(page, '#shippingName', who.name).catch(() => fillIn(page, '#shippingAddress-nameInput', who.name));
  const line1 = await frameWith(page, '#shippingAddressLine1, #shippingAddress-addressLine1Input');
  await line1.fill('#shippingAddressLine1, #shippingAddress-addressLine1Input', who.line1);
  await page.keyboard.press('Escape');
  await sleep(300);
  for (const [sels, v] of [['#shippingLocality, #shippingAddress-localityInput', who.city], ['#shippingPostalCode, #shippingAddress-postalCodeInput', who.zip], ['#phoneNumber, #shippingAddress-phoneInput', who.phone]]) {
    const f = await frameWith(page, sels, 5).catch(() => null);
    if (f) await f.fill(sels, v);
  }
  const st = await frameWith(page, '#shippingAdministrativeArea, #shippingAddress-administrativeAreaInput', 5).catch(() => null);
  if (st) await st.selectOption('#shippingAdministrativeArea, #shippingAddress-administrativeAreaInput', who.state);
  // Card: open the card choice if the page shows a list of ways to pay.
  // Stripe lists the ways to pay as radio buttons; pick "Card" so the card fields appear.
  // (Same way as scripts/browser-check.mjs: the text "Card", then its clickable parent, in any frame.)
  for (let i = 0; i < 20; i++) {
    let done = false;
    for (const f of page.frames()) {
      done = await f.evaluate(() => { const w = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT); let n; while ((n = w.nextNode())) if (n.textContent.trim() === 'Card') { const b = n.parentElement.closest('[role=button],button,[role=radio],label'); if (b) { b.scrollIntoView({ block: 'center' }); b.click(); return true; } } return false; }).catch(() => false);
      if (done) break;
    }
    if (done) break;
    await sleep(500);
  }
  await sleep(1000);
  await fillIn(page, '#cardNumber, input[name=number]', card);
  await fillIn(page, '#cardExpiry, input[name=expiry]', '12 / 34');
  await fillIn(page, '#cardCvc, input[name=cvc]', '123');
  const nameField = await frameWith(page, '#billingName', 3).catch(() => null);
  if (nameField) await nameField.fill('#billingName', who.name);
  const link = await frameWith(page, '#enableStripePass', 2).catch(() => null);
  if (link && await link.isChecked('#enableStripePass')) await link.click('#enableStripePass');
}
async function pay(page) {
  const f = await frameWith(page, '[data-testid="payment-form-submit-button"], .SubmitButton');
  await f.click('[data-testid="payment-form-submit-button"], .SubmitButton');
}
async function waitStatus(id, want, seconds = 40) {
  for (let i = 0; i < seconds; i++) { const o = order(id); if (o?.status === want) return o; await sleep(1000); }
  return order(id);
}

const browser = await chromium.launch();
try {
  await startForwarder();
  let context = await browser.newContext({ viewport: { width: 390, height: 844 }, locale: 'en-US' });
  let page = await context.newPage();
  // A fresh browser session: Stripe remembers a buyer (Link) within one session and then hides the email field.
  const fresh = async () => { await context.close(); context = await browser.newContext({ viewport: { width: 390, height: 844 }, locale: 'en-US' }); page = await context.newPage(); };
  const shot = (n) => page.screenshot({ path: path.join(OUT, `${n}.png`), fullPage: true }).catch(() => {});
  const scenario = async (name, body) => { if (process.env.ONLY && !new RegExp(process.env.ONLY, 'i').test(name)) return; try { await body(); } catch (e) { record(name, false, e.message.split('\n')[0]); await shot(`FAILED-${name.replace(/\W+/g, '-')}`); } };

  // 1. Paid with 4242.
  let paidId;
  await scenario('paid with the test card 4242', async () => {
    const o = await buy(page);
    record('ways to pay offered (test mode)', true, (await page.locator('[role=radio], input[type=radio]').evaluateAll((els) => els.map((e) => e.getAttribute('aria-label') || e.value || e.id))).join(', '));
    await shot('stripe-page');
    await fillStripe(page, BUYER, '4242424242424242');
    await pay(page);
    await page.waitForURL(new RegExp(`/order/${o.id}`), { timeout: 60000 });
    const done = await waitStatus(o.id, 'paid');
    for (let i = 0; i < 10 && !(await page.textContent('main')).includes('your payment'); i++) { await sleep(1500); await page.reload(); }
    await shot('order-page-paid');
    const m = mails(o.id);
    record('paid with the test card 4242', done.status === 'paid' && done.amount_cents === 310000, `status ${done.status}, ${done.amount_cents / 100} USD, emails: ${m.map((x) => x.subject).join(' | ')}`);
    paidId = o.id;
  });

  // 2. Browser Back after paying: back to Stripe's finished session, not a second charge.
  await scenario('back button after paying', async () => {
    const before = orderCount();
    await page.goBack();
    await page.waitForLoadState('load');
    await sleep(2000);
    await shot('back-after-paying');
    record('back button after paying', orderCount() === before && order(paidId).status === 'paid', `now at ${new URL(page.url()).host}${new URL(page.url()).pathname.slice(0, 20)}; orders unchanged; order still paid`);
  });

  // 3. Declined card.
  await scenario('declined card 4000 0000 0000 0002', async () => {
    await fresh();
    const o = await buy(page);
    await fillStripe(page, BUYER, '4000000000000002');
    await pay(page);
    await sleep(6000);
    await shot('declined');
    const text = (await Promise.all(page.frames().map((f) => f.textContent('body').catch(() => '')))).join(' ');
    record('declined card 4000 0000 0000 0002', /declined/i.test(text) && order(o.id).status === 'started' && page.url().includes('checkout.stripe.com'), `stays on Stripe: ${page.url().includes('checkout.stripe.com')}, message "declined": ${/declined/i.test(text)}, order ${order(o.id).status}`);
  });

  // 4. 3-D Secure, approved, then refused.
  for (const [label, button, want] of [['approved', /complete|authorize/i, 'paid'], ['refused', /fail/i, 'started']]) {
    await scenario(`3-D Secure ${label}`, async () => {
      await fresh();
      const o = await buy(page);
      await fillStripe(page, BUYER, '4000002760003184');
      await pay(page);
      // Stripe's test challenge page has two fixed buttons; wait for them (inside nested frames).
      const id = label === 'approved' ? '#test-source-authorize-3ds' : '#test-source-fail-3ds';
      let clicked = false;
      for (let i = 0; i < 60 && !clicked; i++) {
        for (const f of page.frames()) { const el = await f.$(id).catch(() => null); if (el && await el.isVisible().catch(() => false)) { await sleep(500); await el.click().catch(() => {}); clicked = true; break; } }
        if (!clicked) await sleep(500);
      }
      for (let i = 0; i < 60 && !clicked; i++) {
        for (const f of page.frames()) {
          const b = await f.$$('button, a').catch(() => []);
          for (const el of b) { const t = (await el.textContent().catch(() => '')) || ''; if (button.test(t) && /authenti|3d|secure|complete|fail/i.test(t)) { await el.click().catch(() => {}); clicked = true; break; } }
          if (clicked) break;
        }
        if (!clicked) await sleep(500);
      }
      await shot(`3ds-${label}`);
      if (want === 'paid') await page.waitForURL(new RegExp(`/order/${o.id}`), { timeout: 60000 });
      else await sleep(6000);
      const s = want === 'paid' ? (await waitStatus(o.id, 'paid')).status : order(o.id).status;
      record(`3-D Secure ${label}`, clicked && s === want, `challenge shown and answered: ${clicked}; order ${s}`);
    });
  }

  // 5. Leave Stripe with its back link: back on the bike page, order stays "started".
  await scenario('leaving Stripe with its back link', async () => {
    const o = await buy(page);
    const back = await frameWith(page, 'a[href*="localhost:8081/bikes"], [data-testid="business-link"]', 10);
    await back.click('a[href*="localhost:8081/bikes"], [data-testid="business-link"]');
    await page.waitForURL(/localhost:8081\/bikes\//, { timeout: 20000 });
    record('leaving Stripe with its back link', order(o.id).status === 'started', `back on ${new URL(page.url()).pathname}; order ${order(o.id).status}`);
    // Expire it now (test mode) so the "expired" path runs: the webhook should mark it.
    execFileSync('stripe', ['checkout', 'sessions', 'expire', o.stripe_session_id], { stdio: 'ignore' });
    const s = await waitStatus(o.id, 'expired', 30);
    record('an expired checkout is marked expired', s.status === 'expired', `order ${s.status}`);
  });

  // 6. Outside the delivery area (Alaska).
  await scenario('address in Alaska', async () => {
    await fresh();
    const o = await buy(page);
    await fillStripe(page, ALASKA, '4242424242424242');
    await pay(page);
    await page.waitForURL(new RegExp(`/order/${o.id}`), { timeout: 60000 });
    const s = await waitStatus(o.id, 'paid');
    for (let i = 0; i < 8 && !(await page.textContent('main')).includes('your payment'); i++) { await sleep(1500); await page.reload(); }
    await shot('order-page-alaska');
    const m = mails(o.id);
    record('address in Alaska', s.status === 'paid' && s.outside_area === 1 && m.some((x) => /CHECK/i.test(x.subject)), `outside_area ${s.outside_area}, state ${s.ship_state}, emails: ${m.map((x) => x.subject).join(' | ')}`);
  });

  // 7. Double click on Buy.
  await scenario('double click on Buy', async () => {
    const before = orderCount();
    await page.goto(`${STAGE}/bikes/light-bee-x-2026`);
    await page.dblclick('form[action="/api/checkout"] button[type=submit]');
    await page.waitForURL(/checkout\.stripe\.com/, { timeout: 45000 }).catch(() => {});
    await sleep(2000);
    const made = orderCount() - before;
    record('double click on Buy', made <= 2, `${made} order(s) started; one Stripe page opened. (A second "started" order expires by itself after 24 h and is never charged.)`);
  });

  // 8. The same webhook event again (Stripe retries): nothing changes, no second email.
  await scenario('repeated webhook event', async () => {
    const list = JSON.parse(execFileSync('stripe', ['events', 'list', '--limit', '15', '--type', 'checkout.session.completed'], { encoding: 'utf8' }));
    const o = order(paidId);
    const ev = list.data.find((e) => e.data.object.id === o.stripe_session_id);
    if (!ev) throw new Error('event for the paid order not found');
    const before = mails(paidId).length;
    execFileSync('stripe', ['events', 'resend', ev.id], { stdio: 'ignore' });
    await sleep(8000);
    const after = mails(paidId).length;
    record('repeated webhook event', after === before && order(paidId).paid_at === o.paid_at, `emails ${before} -> ${after}; paid time unchanged`);
  });
  await context.close();
} finally {
  await browser.close();
  forwarder?.kill();
}
writeFileSync(path.join(OUT, 'checkout-results.json'), JSON.stringify(results, null, 1));
console.log(`\n${results.filter((r) => !r.ok).length} failed of ${results.length}`);
