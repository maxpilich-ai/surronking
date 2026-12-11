// The checkout (Module 8, step 6) without calling Stripe: a stand-in creates
// sessions, and webhook events are signed with Stripe's own test helper, so
// the real signature check runs.
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { after, beforeEach, describe, test } from 'node:test';
import Stripe from 'stripe';
import { battery, cancelling, delivery, pricing, salesTax, shipping } from '../src/data/policies.ts';
import { products } from '../src/data/products.ts';
import { CHECKOUT_PROBLEMS, checkoutProblemText, handleStripeEvent, orderEmails, paidText, readBuyForm, sessionParams, startCheckout } from '../src/lib/checkout.ts';
import { cancelStage } from '../src/lib/fulfilment.ts';
import { createRateLimiter } from '../src/lib/contact.ts';
import { openDatabase } from '../src/lib/db.ts';
import { OWNER_MAILBOX } from '../src/lib/mail.ts';
import { getOrder, getOrderWithKey, inDeliveryArea, startOrder } from '../src/lib/orders.ts';
import { KEY_NAMES, stripeKeys } from '../src/lib/stripe-keys.ts';

const scratch = mkdtempSync(path.join(os.tmpdir(), 'surronking-checkout-test-'));
const db = openDatabase(scratch);
// Close before deleting: Windows won't delete an open database file.
after(() => { db.close(); rmSync(scratch, { recursive: true, force: true }); });
beforeEach(() => db.exec('DELETE FROM orders'));

// Fake values glued at runtime, so the secret scan never sees a key-shaped string.
const fakeKey = ['sk', 'test', 'not-a-real-key'].join('_');
const fakeWebhookSecret = ['whsec', 'not-a-real-secret'].join('_');
const stripe = new Stripe(fakeKey);
const verify = (raw: string, sig: string) => stripe.webhooks.constructEvent(raw, sig, fakeWebhookSecret);
const SITE = 'http://localhost:8081';

const bike = products.find((p) => p.slug === 'hyper-bee-2026')!;
const form = (fields: Record<string, string>) => { const f = new FormData(); for (const [k, v] of Object.entries(fields)) f.set(k, v); return f; };
const count = () => (db.prepare('SELECT COUNT(*) AS n FROM orders').get() as { n: number }).n;

/** An order sent to Stripe, as /api/checkout leaves it. */
async function startedOrder(sessionId = 'cs_test_1') {
  const out = await startCheckout(form({ bike: bike.slug, colour: 'Blue' }), 'visitor', {
    db, siteUrl: SITE, limiter: createRateLimiter(100), createSession: async () => ({ id: sessionId, url: 'https://checkout.stripe.com/c/pay/x' }),
  });
  assert.equal(out.kind, 'redirect');
  return getOrder(db, (out as { orderId: string }).orderId)!;
}

function signed(type: string, session: Record<string, unknown>) {
  const payload = JSON.stringify({ id: `evt_${Math.random()}`, object: 'event', type, data: { object: { object: 'checkout.session', ...session } } });
  return { payload, header: stripe.webhooks.generateTestHeaderString({ payload, secret: fakeWebhookSecret }) };
}

const paidSession = (orderId: string, sessionId = 'cs_test_1', state = 'MN', extra: Record<string, unknown> = {}) => ({
  id: sessionId, client_reference_id: orderId, payment_status: 'paid', amount_subtotal: bike.priceUsd * 100, amount_total: bike.priceUsd * 100,
  total_details: { amount_discount: 0, amount_shipping: 0, amount_tax: 0 }, currency: 'usd',
  customer_details: { name: 'Test Buyer', email: 'buyer@example.com', phone: '+16125550100' },
  collected_information: { shipping_details: { name: 'Test Buyer', address: { line1: '1 Test St', line2: null, city: 'Minneapolis', state, postal_code: '55401', country: 'US' } } },
  ...extra,
});

const deliver = (type: string, session: Record<string, unknown>, header?: string, collectTax?: boolean) => {
  const s = signed(type, session);
  return handleStripeEvent(s.payload, header ?? s.header, { db, verify, siteUrl: SITE, collectTax });
};

describe('Stripe keys per copy', () => {
  const liveKey = ['rk', 'live', 'x'].join('_');
  const testKey = ['rk', 'test', 'x'].join('_');
  test('live reads the live names and takes only live keys', () => {
    const ok = stripeKeys('live', { [KEY_NAMES.live.keyVar]: liveKey, [KEY_NAMES.live.webhookVar]: fakeWebhookSecret });
    assert.equal(ok.ok, true);
    const wrong = stripeKeys('live', { [KEY_NAMES.live.keyVar]: testKey, [KEY_NAMES.live.webhookVar]: fakeWebhookSecret });
    assert.equal(wrong.ok, false);
  });
  test('stage ignores the live names and refuses a live key', () => {
    const onlyLive = stripeKeys('stage', { [KEY_NAMES.live.keyVar]: liveKey, [KEY_NAMES.live.webhookVar]: fakeWebhookSecret });
    assert.equal(onlyLive.ok, false);
    const liveInTest = stripeKeys('stage', { [KEY_NAMES.test.keyVar]: liveKey, [KEY_NAMES.test.webhookVar]: fakeWebhookSecret });
    assert.equal(liveInTest.ok, false);
    assert.equal(stripeKeys('stage', { [KEY_NAMES.test.keyVar]: testKey, [KEY_NAMES.test.webhookVar]: fakeWebhookSecret }).ok, true);
  });
  test('problems name the variable, never the value', () => {
    const r = stripeKeys('stage', { [KEY_NAMES.test.keyVar]: liveKey, [KEY_NAMES.test.webhookVar]: 'nope' });
    assert.ok(!r.ok && r.problems.join(' ').includes(KEY_NAMES.test.keyVar));
    assert.ok(!r.ok && !r.problems.join(' ').includes(liveKey));
  });
});

describe('starting a checkout', () => {
  test('only a bike and colour from products.ts are accepted', () => {
    assert.ok(readBuyForm(form({ bike: bike.slug, colour: 'Green' })));
    assert.equal(readBuyForm(form({ bike: bike.slug, colour: 'Pink' })), undefined);
    assert.equal(readBuyForm(form({ bike: 'made-up', colour: 'Blue' })), undefined);
  });

  test("Stripe gets the price from products.ts, the bike, colour, order number and the way back", () => {
    const { order, key } = startOrder(db, bike, 'Blue', { id: 'SK-TEST', key: 'k1' });
    const p = sessionParams(order, key, bike, SITE);
    const item = p.line_items![0]!.price_data!;
    assert.equal(item.unit_amount, bike.priceUsd * 100);
    assert.equal(item.currency, 'usd');
    assert.equal(item.product_data!.name, `${bike.name}, Blue`);
    assert.equal(p.mode, 'payment');
    assert.equal(p.client_reference_id, 'SK-TEST');
    assert.deepEqual(p.metadata, { order_id: 'SK-TEST', bike: bike.slug, colour: 'Blue' });
    assert.equal(p.success_url, `${SITE}/order/SK-TEST?key=k1`);
    assert.equal(p.cancel_url, `${SITE}/bikes/${bike.slug}`);
    assert.deepEqual(p.shipping_address_collection, { allowed_countries: ['US'] });
    assert.deepEqual(p.phone_number_collection, { enabled: true });
  });

  test('a price sent by the browser is ignored', async () => {
    let asked: Stripe.Checkout.SessionCreateParams | undefined;
    await startCheckout(form({ bike: bike.slug, colour: 'Blue', price: '1', amount: '1' }), 'v', {
      db, siteUrl: SITE, limiter: createRateLimiter(10), createSession: async (p) => { asked = p; return { id: 'cs_x', url: 'https://x' }; },
    });
    assert.equal(asked!.line_items![0]!.price_data!.unit_amount, bike.priceUsd * 100);
  });

  test('saves a "started" order linked to the Stripe session', async () => {
    const o = await startedOrder('cs_test_9');
    assert.equal(o.status, 'started');
    assert.equal(o.stripe_session_id, 'cs_test_9');
    assert.equal(o.amount_cents, bike.priceUsd * 100);
    assert.equal(o.colour, 'Blue');
  });

  test('without Stripe keys, or with a made-up bike, no order is saved', async () => {
    const deps = { db, siteUrl: SITE, limiter: createRateLimiter(10) };
    assert.equal((await startCheckout(form({ bike: bike.slug, colour: 'Blue' }), 'v', deps)).kind, 'not-open');
    assert.equal((await startCheckout(form({ bike: 'x', colour: 'Blue' }), 'v', { ...deps, createSession: async () => ({ id: 'c', url: 'u' }) })).kind, 'invalid');
    assert.equal(count(), 0);
  });

  test('a visitor can start 10 checkouts an hour', async () => {
    const deps = { db, siteUrl: SITE, limiter: createRateLimiter(10), createSession: async () => ({ id: `cs_${Math.random()}`, url: 'https://x' }) };
    for (let i = 0; i < 10; i++) assert.equal((await startCheckout(form({ bike: bike.slug, colour: 'Blue' }), 'v', deps)).kind, 'redirect');
    assert.equal((await startCheckout(form({ bike: bike.slug, colour: 'Blue' }), 'v', deps)).kind, 'limited');
    assert.equal((await startCheckout(form({ bike: bike.slug, colour: 'Blue' }), 'other', deps)).kind, 'redirect');
  });
});

describe('the confirmation link', () => {
  test('opens the order only with its own key', () => {
    const a = startOrder(db, bike, 'Blue');
    const b = startOrder(db, bike, 'Green');
    assert.equal(getOrderWithKey(db, a.order.id, a.key)?.id, a.order.id);
    assert.equal(getOrderWithKey(db, a.order.id, b.key), undefined);
    assert.equal(getOrderWithKey(db, a.order.id, ''), undefined);
    assert.equal(getOrderWithKey(db, 'SK-NOPE', a.key), undefined);
  });
});

describe('the Stripe webhook', () => {
  test('refuses an event without a valid signature, and changes nothing', async () => {
    const o = await startedOrder();
    const out = deliver('checkout.session.completed', paidSession(o.id), 't=1,v1=forged');
    assert.equal(out.status, 400);
    assert.equal(getOrder(db, o.id)!.status, 'started');
  });

  test('a paid checkout marks the order paid with the delivery details, and sends two emails', async () => {
    const o = await startedOrder();
    const out = deliver('checkout.session.completed', paidSession(o.id));
    assert.equal(out.status, 200);
    const paid = getOrder(db, o.id)!;
    assert.equal(paid.status, 'paid');
    assert.equal(paid.customer_email, 'buyer@example.com');
    assert.equal(paid.ship_state, 'MN');
    assert.equal(paid.outside_area, 0);
    assert.deepEqual(out.emails.map((e) => e.to), ['buyer@example.com', OWNER_MAILBOX]);
  });

  test('the same event twice: one order paid, one set of emails', async () => {
    const o = await startedOrder();
    const s = signed('checkout.session.completed', paidSession(o.id));
    const first = handleStripeEvent(s.payload, s.header, { db, verify, siteUrl: SITE });
    const second = handleStripeEvent(s.payload, s.header, { db, verify, siteUrl: SITE });
    assert.equal(first.emails.length, 2);
    assert.equal(second.status, 200);
    assert.equal(second.emails.length, 0);
    assert.equal(count(), 1);
  });

  test('a delayed payment: paid only when Stripe says it succeeded', async () => {
    const o = await startedOrder();
    deliver('checkout.session.completed', paidSession(o.id, 'cs_test_1', 'MN', { payment_status: 'unpaid' }));
    assert.equal(getOrder(db, o.id)!.status, 'started');
    deliver('checkout.session.async_payment_succeeded', paidSession(o.id));
    assert.equal(getOrder(db, o.id)!.status, 'paid');
  });

  test('a failed delayed payment and an expired checkout close the order', async () => {
    const a = await startedOrder('cs_a');
    deliver('checkout.session.async_payment_failed', { id: 'cs_a', client_reference_id: a.id });
    assert.equal(getOrder(db, a.id)!.status, 'failed');
    const b = await startedOrder('cs_b');
    deliver('checkout.session.expired', { id: 'cs_b', client_reference_id: b.id });
    assert.equal(getOrder(db, b.id)!.status, 'expired');
    // A late "paid" for an expired checkout does not reopen it.
    deliver('checkout.session.completed', paidSession(b.id, 'cs_b'));
    assert.equal(getOrder(db, b.id)!.status, 'expired');
  });

  test('a wrong amount or another session is not marked paid', async () => {
    const o = await startedOrder();
    deliver('checkout.session.completed', paidSession(o.id, 'cs_test_1', 'MN', { amount_total: 100 }));
    assert.equal(getOrder(db, o.id)!.status, 'started');
    deliver('checkout.session.completed', paidSession(o.id, 'cs_other'));
    assert.equal(getOrder(db, o.id)!.status, 'started');
  });

  test('an address outside the delivery area is flagged for the owner', async () => {
    const o = await startedOrder();
    const out = deliver('checkout.session.completed', paidSession(o.id, 'cs_test_1', 'AK'));
    assert.equal(getOrder(db, o.id)!.outside_area, 1);
    const owner = out.emails.find((e) => e.to === OWNER_MAILBOX)!;
    assert.match(owner.subject, /^CHECK: outside delivery area/);
    const customer = out.emails.find((e) => e.to !== OWNER_MAILBOX)!;
    assert.ok(customer.text.includes(shipping.outsideAreaOrder), 'buyer is told about the delivery area');
    assert.doesNotMatch(customer.text, /Delivery takes/, 'no delivery time promised outside the area');
    for (const line of [delivery.madeToOrderText, battery.text, cancelling.shortText]) assert.ok(!customer.text.includes(line), `no "${line}" for a bike that won't come`);
  });

  test('a buyer inside the area is promised the delivery time and the shipping notice', async () => {
    const o = await startedOrder();
    const out = deliver('checkout.session.completed', paidSession(o.id));
    const customer = out.emails.find((e) => e.to !== OWNER_MAILBOX)!;
    // Owner's delivery wording (2026-12-10): made to order, usually 6-8 weeks, 10 at the latest.
    const promise = 'Every bike is made to order, so delivery usually takes 6–8 weeks and can arrive sooner. The latest we promise is 10 weeks.';
    for (const part of [promise, shipping.noticeText, cancelling.shortText, battery.text]) assert.ok(customer.text.includes(part), part);
    assert.ok(!customer.text.includes(shipping.outsideAreaOrder));
  });
});

describe('order emails', () => {
  test("say the order number, bike, colour and price; the owner's has the delivery details", async () => {
    const o = await startedOrder();
    deliver('checkout.session.completed', paidSession(o.id));
    const [customer, owner] = orderEmails(getOrder(db, o.id)!, SITE);
    for (const part of [o.id, `${bike.name}, Blue`, '$3,320 (tax and shipping included)']) assert.ok(customer!.text.includes(part), part);
    for (const part of [o.id, '+16125550100', '1 Test St', 'Minneapolis MN 55401']) assert.ok(owner!.text.includes(part), part);
    assert.equal(owner!.replyTo, 'buyer@example.com');
  });
});

describe('delivery area', () => {
  test('lower 48 and DC only', () => {
    assert.ok(inDeliveryArea('US', 'MN'));
    assert.ok(inDeliveryArea('US', 'DC'));
    for (const state of ['AK', 'HI', 'PR', 'GU', '']) assert.ok(!inDeliveryArea('US', state), state);
    assert.ok(!inDeliveryArea('CA', 'ON'));
  });
});

describe('the bike page message after a failed Buy (pre-launch audit, 2026-12-10)', () => {
  test('only "busy" and "failed" show a message', () => {
    assert.equal(checkoutProblemText('busy'), CHECKOUT_PROBLEMS.busy);
    assert.equal(checkoutProblemText('failed'), CHECKOUT_PROBLEMS.failed);
    for (const made of [null, '', 'toString', 'valueOf', 'constructor', '__proto__', 'hasOwnProperty', 'BUSY']) {
      assert.equal(checkoutProblemText(made), undefined, String(made));
    }
  });

  test('/api/checkout only ever sends the buyer back with one of those words', () => {
    const source = readFileSync(path.join(import.meta.dirname, '..', 'src', 'pages', 'api', 'checkout.ts'), 'utf8');
    const used = [...source.matchAll(/back\('(\w+)'\)/g)].map((m) => m[1]);
    assert.ok(used.length > 0, 'found the back(...) calls');
    for (const word of used) assert.ok(Object.hasOwn(CHECKOUT_PROBLEMS, word!), word);
  });
});

describe('the temporary /checkout page (pre-launch audit, 2026-12-10)', () => {
  test('reads only a small Buy form, like /contact and /team/login', () => {
    const source = readFileSync(path.join(import.meta.dirname, '..', 'src', 'pages', 'checkout.astro'), 'utf8');
    assert.match(source, /BUY_FORM_MAX_BYTES = 2048;/);
    assert.match(source, /Astro\.response\.status = 413;/);
    // The size check comes before the only place the form is read.
    assert.ok(source.indexOf('length <= BUY_FORM_MAX_BYTES') < source.indexOf('Astro.request.formData()'));
    assert.equal(source.split('Astro.request.formData()').length, 2, 'read in one place only');
  });
});

describe('sales tax (owner, 2026-12-10: prepared, OFF until the Minnesota permit)', () => {
  test('the setting is off, and tax is built into the price until the permit (owner, 2026-12-10)', () => {
    assert.equal(salesTax.collect, false);
    assert.equal(pricing.includesTax, true);
  });

  test('off: Stripe is asked for no tax at all', () => {
    const { order, key } = startOrder(db, bike, 'Blue', { id: 'SK-TAXOFF', key: 'k1' });
    const p = sessionParams(order, key, bike, SITE);
    assert.equal(p.automatic_tax, undefined);
    assert.equal(p.line_items![0]!.price_data!.tax_behavior, undefined);
    assert.equal(p.line_items![0]!.price_data!.product_data!.tax_code, undefined);
  });

  test('on: Stripe adds tax on top of the price, from the delivery address', () => {
    const { order, key } = startOrder(db, bike, 'Blue', { id: 'SK-TAXON', key: 'k1' });
    const p = sessionParams(order, key, bike, SITE, true);
    assert.deepEqual(p.automatic_tax, { enabled: true });
    const item = p.line_items![0]!.price_data!;
    assert.equal(item.unit_amount, bike.priceUsd * 100);
    assert.equal(item.tax_behavior, 'exclusive');
    assert.equal(item.product_data!.tax_code, salesTax.stripeTaxCode);
    assert.deepEqual(p.shipping_address_collection, { allowed_countries: ['US'] });
  });

  const taxed = (orderId: string, tax: number) => paidSession(orderId, 'cs_test_1', 'MN', {
    amount_total: bike.priceUsd * 100 + tax, total_details: { amount_discount: 0, amount_shipping: 0, amount_tax: tax },
  });

  test('off: a payment with tax in it is not marked paid', async () => {
    const o = await startedOrder();
    deliver('checkout.session.completed', taxed(o.id, 21725), undefined, false);
    assert.equal(getOrder(db, o.id)!.status, 'started');
  });

  test('on: price plus tax is paid; the tax is kept and shown, refunds include it', async () => {
    const o = await startedOrder();
    deliver('checkout.session.completed', taxed(o.id, 21725), undefined, true);
    const paid = getOrder(db, o.id)!;
    assert.equal(paid.status, 'paid');
    assert.equal(paid.tax_cents, 21725);
    assert.equal(paidText(paid), '$3,537.25: $3,320 (tax and shipping included) plus $217.25 sales tax');
    const [customer] = orderEmails(paid, SITE);
    assert.ok(customer!.text.includes('Paid: $3,537.25: $3,320 (tax and shipping included) plus $217.25 sales tax'), customer!.text);
    const stage = cancelStage(paid, new Date(Date.parse(paid.paid_at!) + 60_000));
    assert.ok(stage.includes('minus $50 ($3,487.25)') && stage.includes('refund in full ($3,537.25)'), stage);
  });

  test('on: the bike price itself must still match, and a total that does not add up is refused', async () => {
    const a = await startedOrder();
    deliver('checkout.session.completed', paidSession(a.id, 'cs_test_1', 'MN', { amount_subtotal: 100, amount_total: 100 + 21725, total_details: { amount_tax: 21725 } }), undefined, true);
    assert.equal(getOrder(db, a.id)!.status, 'started');
    const b = await startedOrder('cs_test_2');
    deliver('checkout.session.completed', paidSession(b.id, 'cs_test_2', 'MN', { amount_total: bike.priceUsd * 100 + 5, total_details: { amount_tax: 21725 } }), undefined, true);
    assert.equal(getOrder(db, b.id)!.status, 'started');
  });

  test('on, no registration for the state: $0 tax is paid like today', async () => {
    const o = await startedOrder();
    deliver('checkout.session.completed', taxed(o.id, 0), undefined, true);
    assert.equal(getOrder(db, o.id)!.status, 'paid');
    assert.equal(paidText(getOrder(db, o.id)!), '$3,320 (tax and shipping included)');
  });
});
