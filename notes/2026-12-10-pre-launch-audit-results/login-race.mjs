// Pre-launch audit, item 5: send 12 wrong passwords to the STAGE team login at the same
// moment and count how many are really checked (slow scrypt) before the lockout answers.
// Uses a temporary stage account, deleted at the end. Stage only.
import { randomBytes } from 'node:crypto';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { parseEnv } from 'node:util';
import { saveTeamAccount } from '../../src/lib/auth.ts';
import { openDatabase } from '../../src/lib/db.ts';
const root = path.resolve(import.meta.dirname, '../..');
const st = parseEnv(readFileSync(path.join(root, '.env.stage'), 'utf8'));
const db = openDatabase(st.DATA_DIR);
const email = `audit-race-${randomBytes(3).toString('hex')}@example.com`;
await saveTeamAccount(db, { email, name: 'Audit race', password: randomBytes(18).toString('base64url') });
try {
  const one = async () => {
    const t = Date.now();
    const r = await fetch('http://localhost:8081/team/login', { method: 'POST', redirect: 'manual', headers: { Origin: 'http://localhost:8081', 'Content-Type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams({ email, password: 'wrong-' + randomBytes(4).toString('hex') }) });
    const text = await r.text();
    return { ms: Date.now() - t, status: r.status, kind: /too many|wait|locked|minutes/i.test(text) ? 'paused' : /wrong|incorrect|not right|didn.t match/i.test(text) ? 'wrong' : text.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').slice(0, 80) };
  };
  const res = await Promise.all(Array.from({ length: 12 }, one));
  const kinds = {};
  for (const r of res) kinds[r.kind] = (kinds[r.kind] ?? 0) + 1;
  console.log('12 at once:', kinds, 'slowest', Math.max(...res.map((r) => r.ms)), 'ms');
  const after = await one();
  console.log('one more right after:', after.kind, after.ms, 'ms');
  const fails = db.prepare('SELECT count(*) n FROM login_failures').get();
  console.log('login_failures rows now:', fails.n);
} finally {
  db.prepare('DELETE FROM accounts WHERE email = ?').run(email);
  db.close();
}
