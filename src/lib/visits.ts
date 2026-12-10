// Our own visit counts (Module 11 step 3; owner 2026-12-09): daily totals in
// the database, no outside service, no cookies, no address or identifier of
// anyone. Kept retention.visitYears, as the Privacy page says.
//
// - Every request is counted by src/middleware.ts ("all requests"), with failed
//   (500 and up) and slow (over SLOW_MS) ones, by page.
// - A small script on public pages (src/components/VisitReport.astro) sends one
//   report per page view: page, referring site, seconds open, how far scrolled,
//   script errors. Only views that send it count as real; crawlers don't.
//   A view whose referrer is not our own site starts a visit: its source and
//   device are counted.
// - Events come from a fixed list (EVENTS). Anything else is refused.
// Counts are of visits and actions, not people: two bike pages are two views.
import type { DatabaseSync } from 'node:sqlite';
import { products } from '../data/products.ts';
import { publicPages } from './seo.ts';

/** Every event the site counts (handbook Module 11). The server refuses other names. */
export const EVENTS = ['view-bike', 'pick-colour', 'press-buy', 'checkout-started', 'paid', 'contact-sent'] as const;
export type EventName = (typeof EVENTS)[number];
/** Events the browser may report. The rest are counted on the server only. */
export const BROWSER_EVENTS: readonly EventName[] = ['pick-colour'];

/** The funnel, in order (handbook Module 11). */
export const FUNNEL = [
  { key: 'visits', label: 'Real visits' },
  { key: 'view-bike', label: 'Bike pages viewed' },
  { key: 'press-buy', label: 'Pressed Buy' },
  { key: 'checkout-started', label: 'Reached Stripe' },
  { key: 'paid', label: 'Paid' },
] as const;

/** An answer slower than this counts as slow (handbook: over 4 seconds). */
export const SLOW_MS = 4000;

/** What kinds of totals there are. */
export type Kind =
  | 'requests' | 'failed' | 'slow'     // every request (middleware); key = page
  | 'view'                              // real page views (reports); key = page
  | 'source' | 'device'                 // visits (views from outside the site)
  | 'event'                             // key = an EVENTS name
  | 'seconds' | 'scroll'                // real views, in buckets
  | 'script-error';                     // real views that had a script error; key = page

// ---- Days in the owner's time zone ---------------------------------------------

const dayFormat = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Chicago', year: 'numeric', month: '2-digit', day: '2-digit' });
/** "2026-12-09": the day in Minnesota (same time zone as the team pages). */
export const dayOf = (date: Date): string => dayFormat.format(date);
/** The day `n` days before `day`. */
export function daysBefore(day: string, n: number): string {
  const d = new Date(`${day}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() - n);
  return d.toISOString().slice(0, 10);
}

// ---- Names, never free text ------------------------------------------------------

const PAGE_PATHS = new Set(publicPages.map((p) => p.path));
const BIKE_PATHS = new Set(products.map((p) => `/bikes/${p.slug}`));

/**
 * The page a path counts under: a known public page, or a group. Never the raw
 * path, so random addresses (scanners) can't fill the table.
 */
export function pageKey(pathname: string): string {
  let p = pathname.toLowerCase().replace(/\/{2,}/g, '/');
  if (p.length > 1) p = p.replace(/\/$/, '');
  if (PAGE_PATHS.has(p)) return p;
  if (p.startsWith('/order/')) return '/order';
  if (p === '/team' || p.startsWith('/team/')) return '/team';
  if (p.startsWith('/api/')) return `/api/${p.split('/')[2] ?? ''}`.slice(0, 40);
  if (['/checkout', '/healthz', '/robots.txt', '/sitemap.xml', '/llms.txt'].includes(p)) return p;
  return 'other';
}

export const isBikePage = (key: string): boolean => BIKE_PATHS.has(key);

/** AI assistants, by the site that linked (handbook Module 11). */
const AI_HOSTS = ['chatgpt.com', 'chat.openai.com', 'perplexity.ai', 'claude.ai', 'copilot.microsoft.com', 'gemini.google.com'];
const NAMED: [RegExp, string][] = [
  [/(^|\.)google\.[a-z.]+$/, 'Google'],
  [/(^|\.)bing\.com$/, 'Bing'],
  [/(^|\.)duckduckgo\.com$/, 'DuckDuckGo'],
  [/(^|\.)instagram\.com$/, 'Instagram'],
  [/(^|\.)facebook\.com$/, 'Facebook'],
  [/(^|\.)youtube\.com$/, 'YouTube'],
  [/(^|\.)reddit\.com$/, 'Reddit'],
];
export const SOURCES = ['Direct', 'Google', 'Bing', 'AI assistant', 'DuckDuckGo', 'Instagram', 'Facebook', 'YouTube', 'Reddit', 'Other site'] as const;

const isAiHost = (host: string) => AI_HOSTS.some((h) => host === h || host.endsWith(`.${h}`));

/**
 * Where a page view came from, as a name only; undefined if it came from our own
 * site (a click inside the site, not a new visit). `utm` is the page's utm_source.
 */
export function sourceOf(referrer: string, ownHosts: readonly string[], utm = ''): string | undefined {
  const tag = utm.trim().toLowerCase();
  let host = '';
  try { host = referrer ? new URL(referrer).hostname.toLowerCase() : ''; } catch { host = ''; }
  if (host && ownHosts.includes(host)) return undefined;
  if (isAiHost(host) || (tag && isAiHost(tag.replace(/^https?:\/\//, '').split('/')[0]!))) return 'AI assistant';
  if (!host) return 'Direct';
  return NAMED.find(([re]) => re.test(host))?.[1] ?? 'Other site';
}

/** Phone, tablet or computer, from the browser's description of itself. */
export function deviceOf(userAgent: string): 'phone' | 'tablet' | 'computer' {
  if (/iPad|Tablet|PlayBook|Silk|(Android(?!.*Mobile))/i.test(userAgent)) return 'tablet';
  if (/Mobi|iPhone|iPod|Android|Windows Phone/i.test(userAgent)) return 'phone';
  return 'computer';
}

export const SECONDS_BUCKETS = ['under 15 s', '15 s to 1 min', '1 to 3 min', 'over 3 min'] as const;
export const secondsBucket = (s: number): string => (s < 15 ? SECONDS_BUCKETS[0] : s < 60 ? SECONDS_BUCKETS[1] : s < 180 ? SECONDS_BUCKETS[2] : SECONDS_BUCKETS[3]);
export const SCROLL_BUCKETS = ['under 25%', '25 to 50%', '50 to 75%', '75% or more'] as const;
export const scrollBucket = (pct: number): string => (pct < 25 ? SCROLL_BUCKETS[0] : pct < 50 ? SCROLL_BUCKETS[1] : pct < 75 ? SCROLL_BUCKETS[2] : SCROLL_BUCKETS[3]);

// ---- Writing --------------------------------------------------------------------

/** Adds `by` to one daily total. */
export function count(db: DatabaseSync, kind: Kind, key: string, now = new Date(), by = 1): void {
  db.prepare(
    `INSERT INTO daily_counts (day, kind, key, count) VALUES (?, ?, ?, ?)
     ON CONFLICT (day, kind, key) DO UPDATE SET count = count + excluded.count`,
  ).run(dayOf(now), kind, key.slice(0, 60), by);
}

/** Counts one event from the fixed list; refuses (and returns false for) any other name. */
export function countEvent(db: DatabaseSync, name: string, now = new Date()): boolean {
  if (!(EVENTS as readonly string[]).includes(name)) return false;
  count(db, 'event', name, now);
  return true;
}

/** Never lets counting break a page: a failure is logged and ignored. */
export function safely(what: string, fn: () => void): void {
  try { fn(); } catch (error) { console.error(`visits: could not count ${what}: ${(error as Error).message}`); }
}

/** Counts one answered request (middleware). Visit reports themselves are not counted. */
export function countRequest(db: DatabaseSync, pathname: string, status: number, ms: number, now = new Date()): void {
  const key = pageKey(pathname);
  if (key === '/api/visit') return;
  count(db, 'requests', 'all', now);
  if (status >= 500) count(db, 'failed', key, now);
  if (ms > SLOW_MS) count(db, 'slow', key, now);
}

// ---- Reports from the browser ------------------------------------------------------

export const REPORT_MAX_BYTES = 2048;

export interface Report {
  /** "view": one per page view; "event": a button pressed (BROWSER_EVENTS). */
  type: 'view' | 'event';
  page: string;
  referrer?: string;
  utm?: string;
  seconds?: number;
  scroll?: number;
  errors?: number;
  name?: string;
}

/** Checks a report and counts it. Returns what was counted, or why not. */
export function countReport(
  db: DatabaseSync, input: unknown, context: { ownHosts: readonly string[]; userAgent: string }, now = new Date(),
): { ok: true; counted: string[] } | { ok: false; reason: string } {
  if (!input || typeof input !== 'object') return { ok: false, reason: 'not an object' };
  const r = input as Record<string, unknown>;
  const str = (v: unknown, max: number) => (typeof v === 'string' ? v.slice(0, max) : '');
  const num = (v: unknown, max: number) => (typeof v === 'number' && Number.isFinite(v) ? Math.min(Math.max(Math.round(v), 0), max) : 0);
  const page = pageKey(str(r.page, 300));
  if (!PAGE_PATHS.has(page)) return { ok: false, reason: 'not a public page' };
  const counted: string[] = [];
  if (r.type === 'event') {
    const name = str(r.name, 40);
    if (!(BROWSER_EVENTS as readonly string[]).includes(name)) return { ok: false, reason: 'not an event on the list' };
    countEvent(db, name, now);
    return { ok: true, counted: [`event ${name}`] };
  }
  if (r.type !== 'view') return { ok: false, reason: 'unknown type' };
  db.exec('SAVEPOINT report');
  try {
    count(db, 'view', page, now); counted.push(`view ${page}`);
    count(db, 'seconds', secondsBucket(num(r.seconds, 86_400)), now);
    count(db, 'scroll', scrollBucket(num(r.scroll, 100)), now);
    if (num(r.errors, 1000) > 0) { count(db, 'script-error', page, now); counted.push('script-error'); }
    if (isBikePage(page)) { countEvent(db, 'view-bike', now); counted.push('event view-bike'); }
    const source = sourceOf(str(r.referrer, 500), context.ownHosts, str(r.utm, 100));
    if (source) {
      count(db, 'source', source, now);
      count(db, 'device', deviceOf(context.userAgent), now);
      counted.push(`visit from ${source}`);
    }
    db.exec('RELEASE report');
  } catch (error) {
    db.exec('ROLLBACK TO report; RELEASE report');
    throw error;
  }
  return { ok: true, counted };
}

// ---- Reading ---------------------------------------------------------------------

/** Totals per key of one kind, from day `from` to day `to` (both included). */
export function totals(db: DatabaseSync, kind: Kind, from: string, to: string): Map<string, number> {
  const rows = db.prepare('SELECT key, SUM(count) AS n FROM daily_counts WHERE kind = ? AND day BETWEEN ? AND ? GROUP BY key ORDER BY n DESC, key')
    .all(kind, from, to) as { key: string; n: number }[];
  return new Map(rows.map((r) => [r.key, r.n]));
}
const sum = (m: Map<string, number>) => [...m.values()].reduce((a, b) => a + b, 0);

export interface FunnelStep { key: string; label: string; count: number; /** Share kept from the step before, 0 to 100; undefined for the first or when the step before is 0. */ keptPct?: number }
export interface Period { from: string; to: string; requests: number; steps: FunnelStep[] }

/** The funnel for one period. */
export function funnel(db: DatabaseSync, from: string, to: string): Period {
  const events = totals(db, 'event', from, to);
  const steps: FunnelStep[] = [];
  for (const s of FUNNEL) {
    const n = s.key === 'visits' ? sum(totals(db, 'source', from, to)) : events.get(s.key) ?? 0;
    const before = steps.at(-1)?.count;
    steps.push({ key: s.key, label: s.label, count: n, ...(before ? { keptPct: Math.round((n / before) * 100) } : {}) });
  }
  return { from, to, requests: sum(totals(db, 'requests', from, to)), steps };
}

/** The last `days` days up to today, and the same number of days before them. */
export function periods(today: string, days = 7): { now: { from: string; to: string }; before: { from: string; to: string } } {
  return {
    now: { from: daysBefore(today, days - 1), to: today },
    before: { from: daysBefore(today, 2 * days - 1), to: daysBefore(today, days) },
  };
}

/** Deletes daily totals older than `years`. Returns how many rows were removed. */
export function pruneCounts(db: DatabaseSync, years: number, now = new Date()): number {
  if (!Number.isInteger(years) || years < 1) throw new Error(`Refusing to prune visit counts with years=${years}.`);
  const cutoff = new Date(now);
  cutoff.setUTCFullYear(cutoff.getUTCFullYear() - years);
  return Number(db.prepare('DELETE FROM daily_counts WHERE day < ?').run(dayOf(cutoff)).changes);
}
