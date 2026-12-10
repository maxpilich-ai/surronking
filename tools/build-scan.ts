// Part of `npm run check` (Module 12). Before the browser walk:
//  1. the stage build (dist-stage/) must be newer than every source file, so the
//     checks test the code as it is now, not an older build;
//  2. every text file that goes to browsers (dist-stage/client) is scanned for
//     key shapes, the values of key variables on this PC, and server-only code.
// Pages rendered by the server are scanned during the browser walk
// (scripts/browser-check.mjs). Prints place and kind, never a value.
import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs';
import path from 'node:path';
import { findInBrowserText, knownSecretValues } from './secrets.ts';
import { root } from './copies.ts';

const BUILD = path.join(root, 'dist-stage');
const SOURCES = ['src', 'public', 'astro.config.mjs', 'package.json', 'package-lock.json', 'tsconfig.json'];

function fail(message: string): never {
  console.error(`\nFAILED: ${message}`);
  process.exit(1);
}

function* files(dir: string): Generator<string> {
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) yield* files(full);
    else yield full;
  }
}

const entry = path.join(BUILD, 'server', 'entry.mjs');
if (!existsSync(entry)) fail('there is no stage build yet. Run "npm run stage" first.');
const built = statSync(entry).mtimeMs;

let newest = { file: '', time: 0 };
for (const source of SOURCES) {
  const full = path.join(root, source);
  if (!existsSync(full)) continue;
  for (const file of statSync(full).isDirectory() ? files(full) : [full]) {
    const time = statSync(file).mtimeMs;
    if (time > newest.time) newest = { file, time };
  }
}
if (newest.time > built) {
  fail(`the stage copy was built before your latest change (${path.relative(root, newest.file)}). Stop stage and run "npm run stage" again.`);
}
console.log('build-scan: the stage build is newer than every source file.');

const secrets = knownSecretValues();
const report: string[] = [];
let scanned = 0;
for (const file of files(path.join(BUILD, 'client'))) {
  const bytes = readFileSync(file);
  if (bytes.includes(0)) continue; // photos and fonts
  scanned++;
  for (const f of findInBrowserText(bytes.toString('utf8'), secrets)) report.push(`  ${path.relative(root, file)}:${f.line}  ${f.kind}`);
}
if (report.length) fail(`found in files that go to browsers:\n${report.join('\n')}`);
console.log(`build-scan: ${scanned} text files that go to browsers: no keys, no key values, no server-only code.`);
