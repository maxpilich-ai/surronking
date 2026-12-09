// Reads a copy of the site the way a simple AI assistant does: fetches every
// page in the sitemap plus /llms.txt as plain text, with no scripts run and no
// images (script and style blocks dropped, tags removed). Writes one text file.
// Usage: node notes/2026-12-09-ai-search/as-text.mjs <site-url> <out.txt>
import { writeFileSync } from 'node:fs';
const [base = 'http://localhost:8081', out] = process.argv.slice(2);
const xml = await (await fetch(`${base}/sitemap.xml`)).text();
const paths = [...xml.matchAll(/<loc>https?:\/\/[^/]+(\/[^<]*)<\/loc>/g)].map((m) => m[1]);
const decode = (s) => s.replace(/&amp;/g, '&').replace(/&#39;|&#x27;/g, "'").replace(/&quot;/g, '"').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&nbsp;/g, ' ');
const parts = [];
for (const path of paths) {
  const html = await (await fetch(base + path)).text();
  const text = decode(html
    .replace(/<(script|style|noscript|svg)\b[\s\S]*?<\/\1>/gi, '')
    .replace(/<(br|\/p|\/h[1-6]|\/li|\/dt|\/dd|\/tr|\/summary|\/div|\/section|\/header|\/footer)\b[^>]*>/gi, '\n')
    .replace(/<[^>]+>/g, ' '))
    .split('\n').map((l) => l.replace(/\s+/g, ' ').trim()).filter(Boolean).join('\n');
  parts.push(`===== ${path} =====\n${text}`);
}
parts.push(`===== /llms.txt =====\n${await (await fetch(`${base}/llms.txt`)).text()}`);
writeFileSync(out, parts.join('\n\n'));
console.log(`${paths.length} pages + llms.txt, ${parts.join('').length} characters -> ${out}`);
