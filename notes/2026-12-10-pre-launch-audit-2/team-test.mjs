// Second pre-launch audit: team area tests on the STAGE copy only.
// Makes a throwaway team account with a random password (never printed), then checks:
// the session cookie's flags, that a logout really ends the session (the old cookie no
// longer works), and that two "save" clicks on the same order at the same moment move it
// only once and send only one email.
//
//   node notes/2026-12-10-pre-launch-audit-2/team-test.mjs
import { randomBytes } from 'node:crypto';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { parseEnv } from 'node:util';
import { saveTeamAccount } from '../../src/lib/auth.ts';
import { openDatabase } from '../../src/lib/db.ts';

const root = path.resolve(import.meta.dirname, '../..');
const stage = parseEnv(readFileSync(path.join(root, '.env.stage'), 'utf8'));
if (stage.SITE_COPY !== 'stage') throw new Error('not the stage settings');
const BASE = 'http://localhost:8081';
const HEAD = { Origin: BASE, 'Content-Type': 'application/x-www-form-urlencoded' };
let failed = 0;
const check = (ok, name, detail = '') => { if (!ok) failed++; console.log(`${ok ? 'ok  ' : 'FAIL'} ${name}${detail ? `: ${detail}` : ''}`); };

const email = `audit2-team-${randomBytes(3).toString('hex')}@example.com`;
const password = randomBytes(18).toString('base64url');
let db = openDatabase(stage.DATA_DIR);
await saveTeamAccount(db, { email, name: 'Audit 2 team test', password });
const order = db.prepare("SELECT id FROM orders WHERE status = 'paid' AND progress IS NULL AND outside_area = 0 ORDER BY rowid DESC LIMIT 1").get();
const mailBefore = db.prepare('SELECT count(*) n FROM mail_log').get().n;
db.close();

async function login() {
  const r = await fetch(`${BASE}/team/login`, { method: 'POST', redirect: 'manual', headers: HEAD, body: new URLSearchParams({ email, password }) });
  const cookie = r.headers.getSetCookie().find((c) => c.startsWith('__Host-team='));
  return { status: r.status, cookie, value: cookie?.split(';')[0] };
}

// 1. Cookie flags.
const first = await login();
check(first.status === 303 && !!first.cookie, 'login with the right password', String(first.status));
for (const flag of ['HttpOnly', 'Secure', 'SameSite=Strict', 'Path=/']) check(new RegExp(flag, 'i').test(first.cookie ?? ''), `session cookie has ${flag}`);
check(!/Domain=/i.test(first.cookie ?? ''), 'session cookie has no Domain (stays on this host)');
const team = await fetch(`${BASE}/team`, { redirect: 'manual', headers: { Cookie: first.value } });
check(team.status === 200, '/team opens with the cookie', String(team.status));
check(/no-store/.test(team.headers.get('cache-control') ?? ''), '/team is never cached', team.headers.get('cache-control') ?? 'none');

// 2. Two saves at the same moment.
if (order) {
  const save = () => fetch(`${BASE}/team/orders/${order.id}`, { method: 'POST', redirect: 'manual', headers: { ...HEAD, Cookie: first.value }, body: new URLSearchParams({ from: 'paid', to: 'sent_to_supplier', intent: 'save' }) });
  const results = await Promise.all([save(), save(), save()]);
  const codes = results.map((r) => r.status).sort();
  check(codes.filter((c) => c === 303).length === 1, 'three saves at once: exactly one goes through', codes.join(' '));
  db = openDatabase(stage.DATA_DIR);
  const after = db.prepare('SELECT progress FROM orders WHERE id = ?').get(order.id);
  const mailAfter = db.prepare('SELECT count(*) n FROM mail_log').get().n;
  const history = db.prepare("SELECT count(*) n FROM action_log WHERE detail LIKE ?").get(`${order.id}%`)?.n;
  db.close();
  check(after.progress === 'sent_to_supplier', 'the order moved one step', String(after.progress));
  check(mailAfter - mailBefore <= 1, 'at most one email sent', `${mailAfter - mailBefore}`);
  console.log(`info team log lines for the order: ${history}`);
} else {
  check(false, 'a paid order at its first step to test with');
}

// 3. Logout ends the session for good.
const out = await fetch(`${BASE}/team/logout`, { method: 'POST', redirect: 'manual', headers: { ...HEAD, Cookie: first.value } });
check([302, 303].includes(out.status), 'logout', String(out.status));
const reuse = await fetch(`${BASE}/team`, { redirect: 'manual', headers: { Cookie: first.value } });
check(reuse.status !== 200, 'the old cookie no longer opens /team after logout', `${reuse.status} ${reuse.headers.get('location') ?? ''}`);

// 4. A made-up cookie never works.
const fake = await fetch(`${BASE}/team`, { redirect: 'manual', headers: { Cookie: `__Host-team=${randomBytes(32).toString('base64url')}` } });
check(fake.status !== 200, 'a made-up session cookie is refused', String(fake.status));

// Clean up the throwaway account.
db = openDatabase(stage.DATA_DIR);
db.prepare('DELETE FROM accounts WHERE email = ?').run(email); // its sessions go with it (ON DELETE CASCADE)
db.close();
console.log(`\n${failed} failed.`);
process.exitCode = failed ? 1 : 0;
