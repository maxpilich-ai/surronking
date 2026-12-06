// Scans EVERY version of every file in Git history (all branches, including
// GitHub's copies) for anything shaped like a key or password, using the same
// rules as npm run secrets. Also lists email addresses and phone numbers.
// Prints place and kind only, never a secret's value.
//
// Run from the project folder:  node notes/2026-12-05-full-audit/history-scan.ts
import { execFileSync } from 'node:child_process';
import { findSecretShapes } from '../../tools/secrets.ts';

const git = (...args: string[]) => execFileSync('git', args, { encoding: 'utf8', maxBuffer: 1024 * 1024 * 512 });

// Every distinct file version (blob) reachable from any branch.
const blobs = new Map<string, string>(); // blob id -> first path seen
for (const line of git('rev-list', '--all', '--objects').split('\n')) {
  const [id, ...rest] = line.split(' ');
  if (id && rest.length) blobs.set(id, rest.join(' '));
}
const binary = /\.(png|jpe?g|webp|gif|mp4|mp3|pdf|ico|woff2?)$/i;
let checked = 0;
const secretFindings: string[] = [];
const emails = new Map<string, Set<string>>();
const phones = new Map<string, Set<string>>();
for (const [id, file] of blobs) {
  if (binary.test(file)) continue;
  let text: string;
  try { text = git('cat-file', '-p', id); } catch { continue; }
  if (text.includes('\u0000')) continue;
  checked++;
  for (const f of findSecretShapes(text)) secretFindings.push(`${file} (version ${id.slice(0, 7)}) line ${f.line}: ${f.kind}`);
  for (const m of text.matchAll(/[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/g)) {
    if (!emails.has(m[0])) emails.set(m[0], new Set());
    emails.get(m[0])?.add(file);
  }
  for (const m of text.matchAll(/(?<![\w.])(\+?1[ .-]?)?\(?\d{3}\)?[ .-]\d{3}[ .-]\d{4}(?![\w])/g)) {
    if (!phones.has(m[0])) phones.set(m[0], new Set());
    phones.get(m[0])?.add(file);
  }
  // base64-hidden email addresses (the old site hides its form address this way)
  for (const m of text.matchAll(/atob\(['"]([A-Za-z0-9+/=]+)['"]\)/g)) {
    const decoded = Buffer.from(m[1] ?? '', 'base64').toString('utf8');
    if (decoded.includes('@')) {
      const key = `${decoded} (hidden with base64)`;
      if (!emails.has(key)) emails.set(key, new Set());
      emails.get(key)?.add(file);
    }
  }
}
console.log(`Checked ${checked} text file versions across all branches.`);
console.log(secretFindings.length ? `\nKey/password shapes found:\n  ${secretFindings.join('\n  ')}` : '\nNo key or password shapes in any version.');
console.log('\nEmail addresses (address: files):');
for (const [e, files] of emails) console.log(`  ${e}: ${[...files].slice(0, 4).join(', ')}${files.size > 4 ? ` +${files.size - 4} more` : ''}`);
console.log('\nPhone-number shapes:');
if (phones.size === 0) console.log('  none');
for (const [p, files] of phones) console.log(`  ${p}: ${[...files].slice(0, 4).join(', ')}`);
