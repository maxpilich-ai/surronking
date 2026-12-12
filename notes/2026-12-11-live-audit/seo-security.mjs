// Live audit, parts 6 and 7 (read-only GETs): titles, descriptions, canonicals, robots, noindex,
// sitemap; security headers, cookies, locked team pages and CSV, files that must never be public,
// and keys in anything a browser downloads.
import { findInBrowserText, knownSecretValues } from '../../tools/secrets.ts';
const SITE = 'https://surronking.com';
const PAGES = ['/', '/bikes/hyper-bee-2026', '/bikes/light-bee-x-2026', '/bikes/light-bee-x2-2026', '/bikes/ultra-bee-x-hp-2026',
  '/compare', '/shipping', '/returns', '/help', '/about', '/contact', '/privacy', '/terms'];
const problems = [];
const pick = (html, re) => (html.match(re) ?? [])[1];
const titles = new Set(), descs = new Set();
const assets = new Set();
console.log('== SEO per page');
for (const p of PAGES) {
  const r = await fetch(SITE + p);
  const html = await r.text();
  const title = pick(html, /<title>([^<]*)<\/title>/);
  const desc = pick(html, /<meta name="description" content="([^"]*)"/);
  const canon = pick(html, /<link rel="canonical" href="([^"]*)"/);
  const robotsMeta = pick(html, /<meta name="robots" content="([^"]*)"/);
  const h1 = (html.match(/<h1\b/g) ?? []).length;
  const og = pick(html, /<meta property="og:image" content="([^"]*)"/);
  const xr = r.headers.get('x-robots-tag');
  console.log(`  ${p}: title ${title?.length} chars, description ${desc?.length} chars, canonical ${canon === SITE + (p === '/' ? '/' : p) ? 'ok' : canon}, h1 x${h1}, og:image ${og ? 'yes' : 'NO'}${robotsMeta ? `, robots meta "${robotsMeta}"` : ''}${xr ? `, X-Robots-Tag "${xr}"` : ''}`);
  if (!title || title.length > 60 || titles.has(title)) problems.push(`title on ${p}: ${title}`);
  if (!desc || desc.length < 70 || desc.length > 160 || descs.has(desc)) problems.push(`description on ${p}: ${desc?.length}`);
  if (canon !== SITE + (p === '/' ? '/' : p)) problems.push(`canonical on ${p}: ${canon}`);
  if (robotsMeta?.includes('noindex') || xr?.includes('noindex')) problems.push(`noindex on ${p}`);
  if (h1 !== 1) problems.push(`${h1} h1 on ${p}`);
  titles.add(title); descs.add(desc);
  for (const m of html.matchAll(/(?:src|href)="(\/[^"]+\.(?:js|css))"/g)) assets.add(m[1]);
}
const sitemap = await (await fetch(SITE + '/sitemap.xml')).text();
const locs = [...sitemap.matchAll(/<loc>([^<]+)<\/loc>/g)].map((m) => m[1]);
console.log(`  sitemap: ${locs.length} addresses, all on surronking.com: ${locs.every((l) => l.startsWith(SITE + '/'))}, lastmod on each: ${(sitemap.match(/<lastmod>/g) ?? []).length === locs.length}`);
for (const l of locs) { const s = (await fetch(l, { redirect: 'manual' })).status; if (s !== 200) problems.push(`sitemap address ${l} gives ${s}`); }
const missing = PAGES.filter((p) => !locs.includes(SITE + (p === '/' ? '/' : p)));
if (missing.length) problems.push(`not in sitemap: ${missing.join(', ')}`);
const robots = await (await fetch(SITE + '/robots.txt')).text();
console.log(`  robots.txt: Sitemap line "${pick(robots, /Sitemap: (\S+)/)}", disallows ${[...robots.matchAll(/Disallow: (\S+)/g)].map((m) => m[1]).join(' ')}`);
for (const [what, url] of [['404 page', '/no-such-page'], ['checkout page', '/checkout']]) {
  const r = await fetch(SITE + url);
  const html = await r.text();
  console.log(`  ${what}: ${r.status}, noindex ${/noindex/.test(html) || /noindex/.test(r.headers.get('x-robots-tag') ?? '')}`);
}

console.log('\n== Security headers (home page)');
const home = await fetch(SITE + '/');
for (const h of ['strict-transport-security', 'content-security-policy', 'x-frame-options', 'x-content-type-options', 'referrer-policy', 'permissions-policy', 'cross-origin-opener-policy', 'set-cookie', 'server', 'x-powered-by', 'cache-control', 'cf-cache-status'])
  console.log(`  ${h}: ${(home.headers.get(h) ?? '(none)').slice(0, 220)}`);
if (!home.headers.get('strict-transport-security')) problems.push('no Strict-Transport-Security (HSTS) header');
if (home.headers.get('set-cookie')) problems.push('home page sets a cookie');
for (const p of ['/photos/hyper-bee-2026-yellow-black.webp', assets.values().next().value]) {
  const r = await fetch(SITE + p);
  console.log(`  static ${p}: ${r.status}, CSP ${r.headers.has('content-security-policy') ? 'yes' : 'no'}, nosniff ${r.headers.get('x-content-type-options') ?? 'no'}, cache ${r.headers.get('cache-control')}`);
}

console.log('\n== Locked addresses (no login)');
for (const p of ['/team', '/team/', '/TEAM', '/team/orders', '/team/notify', '/team/notify.csv', '/team/health', '/team/messages', '/team/mail', '/team/funnel', '/api/team/x', '/styleguide', '/order/SK-NOPE?key=x', '/checkout']) {
  const r = await fetch(SITE + p, { redirect: 'manual' });
  const body = await r.text();
  console.log(`  ${p}: ${r.status}${r.headers.get('location') ? ' -> ' + r.headers.get('location') : ''}${r.headers.get('content-type')?.includes('csv') ? ' (CSV!)' : ''}`);
  if (p.startsWith('/team') && !(r.status === 303 && r.headers.get('location') === '/team/login')) problems.push(`${p} not sent to login: ${r.status}`);
  if (body.includes('@example.com') || /Signed up \(UTC\)/.test(body)) problems.push(`${p} shows data without a login`);
}
const login = await fetch(SITE + '/team/login');
console.log(`  /team/login: ${login.status}, cookie set before logging in: ${login.headers.has('set-cookie')}`);
const post = await fetch(SITE + '/api/notify', { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded', Origin: 'https://evil.example' }, body: 'bike=x', redirect: 'manual' });
console.log(`  form post from another site (/api/notify, no data saved: unknown bike): ${post.status}`);

console.log('\n== Files that must never be public');
for (const p of ['/.env', '/.env.live', '/.git/config', '/.git/HEAD', '/package.json', '/src/data/products.ts', '/src/lib/db.ts', '/dist/server/entry.mjs', '/server/entry.mjs', '/node_modules/astro/package.json', '/tools/secrets.ts', '/CLAUDE.md', '/docs/handbook.md', '/notes/', '/legacy/index.html', '/backup.json', '/surronking.db', '/healthz', '/_astro/', '/team/login/../.env']) {
  const r = await fetch(SITE + p, { redirect: 'manual' });
  const body = (await r.text()).slice(0, 2000);
  const leak = /SK_|sk_live|sk_test|rk_test|whsec_|DATA_DIR=|"dependencies"|import \{|\[core\]|ref: refs/.test(body);
  console.log(`  ${p}: ${r.status}${leak ? '  LEAK?' : ''}`);
  if (leak) problems.push(`${p} looks like a private file (${r.status})`);
}

console.log('\n== Keys in what browsers download');
const known = knownSecretValues(process.env);
let scanned = 0;
const texts = [];
for (const p of [...PAGES, '/llms.txt', '/robots.txt', '/sitemap.xml', ...assets]) { texts.push([p, await (await fetch(SITE + p)).text()]); scanned++; }
for (const [p, t] of texts) for (const f of findInBrowserText(t, known)) problems.push(`secret-looking text in ${p}: ${f.kind ?? JSON.stringify(f).slice(0, 80)}`);
console.log(`  ${scanned} files (pages, scripts, styles), compared against ${known.size} secret values on this PC and key shapes`);
console.log(problems.length ? `\nPROBLEMS (${problems.length}):\n- ${problems.join('\n- ')}` : '\nNo problems.');
