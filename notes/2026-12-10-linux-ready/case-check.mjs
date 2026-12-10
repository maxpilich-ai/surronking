// Linux file names are case-sensitive; Windows' are not. A path that differs from the
// real file only in upper/lower case works here and breaks on Linux. This checks every
// relative import in src/, tools/, scripts/, tests/ and every /photos/... path in src/
// against the real names on disk, letter for letter. Read-only.
// Run from the project folder: node notes/2026-12-10-linux-ready/case-check.mjs
import { readFileSync, readdirSync, statSync } from 'node:fs';
import path from 'node:path';

const root = process.cwd();
const exact = (full) => {
  // Walk from the project root, comparing each part with the real directory listing.
  const parts = path.relative(root, full).split(path.sep);
  let dir = root;
  for (const part of parts) {
    if (part === '..' || part === '.') { dir = path.join(dir, part); continue; }
    let names;
    try { names = readdirSync(dir); } catch { return false; }
    if (!names.includes(part)) return false;
    dir = path.join(dir, part);
  }
  return true;
};
const files = [];
const walk = (d) => {
  for (const e of readdirSync(d, { withFileTypes: true })) {
    const p = path.join(d, e.name);
    if (e.isDirectory()) walk(p);
    else if (/\.(ts|mjs|astro|css)$/.test(e.name)) files.push(p);
  }
};
for (const d of ['src', 'tools', 'scripts', 'tests']) walk(path.join(root, d));

let checked = 0;
const problems = [];
for (const file of files) {
  const text = readFileSync(file, 'utf8');
  for (const m of text.matchAll(/(?:from\s+|import\s*\(\s*|import\s+)['"](\.{1,2}\/[^'"]+)['"]/g)) {
    const target = path.resolve(path.dirname(file), m[1].split('?')[0]); // "?raw" is a build hint, not part of the name
    checked++;
    if (!exact(target)) problems.push(`${path.relative(root, file)}: import "${m[1]}" does not match a file name exactly`);
  }
  for (const m of text.matchAll(/['"`(]\/(photos\/[^'"`)\s$]+)/g)) {
    const target = path.join(root, 'public', m[1]);
    checked++;
    try { statSync(target); } catch { continue; } // built at runtime (a template), checked below
    if (!exact(target)) problems.push(`${path.relative(root, file)}: "/${m[1]}" does not match the file name exactly`);
  }
}
// Photo names built from products.ts at runtime.
const products = readFileSync(path.join(root, 'src/data/products.ts'), 'utf8');
const photoNames = new Set(readdirSync(path.join(root, 'public/photos')));
for (const m of products.matchAll(/['"]([\w.-]+\.(?:webp|png|jpg))['"]/g)) {
  if (m[1].startsWith('-')) continue; // "-800.webp": the ending added to build the phone-size name
  checked++;
  if (!photoNames.has(m[1])) problems.push(`src/data/products.ts: photo "${m[1]}" has no file with exactly that name in public/photos`);
}
console.log(`${checked} paths checked.`);
console.log(problems.length ? problems.join('\n') : 'All match the real file names letter for letter.');
process.exitCode = problems.length ? 1 : 0;
