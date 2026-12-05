// Checks the database setup on a throwaway folder in the system's temp area.
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { after, describe, test } from 'node:test';
import { DatabaseSync } from 'node:sqlite';
import { DATABASE_FILE, DatabaseError, SCHEMA_VERSION, checkDatabase, openDatabase, schemaVersion } from '../src/lib/db.ts';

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
