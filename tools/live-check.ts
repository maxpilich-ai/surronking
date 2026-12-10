// npm run live-check              check the LIVE copy right after a release (Module 12)
// npm run live-check -- --outside after go-live: through the real address (SITE_URL)
//
// Read-only. Changes nothing, saves nothing, sends no email:
//  - /healthz says ok, every key page answers, team pages ask for a login,
//    an unknown order number is "not found";
//  - the contact form REFUSES empty fields with the right message (nothing is
//    saved or sent for a refused form);
//  - the order and account counts are not lower than in the last live backup
//    (npm run backup), so a release cannot silently lose data.
// Until go-live, new.surronking.com sits behind Cloudflare Access, so the default
// asks the live server on this PC directly, with the public name in the Host header.
import http from 'node:http';
import https from 'node:https';
import path from 'node:path';
import { listBackups } from '../src/lib/backup.ts';
import { MESSAGES } from '../src/lib/contact.ts';
import { COUNTED_TABLES, DATABASE_FILE, openReadOnly, rowCounts } from '../src/lib/db.ts';
import { products } from '../src/data/products.ts';
import { backupFolder, copySettings, fail } from './copies.ts';

const outside = process.argv.includes('--outside');
const { config } = copySettings('live');
const publicUrl = new URL(config.siteUrl);
const base = outside ? config.siteUrl : `http://${config.host}:${config.port}`;
const hostHeader: Record<string, string> = outside ? {} : { Host: publicUrl.host };

const results: { ok: boolean; text: string }[] = [];
const check = (ok: boolean, text: string) => results.push({ ok, text });

/** One request. Node's fetch drops a custom Host header, so this uses http/https directly. Never follows redirects. */
function request(method: string, pathname: string, headers: Record<string, string> = {}, body?: string): Promise<{ status: number; location: string; body: string }> {
  const url = new URL(base + pathname);
  const client = url.protocol === 'https:' ? https : http;
  return new Promise((resolve, reject) => {
    const req = client.request(url, { method, headers: { ...hostHeader, ...headers }, timeout: 15_000 }, (res) => {
      let text = '';
      res.setEncoding('utf8');
      res.on('data', (chunk) => { text += chunk; });
      res.on('end', () => resolve({ status: res.statusCode ?? 0, location: String(res.headers.location ?? ''), body: text }));
    });
    req.on('timeout', () => req.destroy(new Error('no answer in 15 seconds')));
    req.on('error', reject);
    req.end(body);
  });
}
const get = (pathname: string) => request('GET', pathname);

try {
  const health = await get('/healthz');
  check(health.status === 200 && health.body.trim() === 'ok', `/healthz says "${health.body.trim().slice(0, 40)}" (${health.status})`);
} catch (error) {
  fail(`the live copy does not answer at ${base}: ${(error as Error).message}`);
}

const pages = ['/', ...products.map((p) => `/bikes/${p.slug}`), '/compare', '/help', '/about', '/contact', '/shipping', '/returns', '/privacy', '/terms', '/robots.txt', '/sitemap.xml', '/llms.txt'];
const failedPages: string[] = [];
for (const page of pages) {
  const { status } = await get(page);
  if (status !== 200) failedPages.push(`${page} (${status})`);
}
check(failedPages.length === 0, failedPages.length ? `pages not answering 200: ${failedPages.join(', ')}` : `${pages.length} key pages answer 200`);

const team = await get('/team');
check(team.status === 303 && team.location.endsWith('/team/login'), `/team asks for the login (${team.status} to ${team.location || 'nowhere'})`);
const order = await get('/order/SK-NOTREAL00?key=x');
check(order.status === 404, `an unknown order number is "not found" (${order.status})`);

// The contact form with empty fields: refused, nothing saved, nothing sent.
const form = await request('POST', '/contact', { Origin: publicUrl.origin, 'Content-Type': 'application/x-www-form-urlencoded' },
  new URLSearchParams({ name: '', email: '', message: '', website: '' }).toString());
check(form.status === 400 && form.body.includes(MESSAGES.invalid), `the contact form refuses empty fields with "${MESSAGES.invalid}" (${form.status})`);

// Data counts against the last live backup.
const db = openReadOnly(path.join(config.dataDir, DATABASE_FILE));
const now = rowCounts(db);
db.close();
const last = listBackups(backupFolder(), 'live')[0];
if (!last) {
  check(false, 'there is no live backup to compare with: run "npm run backup -- <name>" before each release');
} else {
  const lower = COUNTED_TABLES.filter((t) => now[t] < last.manifest.counts[t]);
  const higher = COUNTED_TABLES.filter((t) => now[t] > last.manifest.counts[t]);
  const age = Math.round((Date.now() - Date.parse(last.manifest.madeAt)) / 60_000);
  const list = COUNTED_TABLES.map((t) => `${t} ${last.manifest.counts[t]} -> ${now[t]}`).join(', ');
  check(lower.length === 0, `data since the backup ${path.basename(last.folder)} (${age} min ago): ${list}` +
    (lower.length ? `. FEWER ${lower.join(', ')} than before: data may be lost; the backup has it` : higher.length ? ' (new since the backup, fine)' : ' (the same)'));
}

console.log(`\nlive-check (${outside ? config.siteUrl : `${base}, as ${publicUrl.host}`}):`);
for (const r of results) console.log(`  ${r.ok ? 'ok  ' : 'FAIL'}  ${r.text}`);
if (results.some((r) => !r.ok)) fail('the live copy did not pass every check (see above).');
console.log('\nAll live checks passed.');
