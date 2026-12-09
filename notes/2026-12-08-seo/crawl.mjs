// Crawls a copy of the site from its home page, like a search engine would,
// and reports per page what Google reads: status, title, description, h1,
// canonical, robots, share tags, structured data, images without alt.
// Also fetches /robots.txt and /sitemap.xml. Read-only.
// Usage: node notes/2026-12-08-seo/crawl.mjs <site-url> [out.json]
import { writeFileSync } from 'node:fs';
const base = (process.argv[2] ?? 'http://localhost:8081').replace(/\/$/, '');
const out = process.argv[3];
const attr = (tag, name) => tag.match(new RegExp(String.raw`\s${name}\s*=\s*"([^"]*)"`, 'i'))?.[1];
const tags = (html, re) => [...html.matchAll(re)].map((m) => m[0]);
const meta = (html, key, val) => tags(html, /<meta\b[^>]*>/gi).filter((t) => attr(t, key)?.toLowerCase() === val).map((t) => attr(t, 'content'));
const decode = (s) => s?.replace(/&amp;/g, '&').replace(/&#39;|&#x27;/g, "'").replace(/&quot;/g, '"').replace(/&lt;/g, '<').replace(/&gt;/g, '>');
const seen = new Set(), queue = ['/'], pages = [];
while (queue.length) {
  const path = queue.shift(); if (seen.has(path)) continue; seen.add(path);
  const res = await fetch(base + path, { redirect: 'manual' });
  const html = res.headers.get('content-type')?.includes('text/html') ? await res.text() : '';
  const title = decode(html.match(/<title>([^<]*)<\/title>/i)?.[1]);
  const h1s = [...html.matchAll(/<h1\b[^>]*>([\s\S]*?)<\/h1>/gi)].map((m) => decode(m[1].replace(/<[^>]+>/g, '').replace(/\s+/g, ' ').trim()));
  const ld = [...html.matchAll(/<script[^>]*application\/ld\+json[^>]*>([\s\S]*?)<\/script>/gi)].map((m) => { try { const j = JSON.parse(m[1]); return [j].flat().map((x) => x['@type']).join('+'); } catch { return 'INVALID JSON'; } });
  const imgs = tags(html, /<img\b[^>]*>/gi);
  const page = {
    path, status: res.status, location: res.headers.get('location') ?? undefined,
    xRobots: res.headers.get('x-robots-tag') ?? undefined,
    title, titleLength: title?.length,
    description: decode(meta(html, 'name', 'description')[0]), descriptionLength: decode(meta(html, 'name', 'description')[0])?.length,
    h1: h1s, robotsMeta: meta(html, 'name', 'robots')[0],
    canonical: attr(tags(html, /<link\b[^>]*rel="canonical"[^>]*>/gi)[0] ?? '', 'href'),
    ogTitle: !!meta(html, 'property', 'og:title')[0], ogImage: meta(html, 'property', 'og:image')[0],
    structuredData: ld, imagesWithoutAlt: imgs.filter((t) => attr(t, 'alt') === undefined).length,
    lang: html.match(/<html\b[^>]*lang="([^"]*)"/i)?.[1],
  };
  pages.push(page);
  for (const m of html.matchAll(/<a\b[^>]*href="([^"#?]*)[^"]*"/gi)) {
    const href = m[1]; if (href.startsWith('/') && !href.startsWith('//') && !seen.has(href)) queue.push(href);
  }
}
const extra = {};
for (const f of ['/robots.txt', '/sitemap.xml', '/nothing-here']) { const r = await fetch(base + f); extra[f] = { status: r.status, type: r.headers.get('content-type'), start: (await r.text()).slice(0, 200) }; }
const dupTitles = pages.filter((p, i) => p.title && pages.findIndex((q) => q.title === p.title) !== i).map((p) => p.path);
const dupDesc = pages.filter((p, i) => p.description && pages.findIndex((q) => q.description === p.description) !== i).map((p) => p.path);
console.log('path | status | title (length) | description length | h1 | canonical | robots meta | share | structured data');
for (const p of pages) console.log([p.path, p.status, `${p.title} (${p.titleLength})`, p.descriptionLength ?? 'NONE', p.h1.length === 1 ? 'ok' : `${p.h1.length} h1`, p.canonical ?? 'NONE', p.robotsMeta ?? '-', p.ogTitle ? (p.ogImage ? 'og+image' : 'og, no image') : 'none', p.structuredData.join(',') || 'none'].join(' | '));
console.log('duplicate titles:', dupTitles.join(' ') || 'none', '| duplicate descriptions:', dupDesc.join(' ') || 'none');
for (const [f, x] of Object.entries(extra)) console.log(`${f}: ${x.status} ${x.type ?? ''} ${x.status === 200 ? JSON.stringify(x.start.slice(0, 80)) : ''}`);
if (out) writeFileSync(out, JSON.stringify({ base, pages, extra }, null, 2));
