// Fills the STAGE copy with made-up orders, messages and emails, so the team
// pages can be checked with something in them (Module 11 step 2).
//
//   npm run stage-seed
//
// Refuses to run on any copy but stage. Running it again first removes the
// test data it made before (orders with a cs_test_seed_ session, and messages,
// emails and log lines from @example.com) and replaces stage's visit counts
// (daily totals can't say who made them; on stage they are all test data).
// Every name, address and phone number is made up (example.com, 555-01xx).
import { contact } from '../src/data/policies.ts';
import { products } from '../src/data/products.ts';
import { isoTime } from '../src/lib/auth.ts';
import { assertDataDirOutside, loadConfig } from '../src/lib/config.ts';
import { openDatabase } from '../src/lib/db.ts';
import { saveStep, type Step } from '../src/lib/fulfilment.ts';
import { saveMessage } from '../src/lib/messages.ts';
import { saveNotifyRequest } from '../src/lib/notify.ts';
import { attachSession, markPaid, startOrder } from '../src/lib/orders.ts';
import { SCROLL_BUCKETS, SECONDS_BUCKETS, count } from '../src/lib/visits.ts';

process.loadEnvFile('.env.stage');
const config = loadConfig();
if (config.siteCopy !== 'stage' || config.mailMode !== 'log') {
  console.error('This only runs on the stage copy (SITE_COPY=stage, MAIL_MODE=log). Nothing was changed.');
  process.exit(1);
}
assertDataDirOutside(config.dataDir, process.cwd());
const db = openDatabase(config.dataDir);
const ACTOR = 'test-data@example.com';
const now = Date.now();
const ago = (hours: number) => new Date(now - hours * 3_600_000);
const bike = (slug: string) => products.find((p) => p.slug === slug)!;

const links: string[] = [];
db.exec('BEGIN IMMEDIATE');
try {
  db.exec(`DELETE FROM orders WHERE stripe_session_id LIKE 'cs_test_seed_%';
           DELETE FROM messages WHERE email LIKE '%@example.com';
           DELETE FROM notify_requests WHERE email LIKE '%@example.com';
           DELETE FROM mail_log WHERE to_address LIKE '%@example.com';
           DELETE FROM action_log WHERE actor = '${ACTOR}';`);

  type Plan = { slug: string; colour: string; name: string; state: string; city: string; hoursAgo: number; steps: Step[] };
  const paid: Plan[] = [
    { slug: 'hyper-bee-2026', colour: 'Yellow', name: 'Jordan Avery', state: 'MN', city: 'Duluth', hoursAgo: 3, steps: [] },
    { slug: 'light-bee-x-2026', colour: 'Purple', name: 'Casey Morgan', state: 'TX', city: 'Austin', hoursAgo: 60, steps: [] },
    { slug: 'ultra-bee-x-hp-2026', colour: products.find((p) => p.slug === 'ultra-bee-x-hp-2026')!.colours[0]!.name, name: 'Riley Brooks', state: 'CO', city: 'Denver', hoursAgo: 24 * 9, steps: ['sent_to_supplier'] },
    { slug: 'light-bee-x2-2026', colour: 'Desert Brown', name: 'Taylor Quinn', state: 'OR', city: 'Bend', hoursAgo: 24 * 40, steps: ['sent_to_supplier', 'shipped'] },
    { slug: 'hyper-bee-2026', colour: 'Green', name: 'Morgan Lee', state: 'WI', city: 'Madison', hoursAgo: 24 * 60, steps: ['sent_to_supplier', 'shipped', 'delivered'] },
    { slug: 'light-bee-x-2026', colour: 'Black', name: 'Jamie Fox', state: 'AK', city: 'Anchorage', hoursAgo: 5, steps: [] },
    { slug: 'light-bee-x-2026', colour: 'White', name: 'Sam Rivera', state: 'FL', city: 'Tampa', hoursAgo: 24 * 4, steps: ['cancelled'] },
  ];
  paid.forEach((p, i) => {
    const { order, key } = startOrder(db, bike(p.slug), p.colour);
    links.push(`  ${(p.steps.at(-1) ?? 'paid').padEnd(17)} ${config.siteUrl.replace(/\/$/, '')}/order/${order.id}?key=${encodeURIComponent(key)}`);
    const session = `cs_test_seed_${i}`;
    attachSession(db, order.id, session);
    const email = `${p.name.split(' ')[0]!.toLowerCase()}@example.com`;
    markPaid(db, order.id, session, {
      customerName: p.name, customerEmail: email, customerPhone: `+1612555010${i}`,
      ship: { name: p.name, line1: `${100 + i} Example Street`, line2: i % 2 ? 'Apt 2' : null, city: p.city, state: p.state, postalCode: '55401', country: 'US' },
    });
    const paidAt = ago(p.hoursAgo);
    db.prepare('UPDATE orders SET created_at = ?, paid_at = ? WHERE id = ?').run(isoTime(new Date(paidAt.getTime() - 300_000)), isoTime(paidAt), order.id);
    db.prepare("INSERT INTO mail_log (sent_at, to_address, subject, mode, ok, attempts, ms) VALUES (?, ?, ?, 'log', 1, 0, 1)")
      .run(isoTime(paidAt), email, `Your ${contact.businessName} order ${order.id}`);
    let from: Step = 'paid';
    p.steps.forEach((to, k) => {
      const at = new Date(paidAt.getTime() + (k + 1) * 3 * 86_400_000);
      const tracking = to === 'shipped' ? { carrier: 'UPS', number: `1Z999AA1012345678${i}`, url: `https://www.example.com/track/1Z999AA1012345678${i}` } : undefined;
      const result = saveStep(db, { id: order.id, from, to, actor: ACTOR, ...(tracking ? { tracking } : {}), refunded: true }, at);
      if (!result.ok) throw new Error(`${order.id} ${from} -> ${to}: ${result.reason}`);
      from = to;
    });
  });

  const unpaid: [string, string, 'started' | 'expired' | 'failed', number][] = [
    ['hyper-bee-2026', 'Blue', 'started', 1],
    ['ultra-bee-x-hp-2026', products.find((p) => p.slug === 'ultra-bee-x-hp-2026')!.colours[0]!.name, 'expired', 30],
    ['light-bee-x2-2026', 'Glacier White', 'failed', 24 * 6],
  ];
  unpaid.forEach(([slug, colour, status, hours], i) => {
    const { order } = startOrder(db, bike(slug), colour);
    db.prepare('UPDATE orders SET stripe_session_id = ?, status = ?, created_at = ? WHERE id = ?')
      .run(`cs_test_seed_unpaid_${i}`, status, isoTime(ago(hours)), order.id);
  });

  const messages: [string, string, string, number][] = [
    ['Alex Kim', 'alex@example.com', 'Hi, does the Light Bee X come with a charger? And how long is delivery to Ohio?', 2],
    ['Pat Lane', 'pat@example.com', 'I ordered last week. Can I still change the colour from Black to Green?\n\nThanks,\nPat', 26],
    ['Drew Hall', 'drew@example.com', 'Do you ship to Hawaii?', 24 * 12],
  ];
  for (const [name, email, message, hours] of messages) saveMessage(db, { name, email, message }, ago(hours));
  // "Get notified when checkout opens" sign-ups (one person asked about two bikes).
  const signUps: [string, string, number][] = [
    ['sam.ortiz@example.com', 'light-bee-x-2026', 3],
    ['sam.ortiz@example.com', 'ultra-bee-x-hp-2026', 2],
    ['jo.kim@example.com', 'hyper-bee-2026', 30],
    ['lee.park@example.com', 'light-bee-x2-2026', 72],
  ];
  for (const [email, slug, hours] of signUps) saveNotifyRequest(db, email, slug, ago(hours));
  db.prepare("INSERT INTO mail_log (sent_at, to_address, subject, mode, ok, error, attempts, ms) VALUES (?, 'drew@example.com', 'Test: a failed email', 'send', 0, 'Gateway answered HTTP 503.', 2, 3100)")
    .run(isoTime(ago(20)));

  // 14 days of made-up visit totals: the second week a little busier than the first.
  db.exec('DELETE FROM daily_counts');
  const pages = ['/', ...products.map((p) => `/bikes/${p.slug}`), '/compare', '/help', '/shipping', '/returns', '/contact', '/about'];
  for (let d = 0; d < 14; d++) {
    const at = ago(d * 24 + 1);
    const busy = d < 7 ? 1.2 : 1;
    const visits = Math.round((28 + ((d * 7) % 11)) * busy);
    const sources: [string, number][] = [['Google', 0.45], ['Direct', 0.25], ['AI assistant', 0.12], ['Bing', 0.06], ['Instagram', 0.07], ['Other site', 0.05]];
    for (const [name, share] of sources) count(db, 'source', name, at, Math.round(visits * share));
    for (const [name, share] of [['phone', 0.68], ['computer', 0.27], ['tablet', 0.05]] as const) count(db, 'device', name, at, Math.round(visits * share));
    pages.forEach((page, k) => count(db, 'view', page, at, Math.max(1, Math.round(visits * (k === 0 ? 0.8 : k <= 4 ? 0.35 : 0.12)))));
    const bikeViews = Math.round(visits * 1.4);
    count(db, 'event', 'view-bike', at, bikeViews);
    count(db, 'event', 'pick-colour', at, Math.round(bikeViews * 0.3));
    count(db, 'event', 'press-buy', at, Math.round(bikeViews * (d < 7 ? 0.05 : 0.04)));
    count(db, 'event', 'checkout-started', at, Math.round(bikeViews * (d < 7 ? 0.04 : 0.03)));
    if (d % 4 === 1) count(db, 'event', 'paid', at, 1);
    if (d % 3 === 0) count(db, 'event', 'contact-sent', at, 1);
    SECONDS_BUCKETS.forEach((b, k) => count(db, 'seconds', b, at, Math.round(visits * [0.3, 0.4, 0.2, 0.1][k]!)));
    SCROLL_BUCKETS.forEach((b, k) => count(db, 'scroll', b, at, Math.round(visits * [0.25, 0.25, 0.2, 0.3][k]!)));
    count(db, 'requests', 'all', at, visits * 9);
  }
  count(db, 'failed', '/api/checkout', ago(30), 1);
  count(db, 'slow', '/bikes/hyper-bee-2026', ago(50), 2);

  db.exec('COMMIT');
} catch (error) {
  db.exec('ROLLBACK');
  db.close();
  throw error;
}
db.close();
console.log('Stage test data saved: 7 paid orders, 3 unpaid, 3 messages, 4 checkout sign-ups, their emails (one failed), and 14 days of visit totals.');
console.log(`The buyers' private order pages (stage test data only):\n${links.join('\n')}`);
