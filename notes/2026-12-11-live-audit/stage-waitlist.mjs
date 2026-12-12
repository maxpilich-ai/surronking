// Live audit, part 4: the "Get notified when ordering opens" form, on STAGE only (never live).
// Plain HTTP posts to http://localhost:8081, then the stage database is read to see what was saved.
// Uses addresses ending in @audit.example (stage test data; left in place).
//   node notes/2026-12-11-live-audit/stage-waitlist.mjs   (stage must be running and freshly started)
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { parseEnv } from 'node:util';
import { openDatabase } from '../../src/lib/db.ts';

const root = path.resolve(import.meta.dirname, '..', '..');
const settings = parseEnv(readFileSync(path.join(root, '.env.stage'), 'utf8'));
const STAGE = 'http://localhost:8081';
const run = Date.now().toString(36);
const results = [];
const check = (name, ok, detail = '') => { results.push({ name, ok, detail }); console.log(`${ok ? 'ok  ' : 'FAIL'}  ${name}${detail ? `  (${detail})` : ''}`); };

const rows = (pattern) => {
  const db = openDatabase(settings.DATA_DIR);
  try { return db.prepare('SELECT email, bike_slug FROM notify_requests WHERE email LIKE ?').all(pattern); } finally { db.close(); }
};
const post = (fields, { headers = {}, body } = {}) => fetch(`${STAGE}/api/notify`, {
  method: 'POST', redirect: 'manual',
  headers: { 'Content-Type': 'application/x-www-form-urlencoded', 'Sec-Fetch-Site': 'same-origin', ...headers },
  body: body ?? new URLSearchParams(fields).toString(),
});
const where = (r) => r.headers.get('location') ?? '';

// 1. A good sign-up.
const good = `good-${run}@audit.example`;
let r = await post({ bike: 'hyper-bee-2026', email: good });
check('good address: saved, back to the bike page with "saved"', r.status === 303 && where(r) === '/bikes/hyper-bee-2026?notify=saved#notify' && rows(good).length === 1, `${r.status} ${where(r)}`);
const page = await (await fetch(`${STAGE}${where(r).replace('#notify', '')}`)).text();
check('the bike page then thanks them and hides the field', page.replaceAll('&#39;', "'").includes("Thanks, you're on the list.") && !page.includes('id="notify-email"'));

// 2. Double sign-ups.
await post({ bike: 'hyper-bee-2026', email: good });
await post({ bike: 'hyper-bee-2026', email: good.toUpperCase() });
await post({ bike: 'hyper-bee-2026', email: `  ${good}  ` });
check('same address again (also in capitals, with spaces): still one row', rows(good).length === 1, `${rows(good).length} rows`);
await post({ bike: 'ultra-bee-x-hp-2026', email: good });
check('same address for another bike: a second row', rows(good).length === 2);

// 3. Bad addresses.
const bad = ['', 'abc', 'abc@', '@audit.example', 'a b@audit.example', 'a@b', `bad-${run}@audit.example, other@audit.example`,
  `bad-${run}@audit.example\r\nBcc: x@evil.example`, `"<script>alert(1)</script>"@audit.example`, `x${'y'.repeat(250)}@audit.example`, `bad-${run}..dots@audit.example`, `.bad-${run}@audit.example`];
for (const email of bad) {
  r = await post({ bike: 'hyper-bee-2026', email });
  const shown = JSON.stringify(email).slice(0, 40);
  check(`bad address ${shown}: refused`, r.status === 303 && where(r).includes('notify=invalid'), `${r.status} ${where(r)}`);
}
check('no bad address was saved', rows(`%bad-${run}%`).length === 0 && rows('%script%').length === 0);
const refusedPage = await (await fetch(`${STAGE}/bikes/hyper-bee-2026?notify=invalid`)).text();
check('the bike page explains the refusal and keeps the field', refusedPage.includes('Please enter one valid email address') && refusedPage.includes('id="notify-email"'));

// 4. Spam protection.
const trapped = `trap-${run}@audit.example`;
r = await post({ bike: 'hyper-bee-2026', email: trapped, website: 'http://spam.example' });
check('hidden trap field filled (a bot): told "saved", nothing saved', where(r).includes('notify=saved') && rows(trapped).length === 0, `${r.status} ${where(r)}`);
r = await post({ bike: 'no-such-bike', email: `nobike-${run}@audit.example` });
check('unknown bike: sent to the bikes list, nothing saved', r.status === 303 && where(r) === '/#bikes' && rows(`nobike-${run}%`).length === 0);
r = await post({}, { body: `bike=hyper-bee-2026&email=big-${run}@audit.example&x=${'z'.repeat(3000)}` });
check('a form over 2 KB: refused unread (400)', r.status === 400 && rows(`big-${run}%`).length === 0, `${r.status}`);
r = await fetch(`${STAGE}/api/notify`, { method: 'POST', headers: { 'Content-Type': 'application/json', 'Sec-Fetch-Site': 'same-origin' }, body: JSON.stringify({ bike: 'hyper-bee-2026', email: `json-${run}@audit.example` }), redirect: 'manual' });
check('JSON instead of a form: refused (400)', r.status === 400 && rows(`json-${run}%`).length === 0, `${r.status}`);
r = await post({ bike: 'hyper-bee-2026', email: `xsite-${run}@audit.example` }, { headers: { 'Sec-Fetch-Site': 'cross-site', Origin: 'https://evil.example' } });
check('posted from another website: refused (403)', r.status === 403 && rows(`xsite-${run}%`).length === 0, `${r.status}`);
r = await post({ bike: 'hyper-bee-2026', email: `xorigin-${run}@audit.example` }, { headers: { 'Sec-Fetch-Site': '', Origin: 'https://evil.example' } });
check('older browser, other site in Origin only: refused (403)', r.status === 403 && rows(`xorigin-${run}%`).length === 0, `${r.status}`);
r = await fetch(`${STAGE}/api/notify`, { redirect: 'manual' });
check('GET /api/notify: not a page (404)', r.status === 404, `${r.status}`);
const odd = await (await fetch(`${STAGE}/bikes/hyper-bee-2026?notify=%3Cscript%3Ealert(1)%3C/script%3E`)).text();
check('a made-up ?notify= value shows nothing', !odd.includes('<script>alert') && !odd.includes('notify-result'));

// 5. Flood: 10 sign-ups an hour from one visitor, then "limited". (Counts what this run already used.)
let limitedAt = 0;
for (let i = 0; i < 15; i++) {
  r = await post({ bike: 'light-bee-x-2026', email: `flood${i}-${run}@audit.example` });
  if (where(r).includes('notify=limited')) { limitedAt = i; break; }
}
const saved = rows(`flood%-${run}@audit.example`).length;
check('flood: refused with "limited" once 10 sign-ups an hour are used', limitedAt > 0, `limited after ${saved} more (this run had already used ${10 - saved})`);
const limitedPage = await (await fetch(`${STAGE}/bikes/light-bee-x-2026?notify=limited`)).text();
check('the bike page explains the limit', limitedPage.includes('Several sign-ups came from you in the last hour'));

const failed = results.filter((x) => !x.ok);
console.log(`\n${results.length - failed.length} of ${results.length} passed.`);
process.exit(failed.length ? 1 : 0);
