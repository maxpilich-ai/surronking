// Lists every number in the blog articles that is not in products.ts or
// policies.ts (owner rule 7). Usage: node blog-numbers.ts <path to blog.html>
import { readFileSync } from 'node:fs';
import { products } from '../../src/data/products.ts';
import * as policies from '../../src/data/policies.ts';
const known = new Set<number>();
const walk = (v: unknown) => { if (typeof v === 'number') known.add(v); else if (v && typeof v === 'object') Object.values(v).forEach(walk); else if (typeof v === 'string') for (const m of v.matchAll(/\d+(?:\.\d+)?/g)) known.add(Number(m[0])); };
walk(products); walk(policies);
const html = readFileSync(process.argv[2]!, 'utf8');
const body = html.slice(html.indexOf('<!-- Main Content -->'), html.indexOf('<!-- Footer -->')).replace(/<[^>]+>/g, ' ');
const unknown = new Map<string, string>();
for (const m of body.matchAll(/\$?\d[\d,]*(?:\.\d+)?/g)) {
  const n = Number(m[0].replace(/[$,]/g, ''));
  if (!known.has(n)) unknown.set(m[0], body.slice(Math.max(0, m.index! - 30), m.index! + 30).replace(/\s+/g, ' '));
}
console.log(unknown.size ? 'Numbers not in products.ts/policies.ts:\n' + [...unknown].map(([k, v]) => `  ${k}: ...${v}...`).join('\n') : 'every number is in products.ts or policies.ts');
