// npm run secrets: looks for passwords, keys and tokens before they can be
// committed. Prints WHERE and WHAT KIND, never the secret itself.
//
// It scans:
//  1. every file git would publish (committed files, plus new files that are
//     not git-ignored), skipping binary and very large files;
//  2. the .env files on this PC, which may only hold the six non-secret
//     settings (owner's rule, see CLAUDE.md).
// In both, it also looks for the exact values of any environment variable on
// this PC whose name looks secret (…KEY, …SECRET, …TOKEN, …PASSWORD).
import { execFileSync } from 'node:child_process';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import path from 'node:path';
import { type Finding, findDisallowedSettings, findKnownValues, findSecretShapes, looksLikeSecretName } from './secrets.ts';

const root = path.resolve(import.meta.dirname, '..');
const MAX_BYTES = 2 * 1024 * 1024;

const published = execFileSync('git', ['ls-files', '--cached', '--others', '--exclude-standard', '-z'], { cwd: root, encoding: 'utf8' })
  .split('\0')
  .filter(Boolean);
const envFiles = readdirSync(root).filter((name) => /^\.env(\..+)?$/.test(name) && name !== '.env.example');

const knownSecrets = new Map(
  Object.entries(process.env).filter(
    (entry): entry is [string, string] => looksLikeSecretName(entry[0]) && typeof entry[1] === 'string' && entry[1].length >= 12,
  ),
);

const report: string[] = [];
let scanned = 0;
let skipped = 0;

const readText = (file: string): string | undefined => {
  const full = path.join(root, file);
  let size: number;
  try {
    size = statSync(full).size;
  } catch {
    return undefined; // deleted since git listed it
  }
  if (size > MAX_BYTES) {
    skipped++;
    return undefined;
  }
  const bytes = readFileSync(full);
  if (bytes.includes(0)) {
    skipped++;
    return undefined; // binary (photos, videos)
  }
  scanned++;
  return bytes.toString('utf8');
};

const add = (file: string, findings: Finding[]) => {
  for (const f of findings) report.push(`  ${file}:${f.line}  ${f.kind}`);
};

for (const file of published) {
  const text = readText(file);
  if (text === undefined) continue;
  add(file, findSecretShapes(text));
  add(file, findKnownValues(text, knownSecrets));
}
for (const file of envFiles) {
  const text = readText(file);
  if (text === undefined) continue;
  add(file, findDisallowedSettings(text));
  add(file, findSecretShapes(text));
  add(file, findKnownValues(text, knownSecrets));
}

console.log(
  `Secret scan: ${scanned} files checked (${envFiles.length} settings files), ${skipped} binary or large files skipped, ` +
    `compared against ${knownSecrets.size} secret environment variable(s) on this PC.`,
);
if (report.length > 0) {
  console.error(`\nFOUND ${report.length} possible secret(s). Values are not shown:\n${report.join('\n')}`);
  console.error('\nMove keys and passwords into Windows environment variables and refer to them by name only.');
  process.exit(1);
}
console.log('No secrets found.');
