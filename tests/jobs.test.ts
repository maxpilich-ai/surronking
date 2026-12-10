// The live service's schedule (Module 13): nightly backup, off-PC copy, restore test.
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { after, describe, test } from 'node:test';
import { listBackups, makeBackup, pruneNightly, copyOffsite, readJobs, recordJob } from '../src/lib/backup.ts';
import { openDatabase } from '../src/lib/db.ts';
import { chicago, dueJobs } from '../tools/jobs.ts';

const scratch = mkdtempSync(path.join(os.tmpdir(), 'surronking-jobs-test-'));
after(() => rmSync(scratch, { recursive: true, force: true }));

// 2026-12-10 in Chicago (UTC-6): 08:00Z is 2 AM, 10:00Z is 4 AM.
const twoAm = new Date('2026-12-10T08:00:00Z');
const fourAm = new Date('2026-12-10T10:00:00Z');
const ok = (at: string) => ({ at, ok: true, note: 'ok' });
const bad = (at: string) => ({ at, ok: false, note: 'failed' });

describe('dueJobs', () => {
  test('nothing before 3 AM; the nightly backup from 3 AM, before anything else', () => {
    assert.equal(chicago(fourAm).hour, 4);
    assert.deepEqual(dueJobs({}, twoAm), []);
    assert.deepEqual(dueJobs({}, fourAm), ['nightly']);
  });

  test('after a good nightly backup today: the off-PC copy and restore test when due', () => {
    const jobs = { nightly: ok('2026-12-10T09:01:00Z') };
    assert.deepEqual(dueJobs(jobs, fourAm), ['offsite', 'restoreTest']);
    assert.deepEqual(dueJobs({ ...jobs, offsite: ok('2026-12-06T09:00:00Z'), restoreTest: ok('2026-11-20T09:00:00Z') }, fourAm), []);
    assert.deepEqual(dueJobs({ ...jobs, offsite: ok('2026-12-01T09:00:00Z'), restoreTest: ok('2026-11-01T09:00:00Z') }, fourAm), ['offsite', 'restoreTest']);
  });

  test('yesterday\'s backup does not count today; a failed one is retried after an hour', () => {
    assert.deepEqual(dueJobs({ nightly: ok('2026-12-09T09:00:00Z') }, fourAm), ['nightly']);
    assert.deepEqual(dueJobs({ nightly: bad('2026-12-10T09:30:00Z') }, fourAm), []);
    assert.deepEqual(dueJobs({ nightly: bad('2026-12-10T08:30:00Z') }, fourAm), ['nightly']);
  });

  test('a failing (or not set up) off-PC copy or restore test is tried once a day, not every minute', () => {
    const jobs = { nightly: ok('2026-12-10T09:01:00Z'), offsite: bad('2026-12-10T09:02:00Z'), restoreTest: bad('2026-12-10T09:03:00Z') };
    assert.deepEqual(dueJobs(jobs, fourAm), []);
    assert.deepEqual(dueJobs({ ...jobs, offsite: bad('2026-12-09T09:02:00Z') }, fourAm), ['offsite']);
  });
});

describe('nightly backups, retention and the off-PC copy', () => {
  const dataDir = path.join(scratch, 'data');
  const backupDir = path.join(scratch, 'backups');
  const db = openDatabase(dataDir);
  after(() => db.close());

  test('deletes nightly backups older than 14 days and never a pre-deploy backup', async () => {
    const day = (d: string) => new Date(`${d}T09:00:00Z`);
    await makeBackup({ copy: 'live', name: 'x', nightly: true, dataDir, backupDir, now: day('2026-11-01') });
    await makeBackup({ copy: 'live', name: 'x', nightly: true, dataDir, backupDir, now: day('2026-12-05') });
    await makeBackup({ copy: 'live', name: 'old-release', dataDir, backupDir, now: day('2026-10-01') });
    const removed = pruneNightly(backupDir, day('2026-12-10'));
    assert.deepEqual(removed.map((f) => path.basename(f)), ['nightly-2026-11-01-0300']);
    const left = listBackups(backupDir, 'live').map((b) => path.basename(b.folder)).sort();
    assert.deepEqual(left, ['nightly-2026-12-05-0300', 'pre-deploy-2026-10-01-0400-old-release']);
  });

  test('copies the newest backup off the PC once, checked, and refuses a missing folder', () => {
    const offsite = path.join(scratch, 'drive');
    assert.throws(() => copyOffsite(backupDir, offsite), /does not exist/);
    openDatabase(offsite).close(); // creates the folder (and a stray db file, which is fine here)
    const first = copyOffsite(backupDir, offsite);
    assert.equal(first.copied, true);
    assert.equal(path.basename(first.folder), 'nightly-2026-12-05-0300');
    assert.equal(copyOffsite(backupDir, offsite).copied, false, 'the same backup is not copied twice');
  });

  test('job results are kept in DATA_DIR/service/jobs.json', () => {
    assert.deepEqual(readJobs(dataDir), {});
    recordJob(dataDir, 'nightly', ok('2026-12-10T09:01:00Z'));
    recordJob(dataDir, 'offsite', bad('2026-12-10T09:02:00Z'));
    assert.equal(readJobs(dataDir).nightly?.ok, true);
    assert.equal(readJobs(dataDir).offsite?.ok, false);
  });
});
