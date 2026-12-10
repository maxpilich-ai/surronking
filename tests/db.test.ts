// Checks the database setup on a throwaway folder in the system's temp area.
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { after, describe, test } from 'node:test';
import { DatabaseSync } from 'node:sqlite';
import { CREATE_DATABASE_FLAG, DATABASE_FILE, DatabaseError, SCHEMA_VERSION, assertLiveDatabase, checkDatabase, openDatabase, pruneMailLog, schemaVersion } from '../src/lib/db.ts';

const scratch = mkdtempSync(path.join(os.tmpdir(), 'surronking-db-test-'));
after(() => rmSync(scratch, { recursive: true, force: true }));

describe('openDatabase', () => {
  test('creates the database at the current version and it passes the health check', () => {
    const dir = path.join(scratch, 'new');
    const db = openDatabase(dir);
    assert.equal(schemaVersion(db), SCHEMA_VERSION);
    assert.equal((db.prepare('PRAGMA journal_mode').get() as { journal_mode: string }).journal_mode, 'wal');
    checkDatabase(db);
    db.close();
  });

  test('opening again keeps the same data (no rebuild)', () => {
    const dir = path.join(scratch, 'reopen');
    const first = openDatabase(dir);
    const created = first.prepare("SELECT value FROM meta WHERE key = 'created_at'").get();
    first.close();
    const second = openDatabase(dir);
    assert.deepEqual(second.prepare("SELECT value FROM meta WHERE key = 'created_at'").get(), created);
    second.close();
  });

  test('refuses, and leaves alone, a database from a newer version of the site', () => {
    const dir = path.join(scratch, 'newer');
    openDatabase(dir).close();
    const raw = new DatabaseSync(path.join(dir, DATABASE_FILE));
    raw.exec(`PRAGMA user_version = ${SCHEMA_VERSION + 5}`);
    raw.close();
    assert.throws(() => openDatabase(dir), DatabaseError);
    const check = new DatabaseSync(path.join(dir, DATABASE_FILE));
    assert.equal(schemaVersion(check), SCHEMA_VERSION + 5);
    check.close();
  });

  test('the health check fails on a damaged database', () => {
    const dir = path.join(scratch, 'damaged');
    const db = openDatabase(dir);
    db.exec('DROP TABLE meta');
    assert.throws(() => checkDatabase(db));
    db.close();
  });
});

describe('pruneMailLog', () => {
  const add = (db: DatabaseSync, sentAt: string, subject: string) =>
    db.prepare("INSERT INTO mail_log (sent_at, to_address, subject, mode, ok, attempts, ms) VALUES (?, 'x', ?, 'log', 1, 1, 0)").run(sentAt, subject);

  test('removes entries older than 2 years and keeps the rest', () => {
    const db = openDatabase(path.join(scratch, 'prune'));
    add(db, '2024-12-07T23:59:59Z', 'older than 2 years');
    add(db, '2024-12-08T12:00:00Z', 'exactly 2 years');
    add(db, '2026-12-01T09:00:00Z', 'recent');
    const removed = pruneMailLog(db, 2, new Date('2026-12-08T12:00:00Z'));
    assert.equal(removed, 1);
    const left = db.prepare('SELECT subject FROM mail_log ORDER BY sent_at').all().map((r) => (r as { subject: string }).subject);
    assert.deepEqual(left, ['exactly 2 years', 'recent']);
    assert.equal(pruneMailLog(db, 2, new Date('2026-12-08T12:00:00Z')), 0);
    db.close();
  });

  test('refuses a missing or zero number of years, rather than emptying the log', () => {
    const db = openDatabase(path.join(scratch, 'prune-bad'));
    add(db, '2026-12-01T09:00:00Z', 'keep me');
    for (const years of [0, -1, 1.5, Number.NaN]) assert.throws(() => pruneMailLog(db, years), DatabaseError);
    assert.equal((db.prepare('SELECT COUNT(*) AS n FROM mail_log').get() as { n: number }).n, 1);
    db.close();
  });
});

describe('a missing live database (pre-launch audit, 2026-12-10)', () => {
  test('live refuses to start without its database, unless told to create one; stage and dev may create theirs', () => {
    const empty = mkdtempSync(path.join(os.tmpdir(), 'surronking-missing-'));
    try {
      assert.throws(() => assertLiveDatabase('live', empty, []), (e: Error) => e instanceof DatabaseError && /live database is missing/.test(e.message) && /npm run restore/.test(e.message));
      assert.throws(() => assertLiveDatabase('live', path.join(empty, 'not-there'), []), DatabaseError);
      assert.doesNotThrow(() => assertLiveDatabase('live', empty, [CREATE_DATABASE_FLAG]));
      assert.doesNotThrow(() => assertLiveDatabase('stage', empty, []));
      assert.doesNotThrow(() => assertLiveDatabase('dev', empty, []));
      // An empty 0-byte file is not a database (second pre-launch audit, 2026-12-10).
      writeFileSync(path.join(empty, DATABASE_FILE), '');
      assert.throws(() => assertLiveDatabase('live', empty, []), DatabaseError, 'an empty file counts as missing');
      rmSync(path.join(empty, DATABASE_FILE));
      openDatabase(empty).close();
      assert.doesNotThrow(() => assertLiveDatabase('live', empty, []), 'an existing database starts as before');
    } finally {
      rmSync(empty, { recursive: true, force: true });
    }
  });
});
