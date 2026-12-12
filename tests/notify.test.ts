// "Get notified when ordering opens" (owner, 2026-12-11; src/lib/notify.ts), and checkout staying
// closed on live until sales tax is collected. Runs on a throwaway database in the temp folder.
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { after, beforeEach, describe, test } from 'node:test';
import { checkoutNotify, privacy, retention, salesTax } from '../src/data/policies.ts';
import { products } from '../src/data/products.ts';
import { isTeamPath } from '../src/lib/auth.ts';
import { buyOpen, checkoutOpen } from '../src/lib/checkout.ts';
import { createRateLimiter, TRAP_FIELD } from '../src/lib/contact.ts';
import { openDatabase } from '../src/lib/db.ts';
import { handleNotify, listNotifyRequests, notifyCsv, notifyStatus, pruneNotifyRequests, saveNotifyRequest } from '../src/lib/notify.ts';

const scratch = mkdtempSync(path.join(os.tmpdir(), 'surronking-notify-test-'));
const db = openDatabase(scratch);
after(() => { db.close(); rmSync(scratch, { recursive: true, force: true }); });
beforeEach(() => { db.exec('DELETE FROM notify_requests'); });

const bike = products[0]!;
const form = (fields: Record<string, string>) => {
  const f = new FormData();
  for (const [k, v] of Object.entries(fields)) f.set(k, v);
  return f;
};
const deps = (limiter = createRateLimiter(10)) => ({ limiter, save: (email: string, b: { slug: string }) => saveNotifyRequest(db, email, b.slug) });

describe('the sign-up form', () => {
  test('saves the email address and the bike', () => {
    const outcome = handleNotify(form({ bike: bike.slug, email: ' Rider@Example.com ' }), 'v1', deps());
    assert.equal(outcome.status, 'saved');
    const [row, ...rest] = listNotifyRequests(db);
    assert.equal(rest.length, 0);
    assert.equal(row!.email, 'rider@example.com');
    assert.equal(row!.bike_slug, bike.slug);
  });

  test('the same address for the same bike is kept once; another bike is a second row', () => {
    for (let i = 0; i < 3; i++) handleNotify(form({ bike: bike.slug, email: 'a@example.com' }), 'v1', deps());
    handleNotify(form({ bike: bike.slug, email: 'A@EXAMPLE.COM' }), 'v1', deps());
    handleNotify(form({ bike: products[1]!.slug, email: 'a@example.com' }), 'v1', deps());
    assert.equal(listNotifyRequests(db).length, 2);
  });

  test('refuses a bad address, an unknown bike, and saves nothing a bot sent', () => {
    assert.equal(handleNotify(form({ bike: bike.slug, email: 'not an email' }), 'v1', deps()).status, 'invalid');
    assert.equal(handleNotify(form({ bike: bike.slug, email: '' }), 'v1', deps()).status, 'invalid');
    assert.equal(handleNotify(form({ bike: 'toString', email: 'a@example.com' }), 'v1', deps()).status, 'no-bike');
    assert.equal(handleNotify(form({ bike: bike.slug, email: 'a@example.com', [TRAP_FIELD]: 'x' }), 'v1', deps()).status, 'trapped');
    assert.equal(listNotifyRequests(db).length, 0);
  });

  test('at most 10 sign-ups an hour from one visitor', () => {
    const limiter = createRateLimiter(10);
    for (let i = 0; i < 10; i++) assert.equal(handleNotify(form({ bike: bike.slug, email: `p${i}@example.com` }), 'v1', deps(limiter)).status, 'saved');
    assert.equal(handleNotify(form({ bike: bike.slug, email: 'p10@example.com' }), 'v1', deps(limiter)).status, 'limited');
    assert.equal(handleNotify(form({ bike: bike.slug, email: 'p10@example.com' }), 'v2', deps(limiter)).status, 'saved');
  });

  test('a save that fails says so and does not count against the visitor', () => {
    const limiter = createRateLimiter(1);
    const broken = { limiter, save: () => { throw new Error('disk full'); } };
    const quiet = console.error;
    console.error = () => {};
    try {
      assert.equal(handleNotify(form({ bike: bike.slug, email: 'a@example.com' }), 'v1', broken).status, 'failed');
    } finally {
      console.error = quiet;
    }
    assert.ok(limiter.allowed('v1'));
  });

  test('the page shows only our own result words, each with a message', () => {
    for (const s of ['saved', 'invalid', 'limited', 'failed'] as const) {
      assert.equal(notifyStatus(s), s);
      assert.ok(checkoutNotify[s].length > 10);
    }
    for (const s of [null, '', 'toString', '__proto__', 'trapped']) assert.equal(notifyStatus(s), undefined);
  });

  test(`sign-ups older than ${retention.notifyMonths} months are deleted, newer ones kept`, () => {
    const now = new Date('2027-12-11T12:00:00Z');
    saveNotifyRequest(db, 'old@example.com', bike.slug, new Date('2026-12-10T12:00:00Z'));
    saveNotifyRequest(db, 'new@example.com', bike.slug, new Date('2027-01-10T12:00:00Z'));
    assert.equal(pruneNotifyRequests(db, retention.notifyMonths, now), 1);
    assert.deepEqual(listNotifyRequests(db).map((r) => r.email), ['new@example.com']);
    assert.throws(() => pruneNotifyRequests(db, 0, now));
  });

  test('the list is a team page (login needed)', () => {
    assert.ok(isTeamPath('/team/notify'));
  });
});

describe('the bike page and privacy page', () => {
  const page = readFileSync(path.join(import.meta.dirname, '..', 'src', 'pages', 'bikes', '[slug].astro'), 'utf8');

  test('every bike page has the form, outside the Buy form, posting to /api/notify', () => {
    assert.match(page, /<form id="notify-form" method="post" action="\/api\/notify"><\/form>/);
    for (const name of ['bike', 'email', 'TRAP_FIELD']) assert.match(page, new RegExp(`name=\\{?"?${name}"?\\}?[^>]*form="notify-form"`), name);
    assert.match(page, /type="submit" form="notify-form"/);
  });

  test('the Privacy page says what is kept, why, and for how long', () => {
    const t = privacy.sections.flatMap((s) => s.paragraphs).join('\n');
    assert.match(t, /If you ask to be told when ordering opens: your email address and the bike you were looking at\./);
    assert.match(t, /email you once when ordering opens if you asked us to/);
    assert.match(t, /Requests to be told when ordering opens: 12 months\./);
    assert.equal(retention.notifyMonths, 12);
  });
});

describe('checkout stays closed on live until sales tax is collected (owner, 2026-12-11)', () => {
  test('live: closed while tax is off, open once it is on', () => {
    assert.equal(salesTax.collect, false);
    assert.equal(checkoutOpen('live'), false);
    assert.equal(checkoutOpen('live', true), true);
  });

  test('stage and dev keep testing checkout with test keys', () => {
    assert.equal(checkoutOpen('stage'), true);
    assert.equal(checkoutOpen('dev'), true);
  });
});

describe('the CSV download (owner, go-live day 2026-12-11)', () => {
  const name = (slug: string) => products.find((p) => p.slug === slug)?.name ?? slug;

  test('a header line, then one line per sign-up, newest first, with the bike name', () => {
    saveNotifyRequest(db, 'a@example.com', bike.slug, new Date('2026-12-10T12:00:00Z'));
    saveNotifyRequest(db, 'b@example.com', products[1]!.slug, new Date('2026-12-11T12:00:00Z'));
    const lines = notifyCsv(listNotifyRequests(db), name).split('\r\n');
    assert.equal(lines[0], 'Signed up (UTC),Email,Bike');
    assert.equal(lines[1], `2026-12-11T12:00:00Z,b@example.com,${products[1]!.name}`);
    assert.equal(lines[2], `2026-12-10T12:00:00Z,a@example.com,${bike.name}`);
    assert.equal(lines[3], '');
  });

  test('a cell a spreadsheet would run as a formula is made plain text; commas and quotes are quoted', () => {
    const row = (email: string) => notifyCsv([{ id: 1, requested_at: '2026-12-11T00:00:00Z', email, bike_slug: 'x' }], () => 'Bike, "X"').split('\r\n')[1];
    assert.equal(row('=HYPERLINK("x")@example.com'), `2026-12-11T00:00:00Z,"'=HYPERLINK(""x"")@example.com","Bike, ""X"""`);
    for (const start of ['+', '-', '@']) assert.match(row(`${start}a@example.com`)!, new RegExp(`,'\\${start}a@example\\.com,`));
  });

  test('the file is a team address (login needed), never cached', () => {
    assert.ok(isTeamPath('/team/notify.csv'));
    const route = readFileSync(path.join(import.meta.dirname, '..', 'src', 'pages', 'team', 'notify.csv.ts'), 'utf8');
    assert.match(route, /account\.role !== 'team'/);
    assert.match(route, /'Cache-Control': 'no-store'/);
  });
});

describe('the Buy bar while ordering is closed (owner, go-live day 2026-12-11)', () => {
  test('live without sales tax: no Buy, even with keys; stage with test keys: Buy', () => {
    assert.equal(buyOpen('live', true), false);
    assert.equal(buyOpen('live', false), false);
    assert.equal(buyOpen('stage', true), true);
    assert.equal(buyOpen('stage', false), false, 'no keys: no Buy');
    assert.equal(buyOpen('live', true, true), true, 'once sales tax is on and live keys are set');
  });

  test('the bike page shows the notify button instead of Buy, leading to the form', () => {
    const page = readFileSync(path.join(import.meta.dirname, '..', 'src', 'pages', 'bikes', '[slug].astro'), 'utf8');
    assert.match(page, /canBuy\s*\?\s*<button class="button-main" type="submit"[^>]*>Buy<\/button>\s*:\s*<a class="button-main" href="#notify">\{checkoutNotify\.buttonLabel\}<\/a>/);
    assert.equal(checkoutNotify.buttonLabel, 'Get notified when ordering opens');
  });
});

describe('no "pay on Stripe" while ordering is closed (owner, go-live day 2026-12-11)', () => {
  test('Help, the home page and llms.txt say ordering opens soon', async () => {
    const { questions } = await import('../src/lib/help.ts');
    const { llmsTxt } = await import('../src/lib/seo.ts');
    const home = readFileSync(path.join(import.meta.dirname, '..', 'src', 'pages', 'index.astro'), 'utf8');
    const order = questions('order')[0]!.a;
    assert.ok(order.startsWith(checkoutNotify.orderingSoonText), order);
    assert.doesNotMatch(order, /Stripe/);
    assert.match(home, /salesTax\.collect \? "Pay on Stripe's secure checkout\." : checkoutNotify\.orderingSoonText/);
    const llms = llmsTxt();
    assert.ok(llms.includes(checkoutNotify.orderingSoonText));
    assert.doesNotMatch(llms, /pay on Stripe/i);
  });
});
