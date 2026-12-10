// Our own visit counts (Module 11 step 3). Each test fails if its rule is broken:
// daily totals only, names from fixed lists, nothing about any visitor.
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { after, beforeEach, describe, test } from 'node:test';
import { privacy, retention } from '../src/data/policies.ts';
import { openDatabase } from '../src/lib/db.ts';
import { healthChecks } from '../src/lib/team.ts';
import {
  EVENTS, SLOW_MS, countEvent, countReport, countRequest, dayOf, deviceOf, funnel, pageKey, periods, pruneCounts, sourceOf, totals,
} from '../src/lib/visits.ts';

const scratch = mkdtempSync(path.join(os.tmpdir(), 'surronking-visits-test-'));
const db = openDatabase(scratch);
after(() => { db.close(); rmSync(scratch, { recursive: true, force: true }); });
beforeEach(() => db.exec('DELETE FROM daily_counts; DELETE FROM mail_log'));

const OWN = ['surronking.com', 'www.surronking.com', 'localhost'];
const PHONE = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 Mobile/15E148';
const ctx = { ownHosts: OWN, userAgent: PHONE };
const T = new Date('2026-12-09T18:00:00Z');
const today = dayOf(T);
const all = () => db.prepare('SELECT day, kind, key, count FROM daily_counts ORDER BY kind, key').all() as { day: string; kind: string; key: string; count: number }[];
const get = (kind: string, key: string) => all().find((r) => r.kind === kind && r.key === key)?.count ?? 0;

describe('names, never free text', () => {
  test('pages count under known names; anything else is "other"', () => {
    assert.equal(pageKey('/'), '/');
    assert.equal(pageKey('/Bikes/hyper-bee-2026/'), '/bikes/hyper-bee-2026');
    assert.equal(pageKey('/bikes/not-a-bike'), 'other');
    assert.equal(pageKey('/wp-admin/setup.php'), 'other');
    assert.equal(pageKey('/team/orders/SK-ABC'), '/team');
    assert.equal(pageKey('/order/SK-ABC'), '/order');
  });

  test('sources are names only: search engines, AI assistants (by site or utm_source), direct, other', () => {
    assert.equal(sourceOf('https://www.google.com/', OWN), 'Google');
    assert.equal(sourceOf('https://www.google.co.uk/search?q=surron', OWN), 'Google');
    assert.equal(sourceOf('https://gemini.google.com/app', OWN), 'AI assistant');
    for (const host of ['chatgpt.com', 'perplexity.ai', 'claude.ai', 'copilot.microsoft.com']) assert.equal(sourceOf(`https://${host}/`, OWN), 'AI assistant', host);
    assert.equal(sourceOf('', OWN, 'chatgpt.com'), 'AI assistant');
    assert.equal(sourceOf('', OWN), 'Direct');
    assert.equal(sourceOf('not a url', OWN), 'Direct');
    assert.equal(sourceOf('https://someblog.example/post', OWN), 'Other site');
    assert.equal(sourceOf('https://www.surronking.com/compare', OWN), undefined, 'a click inside our site is not a new visit');
  });

  test('device is phone, tablet or computer', () => {
    assert.equal(deviceOf(PHONE), 'phone');
    assert.equal(deviceOf('Mozilla/5.0 (iPad; CPU OS 18_0 like Mac OS X)'), 'tablet');
    assert.equal(deviceOf('Mozilla/5.0 (Linux; Android 15; SM-X710)'), 'tablet');
    assert.equal(deviceOf('Mozilla/5.0 (Linux; Android 15; Pixel 9) Mobile Safari'), 'phone');
    assert.equal(deviceOf('Mozilla/5.0 (Windows NT 10.0; Win64; x64)'), 'computer');
  });

  test('days are Minnesota days', () => {
    assert.equal(dayOf(new Date('2026-12-10T03:00:00Z')), '2026-12-09');
  });
});

describe('events from a fixed list', () => {
  test('the list is the handbook one, and any other name is refused', () => {
    assert.deepEqual([...EVENTS], ['view-bike', 'pick-colour', 'press-buy', 'checkout-started', 'paid', 'contact-sent']);
    assert.equal(countEvent(db, 'paid', T), true);
    assert.equal(countEvent(db, 'hacked', T), false);
    assert.equal(countEvent(db, 'constructor', T), false);
    assert.deepEqual(all().map((r) => r.key), ['paid']);
  });
});

describe('reports from the browser', () => {
  test('a bike page view from Google: a real view, a bike view, a visit from Google on a phone', () => {
    const out = countReport(db, { type: 'view', page: '/bikes/hyper-bee-2026', referrer: 'https://www.google.com/', seconds: 42, scroll: 80, errors: 0 }, ctx, T);
    assert.ok(out.ok);
    assert.equal(get('view', '/bikes/hyper-bee-2026'), 1);
    assert.equal(get('event', 'view-bike'), 1);
    assert.equal(get('source', 'Google'), 1);
    assert.equal(get('device', 'phone'), 1);
    assert.equal(get('seconds', '15 s to 1 min'), 1);
    assert.equal(get('scroll', '75% or more'), 1);
    assert.equal(get('script-error', '/bikes/hyper-bee-2026'), 0);
  });

  test('a click inside the site is a view but not a new visit', () => {
    countReport(db, { type: 'view', page: '/compare', referrer: 'https://surronking.com/', seconds: 3, scroll: 10 }, ctx, T);
    assert.equal(get('view', '/compare'), 1);
    assert.equal(all().filter((r) => r.kind === 'source' || r.kind === 'device').length, 0);
  });

  test('refused: private or unknown pages, unknown types, server-only events, junk', () => {
    for (const bad of [
      { type: 'view', page: '/team' }, { type: 'view', page: '/order/SK-ABC' }, { type: 'view', page: '/random' },
      { type: 'hack', page: '/' }, { type: 'event', page: '/', name: 'paid' }, { type: 'event', page: '/', name: 'press-buy' },
      { type: 'event', page: '/', name: 'anything' }, null, 'text', 42, [],
    ]) assert.equal(countReport(db, bad, ctx, T).ok, false, JSON.stringify(bad));
    assert.equal(all().length, 0);
  });

  test('a colour pick from the browser is counted', () => {
    assert.ok(countReport(db, { type: 'event', page: '/bikes/hyper-bee-2026', name: 'pick-colour' }, ctx, T).ok);
    assert.equal(get('event', 'pick-colour'), 1);
  });

  test('nothing a visitor sent is stored as text: no address, no referrer, no browser string', () => {
    countReport(db, {
      type: 'view', page: '/', referrer: 'https://someblog.example/private-page?user=jane', utm: 'newsletter-jane',
      seconds: 1e12, scroll: -5, errors: 3, extra: 'ignored',
    }, { ownHosts: OWN, userAgent: 'Agent 203.0.113.7 jane@example.com' }, T);
    const text = JSON.stringify(all());
    assert.equal(get('source', 'Other site'), 1, 'it was counted');
    for (const leak of ['someblog', 'private', 'jane', '203.0.113.7', 'Agent', 'newsletter', 'ignored']) assert.ok(!text.includes(leak), leak);
    const cols = (db.prepare('PRAGMA table_info(daily_counts)').all() as { name: string }[]).map((c) => c.name);
    assert.deepEqual(cols, ['day', 'kind', 'key', 'count'], 'the table can only hold totals');
  });
});

describe('requests (middleware)', () => {
  test('every request counts; failed and slow ones by page; reports themselves are not counted', () => {
    countRequest(db, '/', 200, 50, T);
    countRequest(db, '/api/checkout', 502, 100, T);
    countRequest(db, '/bikes/hyper-bee-2026', 200, SLOW_MS + 1, T);
    countRequest(db, '/api/visit', 204, 1, T);
    assert.equal(get('requests', 'all'), 3);
    assert.equal(get('failed', '/api/checkout'), 1);
    assert.equal(get('slow', '/bikes/hyper-bee-2026'), 1);
  });

  test('scanners hitting random addresses add to one "other" line, not one line each', () => {
    for (let i = 0; i < 50; i++) countRequest(db, `/scan-${i}.php`, 500, 1, T);
    assert.equal(all().filter((r) => r.kind === 'failed').length, 1);
    assert.equal(get('failed', 'other'), 50);
  });

  test('Health shows failed requests as a problem and slow answers to check', () => {
    countRequest(db, '/api/checkout', 500, 10, T);
    countRequest(db, '/', 200, SLOW_MS + 500, T);
    const lines = healthChecks(db, { siteCopy: 'stage', mailMode: 'log', startedAt: T, stripeProblems: [] }, T);
    assert.equal(lines.find((l) => l.name === 'Failed requests')?.level, 'problem');
    assert.equal(lines.find((l) => l.name === 'Slow answers')?.level, 'check');
    assert.equal(lines.find((l) => l.name === 'Browser errors')?.level, 'ok');
  });
});

describe('the funnel', () => {
  test('this week beside last week, with the share kept between steps', () => {
    const p = periods(today, 7);
    assert.deepEqual(p.now, { from: '2026-12-03', to: '2026-12-09' });
    assert.deepEqual(p.before, { from: '2026-11-26', to: '2026-12-02' });
    for (let i = 0; i < 10; i++) countReport(db, { type: 'view', page: '/', referrer: '' }, ctx, T);
    for (let i = 0; i < 5; i++) countReport(db, { type: 'view', page: '/bikes/hyper-bee-2026', referrer: 'https://surronking.com/' }, ctx, T);
    countEvent(db, 'press-buy', T);
    countEvent(db, 'press-buy', T);
    countEvent(db, 'checkout-started', T);
    countEvent(db, 'paid', new Date('2026-11-30T18:00:00Z'));
    const f = funnel(db, p.now.from, p.now.to);
    assert.deepEqual(f.steps.map((s) => s.count), [10, 5, 2, 1, 0]);
    assert.deepEqual(f.steps.map((s) => s.keptPct), [undefined, 50, 40, 50, 0]);
    assert.equal(funnel(db, p.before.from, p.before.to).steps.at(-1)!.count, 1, 'last week\'s sale is in last week');
  });

  test(`totals older than ${retention.visitYears} years are deleted`, () => {
    countEvent(db, 'paid', new Date('2024-12-01T18:00:00Z'));
    countEvent(db, 'paid', T);
    assert.equal(pruneCounts(db, retention.visitYears, T), 1);
    assert.equal(totals(db, 'event', '2000-01-01', today).get('paid'), 1);
  });
});

describe('the Privacy page says it', () => {
  test('the owner\'s approved wording, and the 2 years', () => {
    const text = privacy.sections.flatMap((s) => [s.heading, ...s.paragraphs]).join('\n');
    assert.match(text, /Cookies and visit counts/);
    assert.match(text, /which of our buttons were pressed, and whether a page had an error\./, 'script errors are counted, so the page says so');
    assert.match(text, /we keep no IP address and no identifier for any visitor, and we never share them\./);
    assert.match(text, new RegExp(`Daily visit totals: ${retention.visitYears} years`));
  });
});
