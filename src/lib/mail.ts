// Every email the site sends goes through sendMail() in this file (handbook,
// Module 7). One place to fix, one place to log.
//
// - MAIL_MODE=log (stage, dev, and live until the owner switches it): prints
//   the email and sends nothing.
// - MAIL_MODE=send (live only, enforced by config.ts): sends through the Maton
//   gateway, which passes it to Gmail. Gmail sends it from the business mailbox.
// - The Maton key is read only from the SK_MATON_KEY environment variable. It is
//   never logged, printed, stored or put in an error message.
// - Every attempt is recorded in the mail_log table (db.ts, version 2).
import type { DatabaseSync } from 'node:sqlite';
import { contact } from '../data/policies.ts';
import { loadConfig, type MailMode } from './config.ts';
import { getDatabase } from './db.ts';

export const MATON_BASE = 'https://api.maton.ai';
export const SEND_URL = `${MATON_BASE}/google-mail/gmail/v1/users/me/messages/send`;
export const PROFILE_URL = `${MATON_BASE}/google-mail/gmail/v1/users/me/profile`;
export const KEY_VARIABLE = 'SK_MATON_KEY';
export const TIMEOUT_MS = 30_000;
export const RETRY_DELAY_MS = 3_000;

/**
 * Use as "to" for mail meant for the owner (contact form and the like). It means
 * "the mailbox the gateway sends from", looked up from Gmail at send time, so
 * the address is never written in the code. Mail to hello@ would come back to
 * that same Gmail through forwarding, and Gmail hides mail returning to the
 * account that sent it (owner's test, 2026-12-07).
 */
export const OWNER_MAILBOX = '(business mailbox)';

export interface MailMessage {
  /** One email address, or OWNER_MAILBOX. */
  to: string;
  subject: string;
  text: string;
  html?: string;
  /** Where replies go. Default: the public address, hello@surronking.com. */
  replyTo?: string;
}

export interface MailResult {
  ok: boolean;
  mode: MailMode;
  attempts: number;
  ms: number;
  error?: string;
}

/** What sendMail needs from the outside world. Tests replace these. */
export interface MailDeps {
  mode: MailMode;
  db: DatabaseSync;
  key?: string;
  fetch?: typeof fetch;
  sleep?: (ms: number) => Promise<void>;
  log?: (line: string) => void;
  timeoutMs?: number;
}

export class MailError extends Error {}

// One plain address: no names, no lists, no spaces or line breaks.
const ADDRESS = /^[A-Za-z0-9.!#$%&'*+/=?^_`{|}~-]+@[A-Za-z0-9](?:[A-Za-z0-9-]{0,61}[A-Za-z0-9])?(?:\.[A-Za-z0-9](?:[A-Za-z0-9-]{0,61}[A-Za-z0-9])?)+$/;

/** True for exactly one valid email address. */
export function isValidAddress(value: unknown): value is string {
  if (typeof value !== 'string' || value.length > 254) return false;
  const local = value.split('@')[0] ?? '';
  return local.length <= 64 && !local.startsWith('.') && !local.endsWith('.') && !local.includes('..') && ADDRESS.test(value);
}

/** Subject header, safe for any language: RFC 2047 encoded words when not plain ASCII. */
export function encodeHeader(value: string): string {
  if (/^[\x20-\x7e]*$/.test(value)) return value;
  // Split into short chunks without cutting a character in half.
  const words: string[] = [];
  let chunk = '';
  for (const ch of value) {
    if (Buffer.byteLength(chunk + ch) > 45) {
      words.push(chunk);
      chunk = '';
    }
    chunk += ch;
  }
  if (chunk) words.push(chunk);
  return words.map((w) => `=?UTF-8?B?${Buffer.from(w, 'utf8').toString('base64')}?=`).join('\r\n ');
}

const base64Lines = (text: string) => (Buffer.from(text, 'utf8').toString('base64').match(/.{1,76}/g) ?? ['']).join('\r\n');

/** The full email (RFC 5322 / MIME), plain text plus an optional HTML part. */
export function buildMime(message: MailMessage & { from: string; replyTo: string }, boundary = `sk-${crypto.randomUUID()}`): string {
  const headers = [
    `From: ${message.from}`,
    `To: ${message.to}`,
    `Reply-To: ${message.replyTo}`,
    `Subject: ${encodeHeader(message.subject)}`,
    `Date: ${new Date().toUTCString().replace('GMT', '+0000')}`,
    'MIME-Version: 1.0',
  ];
  const part = (type: string, body: string) =>
    [`Content-Type: ${type}; charset=UTF-8`, 'Content-Transfer-Encoding: base64', '', base64Lines(body)].join('\r\n');
  if (message.html === undefined) return [...headers, part('text/plain', message.text)].join('\r\n');
  return [
    ...headers,
    `Content-Type: multipart/alternative; boundary="${boundary}"`,
    '',
    `--${boundary}`,
    part('text/plain', message.text),
    `--${boundary}`,
    part('text/html', message.html),
    `--${boundary}--`,
    '',
  ].join('\r\n');
}

/** Checks a message before anything is sent or logged. Throws MailError. */
export function checkMessage(message: MailMessage): void {
  if (message.to !== OWNER_MAILBOX && !isValidAddress(message.to)) throw new MailError('"to" must be one valid email address.');
  if (message.replyTo !== undefined && !isValidAddress(message.replyTo)) throw new MailError('"replyTo" must be one valid email address.');
  if (typeof message.subject !== 'string' || !message.subject.trim()) throw new MailError('The subject is empty.');
  if (/[\r\n]/.test(message.subject)) throw new MailError('The subject must be one line.');
  if (message.subject.length > 200) throw new MailError('The subject is longer than 200 characters.');
  if (typeof message.text !== 'string' || !message.text.trim()) throw new MailError('The plain-text body is empty.');
  if (message.html !== undefined && typeof message.html !== 'string') throw new MailError('The HTML body must be text.');
}

const retryable = (status: number) => status === 429 || status >= 500;

// The mailbox Gmail says it sends from: used for From and for OWNER_MAILBOX.
// Asked once per run, so the business Gmail is never written in the code.
let mailbox: string | undefined;
async function getMailbox(doFetch: typeof fetch, key: string, timeoutMs: number): Promise<string> {
  if (mailbox) return mailbox;
  const response = await doFetch(PROFILE_URL, { headers: { Authorization: `Bearer ${key}` }, signal: AbortSignal.timeout(timeoutMs) });
  if (!response.ok) throw new MailError(`Could not read the sending mailbox (HTTP ${response.status}).`);
  const profile = (await response.json()) as { emailAddress?: unknown };
  if (!isValidAddress(profile.emailAddress)) throw new MailError('The gateway did not say which mailbox it sends from.');
  mailbox = profile.emailAddress;
  return mailbox;
}

/** For tests only: forget the cached mailbox. */
export function resetMailCache(): void {
  mailbox = undefined;
}

// mail_log keeps OWNER_MAILBOX as written, so the log never holds the business address.
function record(db: DatabaseSync, message: MailMessage, result: MailResult): void {
  db.prepare(
    `INSERT INTO mail_log (to_address, subject, mode, ok, error, attempts, ms)
     VALUES (?, ?, ?, ?, ?, ?, ?)`,
  ).run(message.to, message.subject, result.mode, result.ok ? 1 : 0, result.error ?? null, result.attempts, result.ms);
}

function defaultDeps(): MailDeps {
  return { mode: loadConfig().mailMode, db: getDatabase(), key: process.env[KEY_VARIABLE] };
}

/**
 * Sends one email (or, in log mode, prints it). Never throws for a failed send:
 * the result says ok or the error, and mail_log records it. Throws MailError
 * only for a message that is not valid, before anything is sent.
 */
export async function sendMail(message: MailMessage, deps: MailDeps = defaultDeps()): Promise<MailResult> {
  checkMessage(message);
  const replyTo = message.replyTo ?? contact.email;
  const started = Date.now();
  const log = deps.log ?? ((line: string) => console.log(line));

  if (deps.mode === 'log') {
    const preview = message.text.replace(/\s+/g, ' ').trim().slice(0, 300);
    log(`MAIL to ${message.to} | ${message.subject} | ${preview}`);
    const result: MailResult = { ok: true, mode: 'log', attempts: 0, ms: Date.now() - started };
    record(deps.db, message, result);
    return result;
  }

  const doFetch = deps.fetch ?? fetch;
  const sleep = deps.sleep ?? ((ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms)));
  const timeoutMs = deps.timeoutMs ?? TIMEOUT_MS;
  const key = deps.key?.trim();
  let attempts = 0;
  let error: string | undefined;

  if (!key) {
    error = `${KEY_VARIABLE} is not set.`;
  } else {
    try {
      const box = await getMailbox(doFetch, key, timeoutMs);
      const from = `"${contact.businessName}" <${box}>`;
      const to = message.to === OWNER_MAILBOX ? box : message.to;
      const raw = Buffer.from(buildMime({ ...message, to, from, replyTo }), 'utf8').toString('base64url');
      for (attempts = 1; attempts <= 2; attempts++) {
        let again = false;
        try {
          const response = await doFetch(SEND_URL, {
            method: 'POST',
            headers: { Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' },
            body: JSON.stringify({ raw }),
            signal: AbortSignal.timeout(timeoutMs),
          });
          if (response.ok) {
            error = undefined;
            break;
          }
          error = `Gateway answered HTTP ${response.status}.`;
          again = retryable(response.status);
        } catch (e) {
          const name = (e as Error).name;
          if (name !== 'TimeoutError' && name !== 'AbortError') throw e;
          error = `No answer within ${timeoutMs / 1000} seconds.`;
          again = true;
        }
        if (!again || attempts === 2) break;
        await sleep(RETRY_DELAY_MS);
      }
    } catch (e) {
      error = e instanceof MailError ? e.message : `Could not reach the gateway (${(e as Error).name}).`;
      attempts = Math.max(attempts, 1);
    }
  }

  const result: MailResult = { ok: !error, mode: 'send', attempts, ms: Date.now() - started, ...(error ? { error } : {}) };
  record(deps.db, message, result);
  if (error) log(`MAIL FAILED to ${message.to} | ${message.subject} | ${error}`);
  return result;
}
