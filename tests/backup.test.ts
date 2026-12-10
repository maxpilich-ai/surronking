// Backups and restores (Module 12) on throwaway folders in the system's temp area.
import assert from 'node:assert/strict';
import { existsSync, mkdtempSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { after, describe, test } from 'node:test';
import { BackupError, checkName, listBackups, makeBackup, restoreBackup, stamp, verifyBackupFile } from '../src/lib/backup.ts';
import { DATABASE_FILE, openDatabase, rowCounts } from '../src/lib/db.ts';

const scratch = mkdtempSync(path.join(os.tmpdir(), 'surronking-backup-test-'));
after(() => rmSync(scratch, { recursive: true, force: true }));

/** A data folder with one message saved, its connection still open (as when the site runs). */
function dataFolder(name: string) {
  const dataDir = path.join(scratch, name, 'data');
  const db = openDatabase(dataDir);
  db.prepare("INSERT INTO messages (received_at, name, email, message) VALUES ('2026-12-09T10:00:00Z', 'Test', 'test@example.com', 'Hello there, a test.')").run();
  return { dataDir, backupDir: path.join(scratch, name, 'backups'), db };
}

describe('backup names and times', () => {
  test('accepts short lowercase names with dashes and refuses others', () => {
    assert.equal(checkName('buyer-tracking'), 'buyer-tracking');
    for (const bad of ['', 'Buyer', 'a b', '../x', '-x', 'x-', 'a'.repeat(41)]) assert.throws(() => checkName(bad), BackupError, bad);
  });

  test('folder times are in Chicago time', () => {
    assert.equal(stamp(new Date('2026-12-10T21:30:00Z')), '2026-12-10-1530');
  });
});

describe('makeBackup', () => {
  test('copies the database while it is open, including unsaved WAL pages, and checks the copy', async () => {
    const { dataDir, backupDir, db } = dataFolder('make');
    assert.ok(existsSync(path.join(dataDir, `${DATABASE_FILE}-wal`)), 'the site keeps a -wal file while it runs');
    const { folder, manifest } = await makeBackup({ copy: 'live', name: 'first', dataDir, backupDir, now: new Date('2026-12-10T21:30:00Z') });
    assert.equal(path.basename(folder), 'pre-deploy-2026-12-10-1530-first');
    assert.deepEqual(readdirSync(folder).sort(), ['backup.json', DATABASE_FILE]);
    assert.equal(manifest.counts.messages, 1);
    assert.deepEqual(manifest.counts, rowCounts(db));
    assert.ok(manifest.bytes > 0);
    assert.equal(verifyBackupFile(path.join(folder, DATABASE_FILE)).counts.messages, 1);
    db.close();
  });

  test('never overwrites an earlier backup made in the same minute', async () => {
    const { dataDir, backupDir, db } = dataFolder('twice');
    const now = new Date('2026-12-10T21:30:00Z');
    const one = await makeBackup({ copy: 'live', name: 'same', dataDir, backupDir, now });
    const two = await makeBackup({ copy: 'live', name: 'same', dataDir, backupDir, now });
    assert.notEqual(one.folder, two.folder);
    assert.ok(two.folder.endsWith('-same-2'));
    db.close();
  });

  test('lists one copy\'s backups, newest first, skipping unfinished folders', async () => {
    const { dataDir, backupDir, db } = dataFolder('list');
    await makeBackup({ copy: 'live', name: 'older', dataDir, backupDir, now: new Date('2026-12-01T12:00:00Z') });
    await makeBackup({ copy: 'live', name: 'newer', dataDir, backupDir, now: new Date('2026-12-05T12:00:00Z') });
    await makeBackup({ copy: 'stage', name: 'stage-one', dataDir, backupDir, now: new Date('2026-12-06T12:00:00Z') });
    writeFileSync(path.join(backupDir, 'pre-deploy-broken.txt'), 'not a folder');
    const live = listBackups(backupDir, 'live');
    assert.deepEqual(live.map((b) => b.manifest.name), ['newer', 'older']);
    assert.deepEqual(listBackups(backupDir, 'stage').map((b) => b.manifest.name), ['stage-one']);
    assert.deepEqual(listBackups(path.join(scratch, 'none'), 'live'), []);
    db.close();
  });

  test('refuses when there is no database to back up', async () => {
    await assert.rejects(makeBackup({ copy: 'live', name: 'x', dataDir: path.join(scratch, 'empty'), backupDir: path.join(scratch, 'empty-b') }), BackupError);
  });
});

describe('restoreBackup', () => {
  test('puts the backup back and moves the replaced files aside, deleting nothing', async () => {
    const { dataDir, backupDir, db } = dataFolder('restore');
    const { folder } = await makeBackup({ copy: 'stage', name: 'before', dataDir, backupDir });
    db.prepare("INSERT INTO messages (received_at, name, email, message) VALUES ('2026-12-09T11:00:00Z', 'Later', 'later@example.com', 'Saved after the backup.')").run();
    db.close();

    const { replacedFolder, counts } = restoreBackup({ backupFolder: folder, dataDir, backupDir, copy: 'stage' });
    assert.equal(counts.messages, 1);
    const reopened = openDatabase(dataDir);
    assert.equal(rowCounts(reopened).messages, 1, 'the later message is gone from the data folder');
    reopened.close();
    assert.ok(existsSync(path.join(replacedFolder, DATABASE_FILE)), 'the replaced database is kept');
    assert.equal(verifyBackupFile(path.join(replacedFolder, DATABASE_FILE)).counts.messages, 2, 'and still has the later message');
  });

  test('refuses a damaged backup before touching the data folder', () => {
    const { dataDir, backupDir, db } = dataFolder('damaged');
    db.close();
    const bad = path.join(scratch, 'damaged', 'bad-backup');
    assert.throws(() => restoreBackup({ backupFolder: bad, dataDir, backupDir, copy: 'stage' }), BackupError);
    assert.ok(existsSync(path.join(dataDir, DATABASE_FILE)), 'the data folder is untouched');
  });
});
