// The team pages' rules (Module 11 step 2): order steps, the two buyer emails,
// cancelling numbers, saved contact messages and the health checks. Each test
// fails if its rule is broken. Runs on a throwaway database in the temp folder.
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { after, beforeEach, describe, test } from 'node:test';
import {
  battery, cancelling, contact, damage, deliveryBooking, retention, returns, warranty, wearParts,
} from '../src/data/policies.ts';
import { products } from '../src/data/products.ts';
import { isTeamPath } from '../src/lib/auth.ts';
import { createRateLimiter, handleContact, type ContactValues } from '../src/lib/contact.ts';
import { openDatabase } from '../src/lib/db.ts';
import {
  cancelStage, currentEmail, deliveredEmail, emailFor, nextSteps, readTracking, saveStep, shippedEmail, stepOf, type Step,
} from '../src/lib/fulfilment.ts';
import { listMessages, pruneMessages, saveMessage } from '../src/lib/messages.ts';
import { attachSession, getOrder, markPaid, startOrder, type Order } from '../src/lib/orders.ts';
import { healthChecks, maskEmail, orderHistory, paidOrders, unpaidOrders, type HealthInfo } from '../src/lib/team.ts';

const scratch = mkdtempSync(path.join(os.tmpdir(), 'surronking-team-test-'));
const db = openDatabase(scratch);
after(() => { db.close(); rmSync(scratch, { recursive: true, force: true }); });
beforeEach(() => { db.exec('DELETE FROM orders; DELETE FROM action_log; DELETE FROM messages; DELETE FROM mail_log'); });

const bike = products.find((p) => p.slug === 'hyper-bee-2026')!;
const ACTOR = 'owner@example.com';
const TRACK = { carrier: 'UPS', number: '1Z 999 AA1 0123456784', url: 'https://www.ups.com/track?tracknum=1Z999AA10123456784' };
let n = 0;

/** A paid order, as the Stripe webhook leaves it. */
function paidOrder(state = 'MN', email: string | null = 'buyer@example.com'): Order {
  const { order } = startOrder(db, bike, 'Blue');
  const session = `cs_test_team_${n++}`;
  attachSession(db, order.id, session);
  assert.ok(markPaid(db, order.id, session, {
    customerName: 'Test Buyer', customerEmail: email, customerPhone: '+16125550100',
    ship: { name: 'Test Buyer', line1: '1 Test St', line2: null, city: 'Minneapolis', state, postalCode: '55401', country: 'US' },
  }));
  return getOrder(db, order.id)!;
}
const move = (o: Order, from: Step, to: Step, extra: { tracking?: typeof TRACK; refunded?: boolean } = {}) =>
  saveStep(db, { id: o.id, from, to, actor: ACTOR, ...extra });

describe('order steps', () => {
  test('a new paid order is at Paid, and goes to Sent to supplier or Cancelled only', () => {
    const o = paidOrder();
    assert.equal(stepOf(o), 'paid');
    assert.deepEqual(nextSteps(o), ['sent_to_supplier', 'cancelled']);
  });

  test('one step at a time: Paid -> Sent to supplier -> Shipped -> Delivered, then nothing', () => {
    const o = paidOrder();
    assert.equal(move(o, 'paid', 'shipped', { tracking: TRACK }).ok, false, 'cannot skip Sent to supplier');
    assert.ok(move(o, 'paid', 'sent_to_supplier').ok);
    assert.deepEqual(nextSteps(getOrder(db, o.id)!), ['shipped', 'cancelled']);
    assert.ok(move(o, 'sent_to_supplier', 'shipped', { tracking: TRACK }).ok);
    assert.deepEqual(nextSteps(getOrder(db, o.id)!), ['delivered'], 'no cancelling after the shipping notice');
    assert.ok(move(o, 'shipped', 'delivered').ok);
    const done = getOrder(db, o.id)!;
    assert.equal(done.progress, 'delivered');
    assert.deepEqual(nextSteps(done), []);
    for (const col of ['supplier_at', 'shipped_at', 'delivered_at'] as const) assert.match(done[col] ?? '', /^\d{4}-\d\d-\d\dT/);
  });

  test('a step saves once: the same change sent twice (two tabs, a double click) is refused the second time', () => {
    const o = paidOrder();
    assert.ok(move(o, 'paid', 'sent_to_supplier').ok);
    const again = move(o, 'paid', 'sent_to_supplier');
    assert.equal(again.ok, false);
    assert.equal(orderHistory(db, o.id).length, 1);
  });

  test('Shipped needs a valid tracking number and https website, and stores them', () => {
    const o = paidOrder();
    move(o, 'paid', 'sent_to_supplier');
    assert.equal(move(o, 'sent_to_supplier', 'shipped').ok, false);
    assert.equal(move(o, 'sent_to_supplier', 'shipped', { tracking: { ...TRACK, carrier: '' } }).ok, false, 'the carrier is needed');
    assert.equal(move(o, 'sent_to_supplier', 'shipped', { tracking: { ...TRACK, url: 'http://ups.com/x' } }).ok, false);
    assert.equal(getOrder(db, o.id)!.progress, 'sent_to_supplier');
    assert.ok(move(o, 'sent_to_supplier', 'shipped', { tracking: TRACK }).ok);
    const shipped = getOrder(db, o.id)!;
    assert.equal(shipped.tracking_number, TRACK.number);
    assert.equal(shipped.tracking_url, TRACK.url);
    assert.equal(shipped.carrier, TRACK.carrier);
    assert.equal(move(paidOrder(), 'paid', 'sent_to_supplier').ok, true);
  });

  test('readTracking explains each problem', () => {
    assert.deepEqual(readTracking(' UPS ', ' 1Z  999 ', ' https://ups.com/t ').errors, {});
    assert.equal(readTracking('UPS', ' 1Z  999 ', 'https://ups.com/t').tracking.number, '1Z 999');
    const empty = readTracking('', '', '').errors;
    assert.ok(empty.carrier && empty.number && empty.url);
    assert.ok(readTracking('<b>UPS</b>', '123', 'https://ups.com').errors.carrier);
    assert.deepEqual(readTracking('R+L Carriers'.replace('+', '&'), '123', 'https://ups.com').errors, {});
    for (const url of ['ups.com/track', 'javascript:alert(1)', 'http://ups.com', 'https://user:pw@ups.com/', 'https://localhost/']) {
      assert.ok(readTracking('UPS', '123', url).errors.url, url);
    }
    assert.ok(readTracking('UPS', '12<script>', 'https://ups.com').errors.number);
  });

  test('Cancelled only before shipping, and only after the refund box is ticked', () => {
    const o = paidOrder();
    assert.equal(move(o, 'paid', 'cancelled').ok, false);
    assert.ok(move(o, 'paid', 'cancelled', { refunded: true }).ok);
    assert.deepEqual(nextSteps(getOrder(db, o.id)!), []);
    const s = paidOrder();
    move(s, 'paid', 'sent_to_supplier');
    move(s, 'sent_to_supplier', 'shipped', { tracking: TRACK });
    assert.equal(move(s, 'shipped', 'cancelled', { refunded: true }).ok, false);
  });

  test('an address outside the delivery area can only be cancelled', () => {
    const o = paidOrder('AK');
    assert.deepEqual(nextSteps(o), ['cancelled']);
    assert.equal(move(o, 'paid', 'sent_to_supplier').ok, false);
    assert.match(cancelStage(o), /refund in full/);
  });

  test('unpaid checkouts have no steps and cannot be changed', () => {
    const { order } = startOrder(db, bike, 'Blue');
    assert.deepEqual(nextSteps(order), []);
    assert.equal(move(order, 'paid', 'sent_to_supplier').ok, false);
    assert.equal(paidOrders(db).length, 0);
    assert.equal(unpaidOrders(db).length, 1);
  });

  test('every change is in the action log, with who did it', () => {
    const o = paidOrder();
    move(o, 'paid', 'sent_to_supplier');
    move(o, 'sent_to_supplier', 'shipped', { tracking: TRACK });
    const h = orderHistory(db, o.id);
    assert.deepEqual(h.map((x) => x.action), ['order-sent-to-supplier', 'order-shipped']);
    assert.ok(h.every((x) => x.actor === ACTOR));
    assert.ok(h[1]!.detail!.includes(TRACK.number));
  });
});

const SITE = 'https://surronking.com/';

describe('emails to the buyer (owner wording, 2026-12-09)', () => {
  test('the shipping notice has the tracking number, website and carrier line', () => {
    const m = shippedEmail(paidOrder(), TRACK, SITE);
    assert.equal(m.to, 'buyer@example.com');
    assert.match(m.subject, new RegExp(`^Your ${contact.businessName} order SK-\\w+ has shipped$`));
    assert.match(m.text, /^Hi Test, your .+ in Blue is on its way\./, 'first name only');
    assert.ok(m.text.includes(`Carrier: ${TRACK.carrier}\nTracking number: ${TRACK.number}`), 'the carrier is named above the tracking number');
    assert.ok(m.text.includes(`Track it here: ${TRACK.url}`));
    assert.ok(m.text.includes(deliveryBooking.shippedText));
    assert.ok(m.text.endsWith(`Questions? Reply to this email or write to ${contact.email}.\n${contact.businessName}, https://surronking.com`), 'signs off like the order confirmation (owner, 2026-12-10)');
  });

  test('the delivered email has the battery, return and warranty rules from policies.ts', () => {
    const m = deliveredEmail(paidOrder(), SITE);
    assert.match(m.subject, /^Your .+ order SK-\w+ was delivered$/);
    assert.match(m.text, /^Hi Test, your /, 'first name only');
    assert.ok(m.text.includes(battery.text));
    assert.ok(m.text.includes(returns.text));
    assert.ok(m.text.includes(`${warranty.months} months on the main parts, ${wearParts.withinDays} days on wear parts`));
  });

  test('the delivered email counts the warranty from delivery, reminds of the 7-day damage rule and signs off (owner, 2026-12-10)', () => {
    const m = deliveredEmail(paidOrder(), SITE);
    assert.doesNotMatch(m.text, /from today/, 'the team may mark it delivered days later');
    assert.ok(m.text.includes('Your warranty counts from delivery:'));
    assert.ok(m.text.includes(damage.text));
    assert.equal(damage.reportWithinDays, 7);
    assert.match(m.text, /within 7 days of delivery/);
    assert.ok(m.text.endsWith(`Questions? Reply to this email or write to ${contact.email}.\n${contact.businessName}, https://surronking.com`));
    assert.ok(m.text.includes('The full rules: https://surronking.com/returns'), 'links to the Returns page (owner, 2026-12-10)');
    assert.ok(!deliveredEmail(paidOrder(), '').text.includes('The full rules'), 'no link when the address is unknown');
  });

  test('the order page says the same as the email: the warranty counts from delivery, not from the day it was marked', () => {
    const page = readFileSync(path.join(import.meta.dirname, '..', 'src', 'pages', 'order', '[id].astro'), 'utf8');
    assert.match(page, /Your warranty counts from delivery:/);
    assert.doesNotMatch(page, /warranty runs from/);
  });

  test('an order without a name is greeted with just "Hi"', () => {
    const o = { ...paidOrder(), customer_name: null };
    assert.match(deliveredEmail(o, SITE).text, /^Hi, your /);
  });

  test('Sent to supplier and Cancelled send nothing; nor does an order without an email', () => {
    const o = paidOrder();
    assert.equal(emailFor(o, 'sent_to_supplier', SITE), undefined);
    assert.equal(emailFor(o, 'cancelled', SITE), undefined);
    assert.ok(emailFor(o, 'shipped', SITE, TRACK));
    assert.equal(emailFor(paidOrder('MN', null), 'delivered', SITE), undefined);
  });

  test('"Send it again" sends the email of the step the order is at', () => {
    const o = paidOrder();
    assert.equal(currentEmail(o, SITE), undefined);
    move(o, 'paid', 'sent_to_supplier');
    move(o, 'sent_to_supplier', 'shipped', { tracking: TRACK });
    assert.match(currentEmail(getOrder(db, o.id)!, SITE)!.subject, /has shipped$/);
  });
});

describe('cancelling numbers (policies.ts cancelling)', () => {
  test('within the window: minus the early fee; after it: minus the late fee; shipped: none', () => {
    const o = paidOrder();
    const paidAt = Date.parse(o.paid_at!);
    const price = bike.priceUsd;
    const money = (usd: number) => `$${usd.toLocaleString('en-US')}`;
    const early = cancelStage(o, new Date(paidAt + 60_000));
    assert.ok(early.includes(`minus $${cancelling.earlyFeeUsd}`) && early.includes(money(price - cancelling.earlyFeeUsd)), early);
    const late = cancelStage(o, new Date(paidAt + (cancelling.windowHours * 3600 + 60) * 1000));
    assert.ok(late.includes(`minus $${cancelling.lateFeeUsd}`) && late.includes(money(price - cancelling.lateFeeUsd)), late);
    // The Terms' promise when the supplier can't fill it (owner's item 6, 2026-12-10).
    for (const line of [early, late]) assert.ok(line.includes(`If the supplier can't fill it and the buyer doesn't want a different bike: refund in full (${money(price)}).`), line);
    move(o, 'paid', 'sent_to_supplier');
    move(o, 'sent_to_supplier', 'shipped', { tracking: TRACK });
    assert.match(cancelStage(getOrder(db, o.id)!), /can't be cancelled/);
  });
});

describe('contact messages', () => {
  const values: ContactValues = { name: 'Sam Rider', email: 'sam@example.com', message: 'Is the Ultra Bee available in blue?' };
  const form = (fields: Record<string, string>) => { const f = new FormData(); for (const [k, v] of Object.entries(fields)) f.append(k, v); return f; };
  const send = async () => ({ ok: true, mode: 'log' as const, attempts: 0, ms: 0 });

  test('an accepted message is saved; a bot message or an invalid one is not', async () => {
    const save = (v: ContactValues) => saveMessage(db, v);
    await handleContact(form({ ...values }), '203.0.113.7', { send, limiter: createRateLimiter(), save });
    await handleContact(form({ ...values, website: 'http://spam.example' }), '203.0.113.7', { send, limiter: createRateLimiter(), save });
    await handleContact(form({ ...values, email: 'nope' }), '203.0.113.7', { send, limiter: createRateLimiter(), save });
    const saved = listMessages(db);
    assert.equal(saved.length, 1);
    assert.equal(saved[0]!.message, values.message);
  });

  test('the email still goes if saving fails', async () => {
    let sent = 0;
    const out = await handleContact(form({ ...values }), '203.0.113.7', {
      send: async () => { sent++; return send(); }, limiter: createRateLimiter(), save: () => { throw new Error('disk full'); },
    });
    assert.equal(out.status, 'sent');
    assert.equal(sent, 1);
  });

  test(`messages older than ${retention.messageYears} years are deleted`, () => {
    const now = new Date('2026-12-09T12:00:00Z');
    saveMessage(db, values, new Date('2024-12-09T11:00:00Z'));
    saveMessage(db, values, new Date('2024-12-09T13:00:00Z'));
    assert.equal(pruneMessages(db, retention.messageYears, now), 1);
    assert.equal(listMessages(db).length, 1);
    assert.throws(() => pruneMessages(db, 0, now));
  });
});

describe('team pages', () => {
  test('every team page is behind the login', () => {
    for (const p of ['/team', '/team/orders/SK-ABC', '/team/messages', '/team/mail', '/team/health', '/TEAM//Health']) assert.ok(isTeamPath(p), p);
  });

  test('emails are partly hidden in lists', () => {
    assert.equal(maskEmail('maria@gmail.com'), 'ma…@gmail.com');
    assert.equal(maskEmail('a@b.co'), 'a…@b.co');
    assert.equal(maskEmail(null), '(no email)');
  });

  const info: HealthInfo = { siteCopy: 'stage', mailMode: 'log', startedAt: new Date(), stripeProblems: [] };
  const level = (name: string, lines = healthChecks(db, info)) => lines.find((l) => l.name === name)?.level;

  test('health: a failed email in the last week is a problem', () => {
    assert.equal(level('Emails'), 'ok');
    db.prepare("INSERT INTO mail_log (to_address, subject, mode, ok, error, attempts, ms) VALUES ('a@b.co', 'x', 'send', 0, 'HTTP 503', 2, 5)").run();
    assert.equal(level('Emails'), 'problem');
  });

  test('health: a paid order not sent to the supplier after 2 days needs checking; outside the area is a problem', () => {
    const o = paidOrder();
    assert.equal(level('Orders'), 'ok');
    const later = new Date(Date.parse(o.paid_at!) + 3 * 86_400_000);
    assert.equal(level('Orders', healthChecks(db, info, later)), 'check');
    paidOrder('HI');
    assert.equal(level('Outside the delivery area'), 'problem');
  });

  test('health: on live, no backup folder or no backup is a problem, an old one needs checking', () => {
    const live: HealthInfo = { ...info, siteCopy: 'live' };
    const now = new Date('2026-12-20T12:00:00Z');
    assert.equal(level('Backup', healthChecks(db, live, now)), 'problem');
    assert.equal(level('Backup', healthChecks(db, { ...live, backup: { dir: '/backups' } }, now)), 'problem');
    const recent = { dir: '/backups', last: { madeAt: '2026-12-18T12:00:00Z', name: 'buyer-tracking' } };
    const lines = healthChecks(db, { ...live, backup: recent }, now);
    assert.equal(level('Backup', lines), 'ok');
    assert.match(lines.find((l) => l.name === 'Backup')!.text, /buyer-tracking/);
    assert.equal(level('Backup', healthChecks(db, { ...live, backup: { ...recent, last: { ...recent.last, madeAt: '2026-12-10T12:00:00Z' } } }, now)), 'check');
    assert.equal(level('Backup'), 'ok', 'stage makes no backups of its own');
  });

  test('health: low disk space needs checking, very low is a problem (pre-launch audit)', () => {
    const gb = 1024 ** 3;
    const disk = (freeBytes?: number) => healthChecks(db, { ...info, freeBytes }).find((l) => l.name === 'Disk space');
    assert.equal(disk(undefined), undefined, 'no line if the system cannot say');
    assert.equal(disk(120 * gb)?.level, 'ok');
    assert.match(disk(120 * gb)!.text, /^120 GB free/);
    assert.equal(disk(3.2 * gb)?.level, 'check');
    assert.match(disk(3.2 * gb)!.text, /^3\.2 GB free/);
    assert.equal(disk(0.4 * gb)?.level, 'problem');
  });

  test('health: nightly backup, off-PC copy and restore test on live', () => {
    const now = new Date('2026-12-20T12:00:00Z');
    const live = (backup: HealthInfo['backup']): HealthInfo => ({ ...info, siteCopy: 'live', backup: { dir: '/backups', ...backup } });
    const at = (iso: string, ok = true) => ({ at: iso, ok, note: ok ? 'OK' : 'FAILED: disk full' });
    let lines = healthChecks(db, live({}), now);
    assert.equal(level('Nightly backup', lines), 'check');
    assert.equal(level('Off-PC copy', lines), 'check', 'not set up yet needs checking, never shown as fine');
    assert.equal(level('Restore test', lines), 'check');
    lines = healthChecks(db, live({ offsiteDir: '/drive', jobs: { nightly: at('2026-12-20T09:00:00Z'), offsite: at('2026-12-18T09:00:00Z'), restoreTest: at('2026-12-01T09:00:00Z') } }), now);
    assert.deepEqual(['Nightly backup', 'Off-PC copy', 'Restore test'].map((n) => level(n, lines)), ['ok', 'ok', 'ok']);
    lines = healthChecks(db, live({ offsiteDir: '/drive', jobs: { nightly: at('2026-12-20T09:00:00Z', false), offsite: at('2026-12-01T09:00:00Z'), restoreTest: at('2026-12-20T09:00:00Z', false) } }), now);
    assert.deepEqual(['Nightly backup', 'Off-PC copy', 'Restore test'].map((n) => level(n, lines)), ['problem', 'check', 'problem']);
    assert.equal(level('Restore test'), undefined, 'stage shows no job lines');
  });

  test('health: a nightly backup that stopped happening is noticed (pre-launch audit, 2026-12-10)', () => {
    const now = new Date('2026-12-20T12:00:00Z');
    const live = (nightlyAt: string): HealthInfo => ({ ...info, siteCopy: 'live', backup: { dir: '/backups', offsiteDir: '/drive', jobs: { nightly: { at: nightlyAt, ok: true, note: 'OK' } } } });
    const nightly = (at: string) => healthChecks(db, live(at), now).find((l) => l.name === 'Nightly backup')!;
    assert.equal(nightly('2026-12-20T09:05:00Z').level, 'ok', 'this morning');
    assert.equal(nightly('2026-12-19T09:05:00Z').level, 'ok', 'yesterday morning, before tonight is due');
    assert.equal(nightly('2026-12-19T03:00:00Z').level, 'check', '33 hours: last night is missing');
    assert.match(nightly('2026-12-19T03:00:00Z').text, /npm run live -- status/);
    assert.equal(nightly('2026-12-16T09:00:00Z').level, 'problem', 'four days');
  });

  test('health: emails only printed on the live copy needs checking', () => {
    assert.equal(level('Email sending', healthChecks(db, { ...info, siteCopy: 'live' })), 'check');
    assert.equal(level('Email sending'), 'ok');
  });
});

describe('team tap targets (owner, 2026-12-10, item 27)', () => {
  test('row summaries and the email/phone links are at least 24 px tall', () => {
    const css = readFileSync(path.join(import.meta.dirname, '..', 'src', 'styles', 'team.css'), 'utf8');
    assert.match(css, /\.records details summary \{[^}]*min-height: var\(--space-4\)/);
    assert.match(css, /\.facts dd > a \{[^}]*min-height: var\(--space-4\)/);
  });
});

describe('Health: the backup vault (owner, 2026-12-10)', () => {
  const now = new Date('2026-12-20T12:00:00Z');
  const base: HealthInfo = { siteCopy: 'live', mailMode: 'log', startedAt: now, stripeProblems: [] };
  const vault = (more: object = {}) => ({ at: '2026-12-20T11:30:00Z', copies: 9, newest: '2026-12-20T09:00:00Z', copied: [], pruned: [], skipped: [], errors: [], ...more });
  const line = (backup: HealthInfo['backup']) => healthChecks(db, { ...base, backup: { dir: '/backups', ...backup } }, now).find((l) => l.name === 'Backup vault')!;

  test('not set up is "check", never shown as fine', () => {
    assert.equal(line({}).level, 'check');
    assert.match(line({}).text, /install-backup-vault\.ps1/);
  });
  test('unreadable status or a problem in the last run is a problem', () => {
    assert.equal(line({ vaultDir: 'C:/SiteVault', vault: 'unreadable' }).level, 'problem');
    assert.equal(line({ vaultDir: 'C:/SiteVault', vault: vault({ errors: ['nightly-x: disk full'] }) }).level, 'problem');
  });
  test('a task that stopped running, or a newest backup not copied after 3 hours, needs checking', () => {
    assert.equal(line({ vaultDir: 'C:/SiteVault', vault: vault({ at: '2026-12-20T07:00:00Z' }) }).level, 'check');
    const last = { madeAt: '2026-12-20T08:30:00Z', name: 'nightly' };
    assert.equal(line({ vaultDir: 'C:/SiteVault', last, vault: vault({ newest: '2026-12-19T09:00:00Z' }) }).level, 'check');
  });
  test('recent run with the newest backup copied is ok', () => {
    const l = line({ vaultDir: 'C:/SiteVault', last: { madeAt: '2026-12-20T09:00:00Z', name: 'nightly' }, vault: vault() });
    assert.equal(l.level, 'ok');
    assert.match(l.text, /^9 copies/);
  });
  test('stage shows no vault line', () => {
    assert.equal(healthChecks(db, { ...base, siteCopy: 'stage' }, now).find((l) => l.name === 'Backup vault'), undefined);
  });
});

describe('reading the vault status file', () => {
  test('reads the file the task writes (also with a BOM), and says unreadable otherwise', async () => {
    const { readVaultStatus } = await import('../src/lib/backup.ts');
    const { mkdirSync, mkdtempSync, rmSync, writeFileSync } = await import('node:fs');
    const os = await import('node:os');
    const dir = mkdtempSync(path.join(os.tmpdir(), 'surronking-vault-status-'));
    try {
      assert.equal(readVaultStatus(dir), 'unreadable');
      mkdirSync(path.join(dir, 'status'));
      writeFileSync(path.join(dir, 'status', 'vault-status.json'), '\uFEFF' + JSON.stringify({ at: '2026-12-20T11:30:00Z', copies: 2, newest: null, copied: 'one', errors: [] }));
      const s = readVaultStatus(dir);
      assert.ok(s !== 'unreadable');
      assert.deepEqual([s.copies, s.newest, s.copied, s.skipped], [2, null, ['one'], []]);
      writeFileSync(path.join(dir, 'status', 'vault-status.json'), '{ broken');
      assert.equal(readVaultStatus(dir), 'unreadable');
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
});

describe('the 10-week promise on the team page (owner, 2026-12-10)', () => {
  test('past 10 weeks and not shipped: a full refund with no fee', () => {
    const o = paidOrder();
    const line = cancelStage(o, new Date(Date.parse(o.paid_at!) + (10 * 7 + 1) * 86_400_000));
    assert.match(line, /Past the 10-week promise/);
    assert.ok(line.includes('refund in full with no fee ($3,100)'), line);
  });
});
