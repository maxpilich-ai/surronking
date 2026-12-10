// Second pre-launch audit (2026-12-10): try to break the STAGE copy on purpose with plain
// HTTP requests (no browser). Only talks to http://127.0.0.1:8081. Stage sends no email
// (MAIL_MODE=log) and uses Stripe test mode. Wrong team passwords are NOT tried here (that
// would lock team logins for 15 minutes; login-race.mjs does that, last).
//
//   node notes/2026-12-10-pre-launch-audit-2/break-it.mjs [order links file]
//
// Prints one line per check: ok / FAIL, the request, what came back. Exit 1 if any FAIL.
import { readFileSync } from 'node:fs';
import { request as httpRequest } from 'node:http';
import { connect } from 'node:net';

const BASE = 'http://127.0.0.1:8081';
const results = [];
const check = (ok, what, got) => { results.push({ ok, what, got }); console.log(`${ok ? 'ok  ' : 'FAIL'}  ${what}  ->  ${got}`); };

/** A raw request, so odd methods, hosts and paths go out exactly as written. */
function raw(method, path, { headers = {}, body } = {}) {
  return new Promise((resolve) => {
    const sent = Object.fromEntries(Object.entries({ Host: 'localhost:8081', ...headers }).filter(([, v]) => v !== undefined));
    const req = httpRequest({ host: '127.0.0.1', port: 8081, method, path, headers: sent, insecureHTTPParser: false }, (res) => {
      const chunks = [];
      res.on('data', (c) => chunks.push(c));
      res.on('end', () => resolve({ status: res.statusCode, headers: res.headers, body: Buffer.concat(chunks).toString('utf8') }));
    });
    req.on('error', (e) => resolve({ status: 0, headers: {}, body: e.message }));
    req.setTimeout(15000, () => { req.destroy(new Error('timeout')); });
    if (body !== undefined) req.write(body);
    req.end();
  });
}
const form = (o) => new URLSearchParams(o).toString();
const FORM = { 'Content-Type': 'application/x-www-form-urlencoded' };
const noServerError = (r) => r.status > 0 && r.status < 500;

// ---- 1. Odd methods on every kind of route: never a server error ----
const ROUTES = ['/', '/bikes/hyper-bee-2026', '/contact', '/checkout', '/api/checkout', '/api/stripe/webhook', '/api/visit', '/team', '/team/login', '/team/logout', '/order/SK-NOPE', '/healthz', '/sitemap.xml', '/llms.txt', '/robots.txt'];
for (const path of ROUTES) {
  for (const method of ['PUT', 'DELETE', 'PATCH', 'OPTIONS', 'TRACE']) {
    const r = await raw(method, path);
    // TRACE (and TRACK, CONNECT) are answered by src/start.ts with 405, before Astro.
    check(method === 'TRACE' ? r.status === 405 : noServerError(r), `${method} ${path}`, r.status);
  }
}

// ---- 2. Host header ----
for (const [host, want] of [['evil.example', 421], ['localhost:8081@evil.example', 421], ['LOCALHOST:8081', 'not 421'], ['localhost.', 'not 421'], ['127.0.0.1:8081', 'not 421']]) {
  const r = await raw('GET', '/', { headers: { Host: host } });
  check(want === 'not 421' ? r.status !== 421 && r.status < 500 : r.status === want, `GET / with Host "${host}"`, r.status);
}

// An empty or missing Host header, sent raw (Node's client would fill one in).
for (const text of ['GET / HTTP/1.1\r\nHost: \r\nConnection: close\r\n\r\n', 'GET / HTTP/1.0\r\n\r\n']) {
  const status = await new Promise((resolve) => {
    const s = connect(8081, '127.0.0.1', () => s.write(text));
    let d = '';
    s.on('data', (c) => { d += c; });
    s.on('end', () => resolve(Number(d.split(' ')[1])));
    s.on('error', () => resolve(0));
  });
  check(status === 421 || status === 400, `GET / with ${text.includes('Host:') ? 'an empty' : 'no'} Host header (raw)`, status);
}

// ---- 3. Paths that try to reach files outside the site ----
const SNEAKY = ['/.env', '/.env.stage', '/.env.live', '/.git/config', '/package.json', '/src/lib/db.ts', '/dist/server/entry.mjs', '/node_modules/astro/package.json',
  '/%2e%2e/%2e%2e/package.json', '/..%2f..%2fpackage.json', '/photos/..%5c..%5c.env', '/photos/%2e%2e/%2e%2e/.env.stage', '/photos/..%252f..%252f.env', '/_astro/../../.env',
  '//etc/passwd', '/%00', '/photos/%00.webp', `/${'a'.repeat(9000)}`, '/bikes/%2e%2e%2fteam', '/team/../team', '/team/%2e%2e/team/health', '/TEAM/health', '/team%2fhealth', '/team/health/', '/team/health.astro'];
for (const path of SNEAKY) {
  const r = await raw('GET', path);
  const leaked = /SK_|DATA_DIR=|\[core\]|"dependencies"|DatabaseSync|root:x:/.test(r.body);
  const teamOpen = /\/team/i.test(path) && r.status === 200 && !/name="password"/.test(r.body);
  check(noServerError(r) && !leaked && !teamOpen, `GET ${path.length > 80 ? `${path.slice(0, 40)}...(${path.length} chars)` : path}`, `${r.status}${leaked ? ' LEAK' : ''}${teamOpen ? ' TEAM PAGE OPEN' : ''}`);
}

// Astro's built-in endpoints the site doesn't use: closed (src/lib/request-guard.ts).
for (const path of ['/_image?href=%2Ffavicon.svg&f=svg', '/_image?href=%2Fserver%2Fentry.mjs%3F%2Fa.svg%3Fb&f=svg', '/_image?href=%2Fphotos%2Fhyper-bee-2026-black-blue.webp&f=avif&q=91', '/_server-islands/x']) {
  const r = await raw('GET', path);
  check(r.status === 404, `GET ${path.slice(0, 60)}`, r.status);
}

// ---- 4. Odd query strings on every public page: never an error, never echoed unescaped ----
const sitemap = (await raw('GET', '/sitemap.xml')).body;
const PAGES = [...sitemap.matchAll(/<loc>([^<]+)<\/loc>/g)].map((m) => new URL(m[1]).pathname);
const EVIL = ['colour=%3Cscript%3Ealert(1)%3C%2Fscript%3E', 'checkout=__proto__', 'checkout=constructor', 'checkout=toString', 'checkout=busy', 'colour=Black&colour=Red', `q=${'%F0%9F'.repeat(50)}`, 'a[b]=c', '%ZZ=1'];
for (const page of PAGES) {
  for (const q of EVIL) {
    const r = await raw('GET', `${page}?${q}`);
    check(noServerError(r) && !r.body.includes('<script>alert(1)') && !r.body.includes('[object') && !/undefined<\//.test(r.body), `GET ${page}?${q.slice(0, 40)}`, r.status);
  }
}

// ---- 5. Contact form ----
const contactTry = async (what, fields, extra = {}, wantStatus) => {
  const body = extra.body ?? form(fields);
  const r = await raw('POST', '/contact', { headers: { ...FORM, 'Content-Length': Buffer.byteLength(body), ...(extra.headers ?? {}) }, body });
  check(wantStatus ? r.status === wantStatus : noServerError(r), `contact: ${what}`, r.status);
  return r;
};
await contactTry('from another site (Origin)', { name: 'A', email: 'a@example.com', message: 'hi' }, { headers: { Origin: 'https://evil.example' } }, 403);
await contactTry('from another site (Sec-Fetch-Site)', { name: 'A', email: 'a@example.com', message: 'hi' }, { headers: { 'Sec-Fetch-Site': 'cross-site' } }, 403);
await contactTry('JSON body', {}, { body: '{"name":"a"}', headers: { 'Content-Type': 'application/json', 'Content-Length': 12 } });
await contactTry('1 MB body', {}, { body: `message=${'x'.repeat(1_000_000)}` }, 413);
await contactTry('email with a line break (header injection)', { name: 'A', email: 'a@example.com\r\nBcc: victim@example.com', message: 'hi' }, {}, 400);
await contactTry('name with a line break', { name: 'A\r\nBcc: victim@example.com', email: 'a@example.com', message: 'hi' });
await contactTry('trap field filled', { name: 'Bot', email: 'bot@example.com', message: 'spam', website: 'http://spam.example' });
await contactTry('20,000-character message', { name: 'A', email: 'a@example.com', message: 'y'.repeat(20000) });
await contactTry('missing fields', { name: '', email: '', message: '' }, {}, 400);
await contactTry('odd email shapes', { name: 'A', email: '"a b"@[127.0.0.1]', message: 'hi' });
await contactTry('repeated fields', {}, { body: 'name=A&name=B&email=a@example.com&email=b@example.com&message=hi' });
await contactTry('no Content-Length (chunked)', {}, { body: 'name=A', headers: { 'Transfer-Encoding': 'chunked', 'Content-Length': undefined } });

// ---- 6. Buy (POST /api/checkout) ----
const buy = async (what, body, headers = {}, want) => {
  const r = await raw('POST', '/api/checkout', { headers: { ...FORM, 'Content-Length': Buffer.byteLength(body), ...headers }, body });
  const ok = want ? want(r) : noServerError(r);
  check(ok, `buy: ${what}`, `${r.status} ${r.headers.location ?? ''}`.trim());
  return r;
};
await buy('unknown bike', form({ bike: 'nope', colour: 'Black' }), {}, (r) => r.status === 303 && r.headers.location === '/#bikes');
await buy('colour of another bike', form({ bike: 'hyper-bee-2026', colour: 'Black' }), {}, (r) => r.status === 303 && !String(r.headers.location).includes('stripe'));
await buy('price sent along (must be ignored)', form({ bike: 'nope', colour: 'Yellow', price: '1', amount: '1' }), {}, (r) => r.status === 303);
await buy('from another site', form({ bike: 'hyper-bee-2026', colour: 'Yellow' }), { Origin: 'https://evil.example' }, (r) => r.status === 403);
await buy('JSON body', '{"bike":"hyper-bee-2026"}', { 'Content-Type': 'application/json' }, (r) => r.status === 400);
await buy('oversized body', `bike=${'x'.repeat(5000)}`, {}, (r) => r.status === 400);
await buy('bike name with a path in it', form({ bike: '../team', colour: 'Black' }), {}, (r) => r.status === 303 && r.headers.location === '/#bikes');
await buy('__proto__ as bike', form({ bike: '__proto__', colour: 'constructor' }), {}, (r) => r.status === 303 && r.headers.location === '/#bikes');

// ---- 7. Stripe webhook: only signed events count ----
const hook = async (what, body, headers, want) => {
  const r = await raw('POST', '/api/stripe/webhook', { headers: { 'Content-Type': 'application/json', 'Content-Length': Buffer.byteLength(body), ...headers }, body });
  check(want(r), `webhook: ${what}`, `${r.status} ${r.body.slice(0, 60)}`);
};
const fakeEvent = JSON.stringify({ id: 'evt_fake', type: 'checkout.session.completed', data: { object: { id: 'cs_fake', payment_status: 'paid', amount_total: 1, metadata: { order: 'SK-AAAAAAAAAA' } } } });
await hook('no signature', fakeEvent, {}, (r) => r.status === 400);
await hook('made-up signature', fakeEvent, { 'Stripe-Signature': `t=${Math.floor(Date.now() / 1000)},v1=${'0'.repeat(64)}` }, (r) => r.status === 400);
await hook('old timestamp', fakeEvent, { 'Stripe-Signature': 't=1000000000,v1=abc' }, (r) => r.status === 400);
await hook('not JSON', 'hello', { 'Stripe-Signature': 't=1,v1=a' }, (r) => r.status === 400);
await hook('2 MB body', 'x'.repeat(2_000_000), {}, (r) => r.status === 413);

// ---- 8. Order pages ----
const links = process.argv[2] ? readFileSync(process.argv[2], 'utf8').match(/\/order\/[^\s]+/g) ?? [] : [];
if (links.length >= 2) {
  const [a, b] = links.map((l) => new URL(l, BASE));
  const r1 = await raw('GET', a.pathname + a.search);
  check(r1.status === 200 && /no-store/.test(r1.headers['cache-control'] ?? '') && r1.headers['referrer-policy'] === 'no-referrer', 'order page with its key: 200, no-store, no-referrer', `${r1.status} ${r1.headers['cache-control']} ${r1.headers['referrer-policy']}`);
  for (const [what, path] of [['no key', a.pathname], ['another order\'s key', `${a.pathname}?key=${b.searchParams.get('key')}`], ['key one letter off', `${a.pathname}?key=${a.searchParams.get('key').slice(0, -1)}A`], ['two keys', `${a.pathname}?key=x&key=${a.searchParams.get('key')}`], ['very long key', `${a.pathname}?key=${'k'.repeat(5000)}`], ['lowercase id', `${a.pathname.toLowerCase()}${a.search}`]]) {
    const r = await raw('GET', path);
    check(r.status === 404 && !r.body.includes('Delivery to'), `order page, ${what}`, r.status);
  }
}

// ---- 9. Visit reports ----
let accepted = 0;
for (let i = 0; i < 5; i++) {
  const body = JSON.stringify({ page: '/', event: `x${i}<script>`, ref: 'https://evil.example/' + 'a'.repeat(100), seconds: -5, scroll: 1e9 });
  const r = await raw('POST', '/api/visit', { headers: { 'Content-Type': 'application/json', 'Content-Length': Buffer.byteLength(body) }, body });
  if (r.status < 300) accepted++;
  if (r.status >= 500) check(false, 'visit report with junk', r.status);
}
check(true, 'visit reports with junk values answer without error', `${accepted}/5 answered`);
for (const [what, body, type] of [['3 KB', 'x'.repeat(3000), 'application/json'], ['not JSON', '{{{', 'application/json'], ['form type', 'a=b', 'application/x-www-form-urlencoded']]) {
  const r = await raw('POST', '/api/visit', { headers: { 'Content-Type': type, 'Content-Length': Buffer.byteLength(body) }, body });
  check(noServerError(r), `visit report: ${what}`, r.status);
}

// ---- 10. Team area without logging in ----
for (const path of ['/team', '/team/health', '/team/funnel', '/team/mail', '/team/messages', '/team/orders/SK-AAAAAAAAAA']) {
  for (const cookie of ['', '__Host-team=forged', '__Host-team=' + 'a'.repeat(64), 'team=x; __Host-team=../../etc']) {
    const r = await raw('GET', path, { headers: cookie ? { Cookie: cookie } : {} });
    check(r.status === 303 && String(r.headers.location).startsWith('/team/login'), `GET ${path}${cookie ? ` with cookie ${cookie.slice(0, 24)}` : ''}`, `${r.status} ${r.headers.location ?? ''}`);
  }
}
{
  const body = form({ step: 'cancelled', from: 'paid', refunded: '1' });
  const r = await raw('POST', '/team/orders/SK-AAAAAAAAAA', { headers: { ...FORM, 'Content-Length': Buffer.byteLength(body) }, body });
  check(r.status === 303 && String(r.headers.location).startsWith('/team/login'), 'POST an order change without logging in', `${r.status} ${r.headers.location ?? ''}`);
  const r2 = await raw('POST', '/team/logout', { headers: { Origin: 'https://evil.example' } });
  check(r2.status === 403, 'log out from another site', r2.status);
}

// ---- 11. Security headers on every kind of answer ----
// (/sitemap.xml, /robots.txt and /llms.txt are made at build time and served as plain files,
// like photos: Astro sends them before the middleware, so without these headers; see below.)
const KINDS = ['/', '/bikes/hyper-bee-2026', '/contact', '/team/login', '/this-is-not-a-page', '/healthz', '/blog.html'];
for (const path of KINDS) {
  const r = await raw('GET', path);
  const h = r.headers;
  const missing = [];
  if (!/script-src 'self'/.test(h['content-security-policy'] ?? '')) missing.push('CSP script-src');
  if (!/frame-ancestors 'none'/.test(h['content-security-policy'] ?? '') && h['x-frame-options'] !== 'DENY') missing.push('framing');
  if (h['x-content-type-options'] !== 'nosniff') missing.push('nosniff');
  if (!h['referrer-policy']) missing.push('referrer-policy');
  if (r.status < 300 && !/noindex/.test(h['x-robots-tag'] ?? '')) missing.push('noindex on stage');
  if (h['x-powered-by']) missing.push(`x-powered-by: ${h['x-powered-by']}`);
  check(missing.length === 0, `headers on ${path} (${r.status})`, missing.length ? `missing: ${missing.join(', ')}` : 'all there');
}
// Static files skip the middleware: what do they send?
const home = (await raw('GET', '/')).body;
const statics = [...new Set([...home.matchAll(/(?:src|href)="(\/(?:_astro|photos)\/[^"]+)"/g)].map((m) => m[1]))].slice(0, 4);
for (const path of [...statics, '/favicon.svg', '/sitemap.xml', '/robots.txt', '/llms.txt']) {
  const r = await raw('GET', path);
  check(r.status === 200, `static ${path} (info: headers)`, `${r.status} nosniff=${r.headers['x-content-type-options'] ?? 'none'} robots=${r.headers['x-robots-tag'] ?? 'none'} cache=${r.headers['cache-control'] ?? 'none'}`);
}

// ---- 12. HEAD works like GET ----
for (const path of ['/', '/contact', '/blog.html', '/nope']) {
  const [g, h] = [await raw('GET', path), await raw('HEAD', path)];
  check(g.status === h.status && h.body === '', `HEAD ${path}`, `${h.status} (GET ${g.status})`);
}

const failed = results.filter((r) => !r.ok);
console.log(`\n${results.length} checks, ${failed.length} failed.`);
process.exit(failed.length ? 1 : 0);
