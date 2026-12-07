// The contact form's server side (handbook, Module 7). Nothing is sent: a fake
// send function records what would be emailed.
import assert from 'node:assert/strict';
import { describe, test } from 'node:test';
import { contact } from '../src/data/policies.ts';
import { LIMITS, TRAP_FIELD, contactEmail, createRateLimiter, handleContact, readContactForm } from '../src/lib/contact.ts';
import type { MailMessage, MailResult } from '../src/lib/mail.ts';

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
  test('goes to hello@surronking.com, Reply-To the visitor, one-line subject', () => {
    const m = contactEmail(good);
    assert.equal(m.to, contact.email);
    assert.equal(m.to, 'hello@surronking.com');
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
