// Every link found by sweep.mjs, checked once: pages on our site must answer
// 200 (anchors must exist, checked in sweep.mjs); mailto: addresses are listed;
// outside links are fetched with a HEAD request.
// Usage: node notes/2026-12-08-master-audit/links.mjs <sweep.json>
import { readFileSync } from 'node:fs';
const pages = JSON.parse(readFileSync(process.argv[2], 'utf8'));
const links = new Map();
for (const p of pages) for (const l of p.links) {
  const key = l.href.split('#')[0] || l.href;
  if (!links.has(key)) links.set(key, { texts: new Set(), on: new Set() });
  links.get(key).texts.add(l.text); links.get(key).on.add(p.url.replace(/^https?:\/\/[^/]+/, '') || '/');
}
let bad = 0;
for (const [href, info] of [...links].sort()) {
  let result;
  if (href.startsWith('mailto:')) result = 'mail';
  else if (href.includes('key=[hidden]')) result = 'order link (key hidden; checked by the sweep)';
  else {
    try {
      const r = await fetch(href, { method: href.includes('localhost') ? 'GET' : 'HEAD', redirect: 'manual' });
      result = r.status;
      if (r.status >= 300 && r.status < 400) result += ' -> ' + r.headers.get('location');
      if (r.status >= 400) bad++;
    } catch (e) { result = 'FAILED ' + e.message; bad++; }
  }
  console.log(`${String(result).padEnd(5)} ${href}  [${[...info.texts].join(' | ')}]  on ${info.on.size} page(s)`);
}
console.log(`${links.size} different links, ${bad} broken`);
