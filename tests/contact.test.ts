// The contact form's server side (handbook, Module 7). Nothing is sent: a fake
// send function records what would be emailed.
import assert from 'node:assert/strict';
import { describe, test } from 'node:test';
import { LIMITS, REPEAT_MINUTES, TRAP_FIELD, contactEmail, createRateLimiter, createRepeatGuard, handleContact, readContactForm } from '../src/lib/contact.ts';
import { OWNER_MAILBOX, type MailMessage, type MailResult } from '../src/lib/mail.ts';

const form = (fields: Record<string, string>) => {
  const f = new FormData();
  for (const [k, v] of Object.entries(fields)) f.append(k, v);
  return f;
};
const good = { name: 'Sam Rider', email: 'sam@example.com', message: 'Is the Ultra Bee available in blue?' };

function fakeSend(ok = true) {
  const sent: MailMessage[] = [];
  const send = async (m: MailMessage): Promise<MailResult> => {
    sent.push(m);
    return ok ? { ok, mode: 'log', attempts: 0, ms: 0 } : { ok, mode: 'send', attempts: 2, ms: 1, error: 'Gateway answered HTTP 503.' };
  };
  return { sent, send };
}

describe('readContactForm', () => {
  test('accepts a normal message and tidies it', () => {
    const { values, errors } = readContactForm(form({ name: '  Sam Rider ', email: ' sam@example.com ', message: 'Hello there,\r\nis it blue?  ' }));
    assert.deepEqual(errors, {});
    assert.deepEqual(values, { name: 'Sam Rider', email: 'sam@example.com', message: 'Hello there,\nis it blue?' });
  });

  test('marks each bad field with a reason', () => {
    const cases: Array<[Record<string, string>, string]> = [
      [{ ...good, name: '' }, 'name'],
      [{ ...good, name: 'x'.repeat(LIMITS.nameMax + 1) }, 'name'],
      [{ ...good, name: 'Sam\nBcc: x@y.com' }, 'name'],
      [{ ...good, email: '' }, 'email'],
      [{ ...good, email: 'sam@example.com, other@example.com' }, 'email'],
      [{ ...good, email: 'not-an-email' }, 'email'],
      [{ ...good, message: 'short' }, 'message'],
      [{ ...good, message: 'x'.repeat(LIMITS.messageMax + 1) }, 'message'],
      [{ ...good, message: 'Hello there\u0000 friend' }, 'message'],
    ];
    for (const [fields, bad] of cases) {
      const { errors } = readContactForm(form(fields));
      assert.deepEqual(Object.keys(errors), [bad], JSON.stringify(fields).slice(0, 80));
    }
  });

  test('a missing field counts as empty, never as a crash', () => {
    const { errors } = readContactForm(form({}));
    assert.deepEqual(Object.keys(errors).sort(), ['email', 'message', 'name']);
    assert.equal(errors.email, 'Please enter your email address, so we can reply.');
    assert.equal(errors.name, 'Please enter your name.');
  });
});

describe('contactEmail', () => {
  test('goes straight to the business mailbox (not hello@, which Gmail would hide), Reply-To the visitor', () => {
    const m = contactEmail(good);
    assert.equal(m.to, OWNER_MAILBOX);
    assert.equal(m.replyTo, 'sam@example.com');
    assert.equal(m.subject, 'Contact form: Sam Rider');
    assert.ok(m.text.includes(good.message));
    assert.ok(m.text.includes('sam@example.com'));
  });
});

describe('handleContact', () => {
  test('sends a good message once', async () => {
    const mail = fakeSend();
    const outcome = await handleContact(form(good), '203.0.113.7', { send: mail.send, limiter: createRateLimiter() });
    assert.equal(outcome.status, 'sent');
    assert.equal(mail.sent.length, 1);
  });

  test('bots that fill the hidden field are dropped silently: nothing sent, looks like success', async () => {
    const mail = fakeSend();
    const outcome = await handleContact(form({ ...good, [TRAP_FIELD]: 'http://spam.example' }), '203.0.113.7', { send: mail.send, limiter: createRateLimiter() });
    assert.equal(outcome.status, 'trapped');
    assert.equal(mail.sent.length, 0);
  });

  test('a bad form sends nothing and returns the errors and the typed values', async () => {
    const mail = fakeSend();
    const outcome = await handleContact(form({ ...good, email: 'nope' }), '203.0.113.7', { send: mail.send, limiter: createRateLimiter() });
    assert.equal(outcome.status, 'invalid');
    assert.equal(mail.sent.length, 0);
    assert.equal(outcome.values.message, good.message);
  });

  test('at most 5 messages an hour per visitor; others are not affected; the hour passes', async () => {
    let clock = 1_000_000;
    const limiter = createRateLimiter(LIMITS.perHour, () => clock);
    const mail = fakeSend();
    const deps = { send: mail.send, limiter };
    for (let i = 0; i < 5; i++) assert.equal((await handleContact(form(good), 'A', deps)).status, 'sent', `message ${i + 1}`);
    assert.equal((await handleContact(form(good), 'A', deps)).status, 'limited');
    assert.equal((await handleContact(form(good), 'B', deps)).status, 'sent', 'another visitor');
    assert.equal(mail.sent.length, 6);
    clock += 60 * 60 * 1000;
    assert.equal((await handleContact(form(good), 'A', deps)).status, 'sent', 'an hour later');
  });

  test('a failed send tells the visitor, and does not use up their limit', async () => {
    const limiter = createRateLimiter(1);
    const failing = await handleContact(form(good), 'A', { send: fakeSend(false).send, limiter });
    assert.equal(failing.status, 'failed');
    assert.equal((await handleContact(form(good), 'A', { send: fakeSend().send, limiter })).status, 'sent');
  });
});

describe('one click, one email (live mail log, 2026-12-07: two emails a second apart)', () => {
  test('a second submit while the first is still sending sends nothing, and the visitor sees "sent"', async () => {
    const sent: MailMessage[] = [];
    let finish!: () => void;
    const slow = (m: MailMessage) => new Promise<MailResult>((resolve) => { sent.push(m); finish = () => resolve({ ok: true, mode: 'send', attempts: 1, ms: 1875 }); });
    const deps = { send: slow, limiter: createRateLimiter(), repeats: createRepeatGuard() };
    const first = handleContact(form(good), '203.0.113.7', deps);
    const second = await handleContact(form(good), '203.0.113.7', deps);
    finish();
    assert.equal((await first).status, 'sent');
    assert.equal(second.status, 'repeat');
    assert.equal(sent.length, 1);
  });

  test('a different message, or another visitor, still goes', async () => {
    const mail = fakeSend();
    const deps = { send: mail.send, limiter: createRateLimiter(), repeats: createRepeatGuard() };
    await handleContact(form(good), '203.0.113.7', deps);
    assert.equal((await handleContact(form({ ...good, message: 'And one more question, please.' }), '203.0.113.7', deps)).status, 'sent');
    assert.equal((await handleContact(form(good), '198.51.100.9', deps)).status, 'sent');
    assert.equal(mail.sent.length, 3);
  });

  test('after a failed send the visitor can try again; the same message is allowed again after the window', async () => {
    let clock = 0;
    const repeats = createRepeatGuard(REPEAT_MINUTES, () => clock);
    const failing = fakeSend(false);
    assert.equal((await handleContact(form(good), 'v', { send: failing.send, limiter: createRateLimiter(), repeats })).status, 'failed');
    const working = fakeSend();
    assert.equal((await handleContact(form(good), 'v', { send: working.send, limiter: createRateLimiter(), repeats })).status, 'sent');
    assert.equal((await handleContact(form(good), 'v', { send: working.send, limiter: createRateLimiter(), repeats })).status, 'repeat');
    clock += REPEAT_MINUTES * 60_000;
    assert.equal((await handleContact(form(good), 'v', { send: working.send, limiter: createRateLimiter(), repeats })).status, 'sent');
  });
});

describe('the contact limit under pressure (second pre-launch audit, 2026-12-10)', () => {
  test('many messages sent at the same moment: still only 5 an hour go out', async () => {
    let sentCount = 0;
    const slow = async (): Promise<MailResult> => { await new Promise((r) => setTimeout(r, 30)); sentCount++; return { ok: true, attempts: 1 } as MailResult; };
    const deps = { send: slow, limiter: createRateLimiter() };
    const outcomes = await Promise.all(Array.from({ length: 20 }, (_, i) => handleContact(form({ ...good, message: `message ${i}` }), '203.0.113.9', deps)));
    assert.equal(outcomes.filter((o) => o.status === 'sent').length, LIMITS.perHour);
    assert.equal(sentCount, LIMITS.perHour);
  });

  test('a failed send gives its count back', async () => {
    const limiter = createRateLimiter(1);
    assert.equal((await handleContact(form(good), 'A', { send: fakeSend(false).send, limiter })).status, 'failed');
    assert.equal(limiter.allowed('A'), true);
  });

  test('many different visitors stay fast, and memory stays bounded', () => {
    const limiter = createRateLimiter(5);
    const started = performance.now();
    for (let i = 0; i < 30_000; i++) limiter.record(`2001:db8::${i.toString(16)}`);
    assert.ok(performance.now() - started < 2000, `took ${Math.round(performance.now() - started)} ms`);
    assert.equal(limiter.allowed('2001:db8::0'), true, 'the oldest were forgotten, not the newest');
    for (let i = 0; i < 5; i++) limiter.record('2001:db8::7530');
    assert.equal(limiter.allowed('2001:db8::7530'), false, 'a recent visitor is still limited');
  });
});
