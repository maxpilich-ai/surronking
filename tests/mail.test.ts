// sendMail (handbook, Module 7). Nothing here reaches the internet: log mode
// prints, and "send" mode talks to a fake gateway.
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import type { DatabaseSync } from 'node:sqlite';
import { after, beforeEach, describe, test } from 'node:test';
import { contact } from '../src/data/policies.ts';
import { openDatabase } from '../src/lib/db.ts';
import {
  MailError, OWNER_MAILBOX, PROFILE_URL, RETRY_DELAY_MS, SEND_URL, buildMime, encodeHeader, isValidAddress, resetMailCache, sendMail,
  type MailDeps,
} from '../src/lib/mail.ts';

const scratch = mkdtempSync(path.join(os.tmpdir(), 'surronking-mail-test-'));
const db: DatabaseSync = openDatabase(scratch);
after(() => {
  db.close();
  rmSync(scratch, { recursive: true, force: true });
});
beforeEach(() => {
  db.exec('DELETE FROM mail_log');
  resetMailCache();
});

// A fake key, glued together so the secret scan doesn't mistake it for a real one.
const KEY = ['fake', 'maton', 'key', '123'].join('-');
const MAILBOX = 'shop@example.com';
const message = { to: 'buyer@example.com', subject: 'Your order', text: 'Thanks for your order.\nWe will be in touch.', html: '<p>Thanks</p>' };

type Call = { url: string; init: RequestInit };
/** A fake gateway: the profile answers with MAILBOX, sends answer with the given statuses in turn. */
function fakeGateway(sendStatuses: Array<number | 'timeout'>) {
  const calls: Call[] = [];
  const doFetch = (async (url: string | URL | Request, init: RequestInit = {}) => {
    calls.push({ url: String(url), init });
    if (String(url) === PROFILE_URL) return Response.json({ emailAddress: MAILBOX });
    const next = sendStatuses.shift() ?? 200;
    if (next === 'timeout') throw Object.assign(new Error('timed out'), { name: 'TimeoutError' });
    return new Response(next === 200 ? '{"id":"abc"}' : `error ${KEY}`, { status: next });
  }) as typeof fetch;
  return { calls, doFetch, sends: () => calls.filter((c) => c.url === SEND_URL) };
}

function deps(over: Partial<MailDeps> = {}): MailDeps & { lines: string[]; sleeps: number[] } {
  const lines: string[] = [];
  const sleeps: number[] = [];
  return { mode: 'send', db, key: KEY, log: (l) => lines.push(l), sleep: async (ms) => { sleeps.push(ms); }, lines, sleeps, ...over };
}

const logRows = () => db.prepare('SELECT to_address, subject, mode, ok, error, attempts FROM mail_log ORDER BY id').all().map((row) => ({ ...row }));
const decodeRaw = (call: Call) => Buffer.from((JSON.parse(String(call.init.body)) as { raw: string }).raw, 'base64url').toString('utf8');

describe('isValidAddress', () => {
  test('accepts exactly one plain address', () => {
    for (const ok of ['a@b.co', 'first.last+tag@sub.example.com', "o'neil@example.org"]) assert.equal(isValidAddress(ok), true, ok);
    for (const bad of ['', 'a', 'a@b', '@b.com', 'a@b.com, c@d.com', 'a@b.com\r\nBcc: x@y.com', 'A Name <a@b.com>', 'a b@c.com', 'a..b@c.com', '.a@c.com', 'a@-b.com', `${'x'.repeat(65)}@b.com`, null, 42]) {
      assert.equal(isValidAddress(bad), false, String(bad));
    }
  });
});

describe('log mode (stage and dev)', () => {
  test('prints "MAIL to | subject | first 300 characters", sends nothing, records it', async () => {
    const gateway = fakeGateway([]);
    const d = deps({ mode: 'log', fetch: gateway.doFetch });
    const result = await sendMail({ ...message, text: 'x'.repeat(500) }, d);
    assert.equal(result.ok, true);
    assert.equal(result.mode, 'log');
    assert.equal(gateway.calls.length, 0, 'nothing was sent');
    assert.deepEqual(d.lines, [`MAIL to buyer@example.com | Your order | ${'x'.repeat(300)}`]);
    assert.deepEqual(logRows(), [{ to_address: 'buyer@example.com', subject: 'Your order', mode: 'log', ok: 1, error: null, attempts: 0 }]);
  });

  test('refuses a bad message before printing or recording anything', async () => {
    const d = deps({ mode: 'log' });
    await assert.rejects(sendMail({ ...message, to: 'a@b.com, c@d.com' }, d), MailError);
    await assert.rejects(sendMail({ ...message, replyTo: 'not an address' }, d), MailError);
    await assert.rejects(sendMail({ ...message, subject: 'Hi\r\nBcc: x@y.com' }, d), MailError);
    await assert.rejects(sendMail({ ...message, subject: ' ' }, d), MailError);
    await assert.rejects(sendMail({ ...message, text: '' }, d), MailError);
    assert.deepEqual(d.lines, []);
    assert.deepEqual(logRows(), []);
  });
});

describe('send mode (live)', () => {
  test('posts a base64url { raw } message with the key, From the mailbox, Reply-To hello@', async () => {
    const gateway = fakeGateway([200]);
    const result = await sendMail(message, deps({ fetch: gateway.doFetch }));
    assert.equal(result.ok, true);
    assert.equal(result.attempts, 1);
    const [send] = gateway.sends();
    assert.ok(send);
    assert.equal(send.init.method, 'POST');
    assert.equal((send.init.headers as Record<string, string>).Authorization, `Bearer ${KEY}`);
    const mime = decodeRaw(send);
    assert.match(mime, new RegExp(`^From: "${contact.businessName}" <${MAILBOX}>\r\n`));
    assert.match(mime, /\r\nTo: buyer@example\.com\r\n/);
    assert.match(mime, new RegExp(`\r\nReply-To: ${contact.email}\r\n`));
    assert.match(mime, /Content-Type: multipart\/alternative/);
    assert.match(mime, /Content-Type: text\/plain; charset=UTF-8/);
    assert.match(mime, /Content-Type: text\/html; charset=UTF-8/);
    assert.ok(mime.includes(Buffer.from(message.text).toString('base64')), 'plain-text part present');
    assert.deepEqual(logRows(), [{ to_address: 'buyer@example.com', subject: 'Your order', mode: 'send', ok: 1, error: null, attempts: 1 }]);
  });

  test('uses the caller\'s Reply-To, and a text-only message has no HTML part', async () => {
    const gateway = fakeGateway([200]);
    await sendMail({ to: 'buyer@example.com', subject: 'Hi', text: 'Hello', replyTo: 'visitor@example.net' }, deps({ fetch: gateway.doFetch }));
    const mime = decodeRaw(gateway.sends()[0]!);
    assert.match(mime, /\r\nReply-To: visitor@example\.net\r\n/);
    assert.doesNotMatch(mime, /text\/html|multipart/);
  });

  test('retries once after 3 seconds for 5xx, "too many requests" and timeouts', async () => {
    for (const first of [503, 429, 'timeout'] as const) {
      resetMailCache();
      const gateway = fakeGateway([first, 200]);
      const d = deps({ fetch: gateway.doFetch });
      const result = await sendMail(message, d);
      assert.equal(result.ok, true, String(first));
      assert.equal(result.attempts, 2, String(first));
      assert.equal(gateway.sends().length, 2, String(first));
      assert.deepEqual(d.sleeps, [RETRY_DELAY_MS], String(first));
    }
  });

  test('does not retry other errors, and stops after two tries; failures are recorded, not thrown', async () => {
    const once = fakeGateway([400]);
    const d1 = deps({ fetch: once.doFetch });
    const r1 = await sendMail(message, d1);
    assert.deepEqual([r1.ok, r1.attempts, once.sends().length, d1.sleeps.length], [false, 1, 1, 0]);
    assert.equal(r1.error, 'Gateway answered HTTP 400.');

    const twice = fakeGateway([500, 502, 200]);
    const r2 = await sendMail(message, deps({ fetch: twice.doFetch }));
    assert.deepEqual([r2.ok, r2.attempts, twice.sends().length], [false, 2, 2]);

    const rows = logRows() as Array<{ ok: number; error: string }>;
    assert.deepEqual(rows.map((r) => [r.ok, r.error]), [[0, 'Gateway answered HTTP 400.'], [0, 'Gateway answered HTTP 502.']]);
  });

  test('without SK_MATON_KEY it sends nothing and records why', async () => {
    const gateway = fakeGateway([200]);
    const result = await sendMail(message, deps({ fetch: gateway.doFetch, key: undefined }));
    assert.equal(result.ok, false);
    assert.equal(result.error, 'SK_MATON_KEY is not set.');
    assert.equal(gateway.calls.length, 0);
  });

  test('the key never appears in printed lines, results or the mail log', async () => {
    const gateway = fakeGateway([500, 500]);
    const d = deps({ fetch: gateway.doFetch });
    const result = await sendMail(message, d);
    const everything = JSON.stringify([d.lines, result, db.prepare('SELECT * FROM mail_log').all()]);
    assert.ok(!everything.includes(KEY));
  });
});

describe('OWNER_MAILBOX (mail for the owner, e.g. the contact form)', () => {
  test('send mode: To is the mailbox Gmail reports, Reply-To the visitor; the log keeps the label, not the address', async () => {
    const gateway = fakeGateway([200]);
    const result = await sendMail({ to: OWNER_MAILBOX, subject: 'Contact form: Sam', text: 'Hello there', replyTo: 'sam@example.com' }, deps({ fetch: gateway.doFetch }));
    assert.equal(result.ok, true);
    const mime = decodeRaw(gateway.sends()[0]!);
    assert.ok(mime.includes(`\r\nTo: ${MAILBOX}\r\n`), 'To is the mailbox');
    assert.ok(mime.includes('\r\nReply-To: sam@example.com\r\n'), 'Reply-To is the visitor');
    assert.ok(!mime.includes('\r\nTo: hello@'), 'not sent to hello@');
    assert.deepEqual(logRows().map((r) => (r as { to_address: string }).to_address), [OWNER_MAILBOX]);
  });

  test('log mode prints it without asking the gateway', async () => {
    const gateway = fakeGateway([]);
    const d = deps({ mode: 'log', fetch: gateway.doFetch });
    await sendMail({ to: OWNER_MAILBOX, subject: 'Contact form: Sam', text: 'Hello there' }, d);
    assert.equal(gateway.calls.length, 0);
    assert.match(d.lines[0] ?? '', /^MAIL to \(business mailbox\) \| Contact form: Sam \| Hello there$/);
  });
});

describe('buildMime', () => {
  test('encodes a non-English subject safely and keeps it readable', () => {
    const subject = 'Ваш заказ — Surron Ultra Bee 🏍 подтверждён, спасибо за покупку';
    const header = encodeHeader(subject);
    assert.match(header, /^=\?UTF-8\?B\?/);
    const decoded = header.split('\r\n ').map((w) => Buffer.from(w.slice(10, -2), 'base64').toString('utf8')).join('');
    assert.equal(decoded, subject);
    assert.equal(encodeHeader('Plain subject'), 'Plain subject');
  });

  test('every line of the message is short enough for mail servers', () => {
    const mime = buildMime({ ...message, text: 'long '.repeat(400), from: `"x" <${MAILBOX}>`, replyTo: contact.email });
    assert.ok(mime.split('\r\n').every((line) => line.length <= 998));
  });
});
