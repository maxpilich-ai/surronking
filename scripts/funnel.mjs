// Prints the Funnel in the terminal (Module 11 step 3): the last N days next to
// the N days before, where visits came from, devices, pages, and failed or slow
// requests. Opens the copy's database READ-ONLY; changes nothing.
//
//   node scripts/funnel.mjs [live|stage|dev] [days]      (default: live 14)
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { dayOf, funnel, periods, totals } from '../src/lib/visits.ts';

const copy = process.argv[2] ?? 'live';
const days = Number(process.argv[3] ?? 14);
if (!['live', 'stage', 'dev'].includes(copy) || !Number.isInteger(days) || days < 1 || days > 366) {
  console.error('Usage: node scripts/funnel.mjs [live|stage|dev] [days]');
  process.exit(1);
}
process.loadEnvFile(`.env.${copy}`);
const file = path.join(process.env.DATA_DIR ?? '', 'surronking.db');
let db;
try {
  db = new DatabaseSync(file, { readOnly: true });
  db.prepare('SELECT 1 FROM daily_counts LIMIT 1').get();
} catch (error) {
  console.error(`Cannot read the visit counts in ${file}: ${error.message}\n(Is the ${copy} copy running a version with visit counting?)`);
  process.exit(1);
}
const p = periods(dayOf(new Date()), days);
const now = funnel(db, p.now.from, p.now.to);
const before = funnel(db, p.before.from, p.before.to);
const pad = (s, n) => String(s).padEnd(n);
const num = (v) => String(v).padStart(8);
const drop = (s) => (s.keptPct === undefined ? '' : s.keptPct >= 100 ? '  no drop' : `  -${100 - s.keptPct}%`);

console.log(`\n${copy.toUpperCase()} copy. Last ${days} days (${p.now.from} to ${p.now.to}) vs the ${days} before (${p.before.from} to ${p.before.to}).`);
console.log('Counts visits and actions, not people.\n');
console.log(`${pad('Step', 22)}${num('now')}${pad('', 10)}${num('before')}`);
now.steps.forEach((s, i) => {
  const b = before.steps[i];
  console.log(`${pad(s.label, 22)}${num(s.count)}${pad(drop(s), 10)}${num(b.count)}${drop(b)}`);
});
console.log(`${pad('All requests', 22)}${num(now.requests)}${pad('', 10)}${num(before.requests)}`);
for (const [title, kind] of [['Where visits came from', 'source'], ['Devices', 'device'], ['Pages viewed', 'view'], ['Failed requests', 'failed'], ['Slow answers', 'slow'], ['Pages with a script error', 'script-error']]) {
  const rows = [...totals(db, kind, p.now.from, p.now.to)];
  console.log(`\n${title}${rows.length ? '' : ': none'}`);
  for (const [k, v] of rows.slice(0, 10)) console.log(`  ${pad(k, 28)}${num(v)}`);
}
db.close();
