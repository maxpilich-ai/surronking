// The contact form (handbook, Module 7): checks the fields on the server, stops
// bots and floods, saves the message for the team pages, and emails it straight to the business mailbox
// (OWNER_MAILBOX, not hello@: see mail.ts) with Reply-To set to the visitor. Kept free of Astro so it can be tested on its own;
// src/pages/contact.astro shows the form and the result.
import { createHash } from 'node:crypto';
import { OWNER_MAILBOX, isValidAddress, type MailMessage, type MailResult } from './mail.ts';

export const LIMITS = {
  nameMax: 100,
  messageMin: 10,
  messageMax: 5000,
  /** Accepted messages per visitor per hour. */
  perHour: 5,
  /** Whole form, in bytes. Anything bigger is refused before it is read. */
  bodyMax: 20_000,
} as const;

/** The hidden field only bots fill in. Named like a real field on purpose. */
export const TRAP_FIELD = 'website';

export interface ContactValues {
  name: string;
  email: string;
  message: string;
}

export type ContactErrors = Partial<Record<keyof ContactValues, string>>;

export type ContactOutcome =
  | { status: 'sent'; values: ContactValues }
  | { status: 'invalid'; values: ContactValues; errors: ContactErrors }
  | { status: 'limited'; values: ContactValues }
  | { status: 'failed'; values: ContactValues }
  /** A bot filled the trap: dropped silently, the visitor sees "sent". */
  | { status: 'trapped'; values: ContactValues }
  /** The same message again within REPEAT_MINUTES: not sent twice, the visitor sees "sent". */
  | { status: 'repeat'; values: ContactValues };

/** What the visitor sees for each outcome. */
export const MESSAGES = {
  sent: "Thanks, your message is on its way. We'll reply to the email address you gave.",
  invalid: 'Please fix the marked fields and send again.',
  limited: 'You have sent several messages in the last hour. Please wait a while, or email us directly.',
  failed: 'Sorry, your message could not be sent just now. Please try again in a few minutes, or email us directly.',
} as const;

// Control characters other than tab, line feed and carriage return.
const CONTROL = /[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/;

const field = (form: FormData, name: string) => {
  const value = form.get(name);
  return typeof value === 'string' ? value : '';
};

/** Reads and checks the three fields. Line endings become \n; ends are trimmed. */
export function readContactForm(form: FormData): { values: ContactValues; errors: ContactErrors } {
  const values: ContactValues = {
    name: field(form, 'name').trim(),
    email: field(form, 'email').trim(),
    message: field(form, 'message').replace(/\r\n?/g, '\n').trim(),
  };
  const errors: ContactErrors = {};
  if (!values.name) errors.name = 'Please enter your name.';
  else if (values.name.length > LIMITS.nameMax) errors.name = `Please keep your name under ${LIMITS.nameMax} characters.`;
  else if (CONTROL.test(values.name) || /[\r\n\t]/.test(values.name)) errors.name = 'Your name contains characters we cannot use.';
  if (!values.email) errors.email = 'Please enter your email address, so we can reply.';
  else if (!isValidAddress(values.email)) errors.email = 'Please enter one valid email address, like name@example.com.';
  if (values.message.length < LIMITS.messageMin) errors.message = `Please write at least ${LIMITS.messageMin} characters.`;
  else if (values.message.length > LIMITS.messageMax) errors.message = `Please keep your message under ${LIMITS.messageMax} characters.`;
  else if (CONTROL.test(values.message)) errors.message = 'Your message contains characters we cannot use.';
  return { values, errors };
}

/** Counts accepted messages per visitor over the last hour. Kept in memory. */
/** A rate limiter remembers at most this many visitors at once. */
export const MAX_VISITORS = 20_000;

export function createRateLimiter(perHour: number = LIMITS.perHour, now: () => number = Date.now) {
  const hour = 60 * 60 * 1000;
  const sent = new Map<string, number[]>();
  const recent = (visitor: string) => (sent.get(visitor) ?? []).filter((t) => now() - t < hour);
  let lastSweep = 0;
  return {
    allowed(visitor: string): boolean {
      return recent(visitor).length < perHour;
    },
    record(visitor: string): void {
      const times = [...recent(visitor), now()];
      sent.delete(visitor); // re-added at the end: the Map stays in order of last use
      sent.set(visitor, times);
      // Forget visitors with nothing in the last hour, so memory stays small: at most once a
      // minute (second pre-launch audit: sweeping on every request made each one slower with
      // many visitors), and never more than MAX_VISITORS (the least recently seen go first).
      if (sent.size > 1000 && now() - lastSweep > 60_000) {
        lastSweep = now();
        for (const [key] of sent) if (recent(key).length === 0) sent.delete(key);
      }
      while (sent.size > MAX_VISITORS) sent.delete(sent.keys().next().value as string);
    },
    /** Gives back the last count, for an attempt that failed (so it can be tried again). */
    release(visitor: string): void {
      const times = recent(visitor);
      times.pop();
      sent.set(visitor, times);
    },
  };
}

export type RateLimiter = ReturnType<typeof createRateLimiter>;

/** How long the same message from the same visitor counts as a repeat. */
export const REPEAT_MINUTES = 10;

/**
 * Stops one message being sent twice (live mail log, 2026-12-07: two emails a
 * second apart from a second click while the first was still sending). A message
 * is claimed BEFORE it is sent, so a click that arrives mid-send is caught too.
 * A failed send releases it, so the visitor can try again. Kept in memory.
 */
export function createRepeatGuard(minutes: number = REPEAT_MINUTES, now: () => number = Date.now) {
  const window = minutes * 60 * 1000;
  const seen = new Map<string, number>();
  const key = (visitor: string, v: ContactValues) =>
    createHash('sha256').update(JSON.stringify([visitor, v.email.toLowerCase(), v.message])).digest('hex');
  return {
    /** True if this is new (and now claimed); false if it is a repeat. */
    claim(visitor: string, v: ContactValues): boolean {
      for (const [k, t] of seen) if (now() - t >= window) seen.delete(k);
      const k = key(visitor, v);
      if (seen.has(k)) return false;
      seen.set(k, now());
      return true;
    },
    release(visitor: string, v: ContactValues): void {
      seen.delete(key(visitor, v));
    },
  };
}

export type RepeatGuard = ReturnType<typeof createRepeatGuard>;

/** The email the owner receives, straight in the business mailbox. */
export function contactEmail(values: ContactValues): MailMessage {
  return {
    to: OWNER_MAILBOX,
    replyTo: values.email,
    subject: `Contact form: ${values.name}`,
    text: `From: ${values.name} <${values.email}>\nReply to this email to answer them.\n\n${values.message}\n`,
  };
}

export interface ContactDeps {
  send: (message: MailMessage) => Promise<MailResult>;
  limiter: RateLimiter;
  /** Drops a second copy of the same message (double click). */
  repeats?: RepeatGuard;
  /** Keeps the message for the team pages (src/lib/messages.ts), before the email goes. */
  save?: (values: ContactValues) => void;
}

/** Handles one submitted form. The visitor key is locals.visitorIp. */
export async function handleContact(form: FormData, visitor: string, deps: ContactDeps): Promise<ContactOutcome> {
  const { values, errors } = readContactForm(form);
  if (field(form, TRAP_FIELD) !== '') return { status: 'trapped', values };
  if (Object.keys(errors).length) return { status: 'invalid', values, errors };
  if (!deps.limiter.allowed(visitor)) return { status: 'limited', values };
  if (deps.repeats && !deps.repeats.claim(visitor, values)) return { status: 'repeat', values };
  // Counted now, before sending: counting after let many messages sent at the same moment
  // all pass the limit (second pre-launch audit). A failed send gives the count back.
  deps.limiter.record(visitor);
  try {
    deps.save?.(values);
  } catch (error) {
    // The email still goes; the owner reads it there.
    console.error(`contact: could not save the message: ${(error as Error).message}`);
  }
  const result = await deps.send(contactEmail(values));
  if (!result.ok) {
    deps.repeats?.release(visitor, values);
    deps.limiter.release(visitor);
    return { status: 'failed', values };
  }
  return { status: 'sent', values };
}

/** The site's one limiter (the contact page uses it). Resets when the server restarts. */
export const sharedLimiter = createRateLimiter();
/** The site's one repeat guard (the contact page uses it). */
export const sharedRepeats = createRepeatGuard();
