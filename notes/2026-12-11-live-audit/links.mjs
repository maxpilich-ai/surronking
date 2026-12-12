// Live audit, part 2 (read-only GETs): every link, image, script, style and form target on every
// public page of https://surronking.com, every in-page #anchor, every button, and the redirects
// (http to https, www to the main name).
//   node notes/2026-12-11-live-audit/links.mjs
const SITE = 'https://surronking.com';
const PAGES = ['/', '/bikes/hyper-bee-2026', '/bikes/light-bee-x-2026', '/bikes/light-bee-x2-2026', '/bikes/ultra-bee-x-hp-2026',
  '/compare', '/shipping', '/returns', '/help', '/about', '/contact', '/privacy', '/terms', '/no-such-page', '/checkout'];
const UA = { 'User-Agent': 'Mozilla/5.0 (surronking live audit)' };
const problems = [];
const targets = new Map(); // url -> pages that use it
const anchors = [];
const buttons = [];
const decode = (s) => s.replaceAll('&amp;', '&').replaceAll('&#39;', "'").replaceAll('&quot;', '"');
const htmlOf = new Map();
for (const p of PAGES) {
  const r = await fetch(SITE + p, { headers: UA, redirect: 'manual' });
  const html = await r.text();
  htmlOf.set(p, html);
  const ids = new Set([...html.matchAll(/\sid="([^"]+)"/g)].map((m) => m[1]));
  for (const m of html.matchAll(/\s(href|src|action|srcset|content)="([^"]+)"/g)) {
    const [, attr, raw] = m;
    if (attr === 'content' && !/^https?:\/\//.test(raw)) continue;
    const values = attr === 'srcset' ? raw.split(',').map((s) => s.trim().split(/\s+/)[0]) : [raw];
    for (const v0 of values) {
      const v = decode(v0);
      if (/^(mailto|tel|data|javascript):/.test(v)) continue;
      if (v.startsWith('#')) { anchors.push({ page: p, id: v.slice(1), ok: v === '#' || ids.has(v.slice(1)) }); continue; }
      const url = new URL(v, SITE + p);
      if (url.hash && url.origin === SITE) {
        anchors.push({ page: p, target: url.pathname, id: url.hash.slice(1) });
      }
      url.hash = '';
      const key = url.href;
      if (!targets.has(key)) targets.set(key, new Set());
      targets.get(key).add(p);
    }
  }
  for (const m of html.matchAll(/<button\b([^>]*)>([\s\S]*?)<\/button>/g)) {
    buttons.push({ page: p, attrs: m[1].replace(/\s+data-astro-cid-\w+/g, '').trim(), text: m[2].replace(/<[^>]+>/g, '').trim() });
  }
}
// Anchors on other pages.
for (const a of anchors.filter((a) => a.target)) {
  let html = htmlOf.get(a.target);
  if (html === undefined) html = await (await fetch(SITE + a.target, { headers: UA })).text();
  a.ok = new RegExp(`\\sid="${a.id}"`).test(html);
}
for (const a of anchors) if (!a.ok) problems.push(`missing anchor #${a.id} (${a.target ?? 'same page'}) linked from ${a.page}`);

// Check every target.
const results = [];
for (const [url, pages] of targets) {
  const internal = url.startsWith(SITE + '/') || url === SITE;
  let status = 0, location = '';
  try {
    let r = await fetch(url, { headers: UA, redirect: 'manual', method: internal ? 'GET' : 'HEAD', signal: AbortSignal.timeout(20_000) });
    if (!internal && (r.status === 405 || r.status === 403)) r = await fetch(url, { headers: UA, redirect: 'manual', signal: AbortSignal.timeout(20_000) });
    status = r.status; location = r.headers.get('location') ?? '';
  } catch (e) { status = `error ${e.message}`; }
  results.push({ url, status, location, pages: [...pages] });
  const fine = status === 200 || (status === 404 && url.endsWith('/no-such-page')) || (!internal && [301, 302, 303, 307, 308].includes(status));
  if (!fine) problems.push(`${status} ${url}${location ? ' -> ' + location : ''} (on ${[...pages].slice(0, 3).join(', ')})`);
}

// Redirects.
const redirects = [];
for (const [from, want] of [
  ['http://surronking.com/', 'https://surronking.com/'],
  ['http://surronking.com/bikes/hyper-bee-2026', 'https://surronking.com/bikes/hyper-bee-2026'],
  ['http://www.surronking.com/', 'https://surronking.com/'],
  ['https://www.surronking.com/', 'https://surronking.com/'],
  ['https://www.surronking.com/bikes/light-bee-x-2026?x=1', 'https://surronking.com/bikes/light-bee-x-2026?x=1'],
]) {
  const hops = [];
  let url = from;
  for (let i = 0; i < 5; i++) {
    const r = await fetch(url, { headers: UA, redirect: 'manual' });
    hops.push(`${r.status} ${url}`);
    const loc = r.headers.get('location');
    if (!loc || r.status < 300 || r.status > 399) break;
    url = new URL(loc, url).href;
  }
  const end = url;
  redirects.push({ from, hops, end, ok: end === want });
  if (end !== want) problems.push(`redirect: ${from} ends at ${end} (${hops.join(' -> ')}), expected ${want}`);
}

console.log(`Pages read: ${PAGES.length}. Distinct links, images, files and form targets: ${targets.size}. In-page anchors: ${anchors.length}. Buttons: ${buttons.length}.`);
console.log('\nExternal targets:');
for (const r of results.filter((r) => !r.url.startsWith(SITE))) console.log(`  ${r.status} ${r.url}${r.location ? ' -> ' + r.location.slice(0, 80) : ''}`);
console.log('\nButtons (distinct):');
for (const b of [...new Map(buttons.map((b) => [b.text + '|' + b.attrs, b])).values()]) console.log(`  "${b.text}" [${b.attrs}] on ${buttons.filter((x) => x.text === b.text).map((x) => x.page).slice(0, 3).join(', ')}`);
console.log('\nRedirects:');
for (const r of redirects) console.log(`  ${r.ok ? 'ok  ' : 'NOT '} ${r.hops.join(' -> ')}${r.ok ? '' : `  (ends at ${r.end})`}`);
console.log(problems.length ? `\nPROBLEMS (${problems.length}):\n- ${problems.join('\n- ')}` : '\nNo problems.');
