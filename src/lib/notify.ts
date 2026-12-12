// "Get notified when ordering opens" (owner, 2026-12-11): the email-only form on each bike page.
// Checks the address on the server, stops bots and floods, and saves one row per address and
// bike for /team/notify. The site sends no email; the team writes once, by hand, when checkout
// opens. Deleted after retention.notifyMonths, as the Privacy page says. Kept free of Astro so it
// can be tested on its own; src/pages/api/notify.ts takes the form.
import type { DatabaseSync } from 'node:sqlite';
import { isoTime } from './auth.ts';
import { createRateLimiter, TRAP_FIELD, type RateLimiter } from './contact.ts';
import { isValidAddress } from './mail.ts';
import { products, type Product } from '../data/products.ts';

/** Sign-ups per visitor per hour. */
export const NOTIFY_PER_HOUR = 10;
/** The whole form, in bytes: anything bigger is refused before it is read. */
export const NOTIFY_FORM_MAX_BYTES = 2048;

export type NotifyStatus = 'saved' | 'invalid' | 'limited' | 'failed';

export type NotifyOutcome =
  /** No such bike: the form was not sent from one of our bike pages. */
  | { status: 'no-bike' }
  /** A bot filled the trap field: nothing is saved, but it is told "saved". */
  | { status: 'trapped'; bike: Product }
  | { status: NotifyStatus; bike: Product };

export interface NotifyDeps {
  limiter: RateLimiter;
  save: (email: string, bike: Product) => void;
}

const field = (form: FormData, name: string) => {
  const value = form.get(name);
  return typeof value === 'string' ? value.trim() : '';
};

/** Handles one sign-up. The visitor key is locals.visitorIp. */
export function handleNotify(form: FormData, visitor: string, deps: NotifyDeps): NotifyOutcome {
  const bike = products.find((p) => p.slug === field(form, 'bike'));
  if (!bike) return { status: 'no-bike' };
  if (field(form, TRAP_FIELD) !== '') return { status: 'trapped', bike };
  const email = field(form, 'email');
  if (!isValidAddress(email)) return { status: 'invalid', bike };
  if (!deps.limiter.allowed(visitor)) return { status: 'limited', bike };
  deps.limiter.record(visitor);
  try {
    deps.save(email, bike);
  } catch (error) {
    deps.limiter.release(visitor);
    console.error(`notify: could not save a sign-up: ${(error as Error).message}`);
    return { status: 'failed', bike };
  }
  return { status: 'saved', bike };
}

/** Reads the result back from the bike page's address (?notify=...), for the message shown there. */
export function notifyStatus(value: string | null): NotifyStatus | undefined {
  return value === 'saved' || value === 'invalid' || value === 'limited' || value === 'failed' ? value : undefined;
}

export interface NotifyRequest {
  id: number;
  requested_at: string;
  email: string;
  bike_slug: string;
}

/** Saves a sign-up. The same address for the same bike again changes nothing (case ignored). */
export function saveNotifyRequest(db: DatabaseSync, email: string, bikeSlug: string, now = new Date()): void {
  db.prepare('INSERT INTO notify_requests (requested_at, email, bike_slug) VALUES (?, ?, ?) ON CONFLICT (email, bike_slug) DO NOTHING')
    .run(isoTime(now), email.toLowerCase(), bikeSlug);
}

/** Newest first. */
export function listNotifyRequests(db: DatabaseSync, limit = 2000): NotifyRequest[] {
  return db.prepare('SELECT id, requested_at, email, bike_slug FROM notify_requests ORDER BY requested_at DESC, id DESC LIMIT ?')
    .all(limit).map((row) => ({ ...row }) as unknown as NotifyRequest);
}

/** Deletes sign-ups older than `months`. Returns how many were removed. */
export function pruneNotifyRequests(db: DatabaseSync, months: number, now = new Date()): number {
  if (!Number.isInteger(months) || months < 1) throw new Error(`Refusing to prune sign-ups with months=${months}.`);
  const cutoff = new Date(now);
  cutoff.setUTCMonth(cutoff.getUTCMonth() - months);
  return Number(db.prepare('DELETE FROM notify_requests WHERE requested_at < ?').run(isoTime(cutoff)).changes);
}

/** The site's one limiter for sign-ups. Resets when the server restarts. */
export const notifyLimiter = createRateLimiter(NOTIFY_PER_HOUR);

/**
 * The Notify list as CSV, for the team's download (/team/notify.csv): one line per sign-up,
 * newest first. A cell that a spreadsheet would run as a formula (starting with = + - @, tab or
 * return) gets a leading apostrophe; cells with commas, quotes or line breaks are quoted.
 */
export function notifyCsv(rows: readonly NotifyRequest[], bikeName: (slug: string) => string): string {
  const cell = (value: string) => {
    const safe = /^[=+\-@\t\r]/.test(value) ? `'${value}` : value;
    return /[",\r\n]/.test(safe) ? `"${safe.replaceAll('"', '""')}"` : safe;
  };
  const lines = [['Signed up (UTC)', 'Email', 'Bike'], ...rows.map((r) => [r.requested_at, r.email, bikeName(r.bike_slug)])];
  return lines.map((line) => line.map(cell).join(',')).join('\r\n') + '\r\n';
}
