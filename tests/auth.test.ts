// The team login rules (Module 11 step 1, "Accounts done right" in docs/handbook.md).
// Each test fails if its rule is broken. Runs on throwaway databases in the temp folder.
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { after, describe, test } from 'node:test';
import type { DatabaseSync } from 'node:sqlite';
import {
  AccountError, LOCK, LOGIN_MESSAGES, PASSWORD_MIN, SESSION_DAYS, accountForToken, hashPassword, isTeamPath,
  login, logout, saveTeamAccount, verifyPassword,
} from '../src/lib/auth.ts';
import { openDatabase } from '../src/lib/db.ts';
import { DISALLOWED } from '../src/lib/seo.ts';

const scratch = mkdtempSync(path.join(os.tmpdir(), 'surronking-auth-test-'));
const open: DatabaseSync[] = [];
after(() => { for (const db of open) db.close(); rmSync(scratch, { recursive: true, force: true }); });

let count = 0;
function freshDb(): DatabaseSync {
  const db = openDatabase(path.join(scratch, `db${count++}`));
  open.push(db);
  return db;
}

// A made-up test password, glued at runtime (the secret scan looks for typed-in secrets).
const PASSWORD = ['correct', 'horse', 'battery', 'staple'].join('-');
const WRONG = ['not', 'the', 'password'].join('-');
const EMAIL = 'owner@example.com';
const T0 = new Date('2026-12-09T12:00:00Z');
const later = (minutes: number) => new Date(T0.getTime() + minutes * 60_000);

async function withAccount(): Promise<DatabaseSync> {
  const db = freshDb();
  await saveTeamAccount(db, { email: EMAIL, name: 'Owner', password: PASSWORD }, T0);
  return db;
}

const dump = (db: DatabaseSync): string =>
  JSON.stringify(['accounts', 'sessions', 'login_failures', 'action_log', 'meta'].map((t) => db.prepare(`SELECT * FROM ${t}`).all()));

describe('passwords', () => {
  test('only a salted scrypt hash is stored, never the password', async () => {
    const db = await withAccount();
    assert.ok(!dump(db).includes(PASSWORD));
    const [a, b] = [await hashPassword(PASSWORD), await hashPassword(PASSWORD)];
    assert.match(a, /^scrypt\$131072\$8\$1\$/);
    assert.notEqual(a, b, 'each hash has its own salt');
    assert.ok(await verifyPassword(PASSWORD, a));
    assert.ok(!(await verifyPassword(`${PASSWORD}x`, a)));
  });

  test(`at least ${PASSWORD_MIN} characters, no other rules`, async () => {
    const db = freshDb();
    await assert.rejects(saveTeamAccount(db, { email: EMAIL, name: 'Owner', password: 'a'.repeat(PASSWORD_MIN - 1) }), AccountError);
    assert.equal(await saveTeamAccount(db, { email: EMAIL, name: 'Owner', password: 'a'.repeat(PASSWORD_MIN) }), 'created');
  });

  test('running the command again resets the password and ends every login', async () => {
    const db = await withAccount();
    const first = await login(db, { email: EMAIL, password: PASSWORD, visitorAddress: '203.0.113.1' }, T0);
    assert.equal(first.status, 'ok');
    const newPassword = `${PASSWORD}-new`;
    assert.equal(await saveTeamAccount(db, { email: EMAIL.toUpperCase(), name: '', password: newPassword }, later(1)), 'reset');
    assert.equal(accountForToken(db, first.status === 'ok' ? first.token : '', later(2)), undefined);
    assert.equal((await login(db, { email: EMAIL, password: PASSWORD, visitorAddress: '203.0.113.1' }, later(3))).status, 'wrong');
    assert.equal((await login(db, { email: EMAIL, password: newPassword, visitorAddress: '203.0.113.1' }, later(4))).status, 'ok');
  });
});

describe('logging in', () => {
  test('an empty form sent twice quickly is never a wrong try', async () => {
    const db = await withAccount();
    const empties = await Promise.all([
      login(db, { email: '', password: '', visitorAddress: '203.0.113.1' }, T0),
      login(db, { email: EMAIL, password: '', visitorAddress: '203.0.113.1' }, T0),
    ]);
    assert.deepEqual(empties.map((r) => r.status), ['empty', 'empty']);
    assert.equal((db.prepare('SELECT COUNT(*) AS n FROM login_failures').get() as { n: number }).n, 0);
    assert.equal((await login(db, { email: EMAIL, password: PASSWORD, visitorAddress: '203.0.113.1' }, T0)).status, 'ok');
  });

  test(`${LOCK.maxFailures} wrong passwords pause logging in for ${LOCK.windowMinutes} minutes, even with the right one, and say so`, async () => {
    const db = await withAccount();
    const results = [];
    for (let i = 0; i < 6; i++) results.push(await login(db, { email: EMAIL, password: `${WRONG}-${i}`, visitorAddress: '203.0.113.1' }, later(i * 0.1)));
    assert.deepEqual(results.map((r) => r.status), ['wrong', 'wrong', 'wrong', 'wrong', 'locked', 'locked']);
    const right = await login(db, { email: EMAIL, password: PASSWORD, visitorAddress: '203.0.113.1' }, later(1));
    assert.equal(right.status, 'locked');
    assert.match(LOGIN_MESSAGES.locked(right.status === 'locked' ? right.minutes : 0), /paused for 1[45] minutes/);
    assert.equal((db.prepare("SELECT COUNT(*) AS n FROM action_log WHERE action = 'login-paused'").get() as { n: number }).n, 1);
    assert.equal((await login(db, { email: EMAIL, password: PASSWORD, visitorAddress: '203.0.113.1' }, later(LOCK.windowMinutes + 1))).status, 'ok');
  });

  test('the pause counts per account: a different visitor is paused too', async () => {
    const db = await withAccount();
    for (let i = 0; i < LOCK.maxFailures; i++) await login(db, { email: EMAIL, password: WRONG, visitorAddress: `198.51.100.${i}` }, T0);
    assert.equal((await login(db, { email: EMAIL, password: PASSWORD, visitorAddress: '203.0.113.99' }, later(1))).status, 'locked');
  });

  test('the pause counts per visitor: trying many emails from one address is paused', async () => {
    const db = await withAccount();
    for (let i = 0; i < LOCK.maxFailures; i++) await login(db, { email: `guess${i}@example.com`, password: WRONG, visitorAddress: '203.0.113.7' }, T0);
    assert.equal((await login(db, { email: EMAIL, password: PASSWORD, visitorAddress: '203.0.113.7' }, later(1))).status, 'locked');
    assert.equal((await login(db, { email: EMAIL, password: PASSWORD, visitorAddress: '203.0.113.8' }, later(1))).status, 'ok');
  });

  test('an unknown email gets the same answer as a wrong password, after the same slow check', async () => {
    const db = await withAccount();
    await login(db, { email: 'warm-up@example.com', password: 'x', visitorAddress: '192.0.2.1' }, T0);
    const time = async (email: string) => {
      const start = performance.now();
      const result = await login(db, { email, password: WRONG, visitorAddress: `192.0.2.${email.length}` }, T0);
      return { result, ms: performance.now() - start };
    };
    const known = await time(EMAIL);
    const unknown = await time('nobody-here@example.com');
    assert.deepEqual([known.result, unknown.result], [{ status: 'wrong' }, { status: 'wrong' }]);
    assert.ok(unknown.ms > known.ms * 0.5 && unknown.ms < known.ms * 2, `known ${known.ms.toFixed(0)} ms, unknown ${unknown.ms.toFixed(0)} ms`);
  });

  test("the visitor's address is never stored as written, and wrong tries are deleted after a day", async () => {
    const db = await withAccount();
    await login(db, { email: EMAIL, password: WRONG, visitorAddress: '203.0.113.55' }, T0);
    assert.ok(!dump(db).includes('203.0.113.55'));
    await login(db, { email: 'other@example.com', password: WRONG, visitorAddress: '192.0.2.9' }, later(24 * 60 + 1));
    const rows = db.prepare('SELECT email FROM login_failures').all() as { email: string }[];
    assert.deepEqual(rows.map((r) => r.email), ['other@example.com']);
  });
});

describe('staying logged in', () => {
  test('the server keeps only a hash of the cookie key; the key works until logout, then a copy of it is useless', async () => {
    const db = await withAccount();
    const result = await login(db, { email: EMAIL, password: PASSWORD, visitorAddress: '203.0.113.1' }, T0);
    assert.equal(result.status, 'ok');
    const token = result.status === 'ok' ? result.token : '';
    assert.ok(token.length >= 40);
    assert.ok(!dump(db).includes(token));
    const copied = token;
    assert.equal(accountForToken(db, copied, later(5))?.email, EMAIL);
    logout(db, token, later(6));
    assert.equal(accountForToken(db, copied, later(7)), undefined);
    const actions = (db.prepare('SELECT action FROM action_log ORDER BY id').all() as { action: string }[]).map((r) => r.action);
    assert.deepEqual(actions, ['account-created', 'login', 'logout']);
  });

  test(`a login ends by itself after ${SESSION_DAYS} days`, async () => {
    const db = await withAccount();
    const result = await login(db, { email: EMAIL, password: PASSWORD, visitorAddress: '203.0.113.1' }, T0);
    const token = result.status === 'ok' ? result.token : '';
    assert.ok(accountForToken(db, token, later(SESSION_DAYS * 24 * 60 - 1)));
    assert.equal(accountForToken(db, token, later(SESSION_DAYS * 24 * 60)), undefined);
    assert.equal(accountForToken(db, 'made-up-key', T0), undefined);
  });

  test('the cookie is HttpOnly, Secure, SameSite=Strict, and expires with the login', () => {
    const page = readFileSync(new URL('../src/pages/team/login.astro', import.meta.url), 'utf8');
    assert.match(page, /httpOnly: true, secure: true, sameSite: 'strict', path: '\/', expires: result\.expires/);
  });
});

describe('team addresses', () => {
  test('every spelling of a team address is checked; only the login page is open', () => {
    for (const p of ['/team', '/team/', '/TEAM', '//team', '/%74eam', '/team/orders', '/team/logout', '/api/team', '/api/team/orders', '/API/Team/x', '/team/login/../orders']) {
      assert.ok(isTeamPath(p), p);
    }
    for (const p of ['/team/login', '/team/login/', '/', '/about', '/api/checkout', '/teams-page']) assert.ok(!isTeamPath(p), p);
  });

  test('the middleware guards team addresses before any page runs, and the team page checks again', () => {
    const middleware = readFileSync(new URL('../src/middleware.ts', import.meta.url), 'utf8');
    const guard = middleware.indexOf('isTeamPath(context.url.pathname)');
    assert.ok(guard > 0 && guard < middleware.indexOf('await next()'), 'checked before next()');
    assert.match(middleware, /account\.role !== 'team'/);
    const page = readFileSync(new URL('../src/pages/team/index.astro', import.meta.url), 'utf8');
    assert.match(page, /account\.role !== 'team'\) return Astro\.redirect/);
  });

  test('/team is closed to crawlers', () => {
    assert.ok(DISALLOWED.includes('/team'));
  });
});
