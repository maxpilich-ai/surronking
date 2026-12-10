// The live service's schedule (Module 13): nightly backup, off-PC copy, restore test.
import assert from 'node:assert/strict';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, utimesSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { after, describe, test } from 'node:test';
import { NIGHTLY_KEEP_DAYS, listBackups, makeBackup, pruneNightly, copyOffsite, readJobs, readProtection, recordJob } from '../src/lib/backup.ts';
import { openDatabase } from '../src/lib/db.ts';
import { RESTORE_TEST_PREFIX, chicago, dueJobs, removeLeftoverRestoreTests, runJob, timedOutNote } from '../tools/jobs.ts';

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

  test('a nightly backup it may not delete (protected) is skipped, and the job still succeeds', async () => {
    const day = (d: string) => new Date(`${d}T09:00:00Z`);
    const dir = path.join(scratch, 'protected-backups');
    await makeBackup({ copy: 'live', name: 'x', nightly: true, dataDir, backupDir: dir, now: day('2026-11-02') });
    const denied = () => { throw Object.assign(new Error('EPERM: operation not permitted'), { code: 'EPERM' }); };
    assert.deepEqual(pruneNightly(dir, day('2026-12-10'), denied), []);
    assert.equal(listBackups(dir, 'live').length, 1, 'still there, nothing thrown');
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

describe('a stuck job is ended (pre-launch audit, 2026-12-10)', () => {
  const cwd = os.tmpdir();
  test('a job that never finishes is stopped after the time limit and counts as failed', async () => {
    const started = Date.now();
    const run = await runJob(['-e', "console.log('working'); setInterval(() => {}, 1000)"], { cwd, env: process.env, timeLimitMs: 1500 });
    assert.equal(run.timedOut, true);
    assert.notEqual(run.code, 0);
    assert.match(run.output, /working/);
    assert.ok(Date.now() - started < 10_000, 'ended soon after the limit');
    assert.match(timedOutNote(30 * 60_000), /^FAILED: took longer than 30 minutes and was stopped/);
  });

  test('a normal job keeps its own exit code and output', async () => {
    const seen: string[] = [];
    const ok = await runJob(['-e', "console.log('OK: done')"], { cwd, env: process.env, onOutput: (c) => seen.push(c) });
    assert.deepEqual([ok.code, ok.timedOut], [0, false]);
    assert.match(ok.output, /OK: done/);
    assert.match(seen.join(''), /OK: done/);
    const failed = await runJob(['-e', "console.log('FAILED: no'); process.exit(3)"], { cwd, env: process.env });
    assert.deepEqual([failed.code, failed.timedOut], [3, false]);
  });
});

describe('restore-test leftovers', () => {
  test('a temporary copy left by an interrupted restore test is deleted later; a running one and other folders are not', () => {
    const temp = mkdtempSync(path.join(os.tmpdir(), 'surronking-leftover-'));
    try {
      const old = path.join(temp, `${RESTORE_TEST_PREFIX}old`);
      const running = path.join(temp, `${RESTORE_TEST_PREFIX}now`);
      const other = path.join(temp, 'someone-else');
      for (const dir of [old, running, other]) mkdirSync(dir);
      const twoHoursAgo = new Date(Date.now() - 2 * 3_600_000);
      utimesSync(old, twoHoursAgo, twoHoursAgo);
      utimesSync(other, twoHoursAgo, twoHoursAgo);
      assert.deepEqual(removeLeftoverRestoreTests(temp), [`${RESTORE_TEST_PREFIX}old`]);
      assert.deepEqual([existsSync(old), existsSync(running), existsSync(other)], [false, true, true]);
    } finally {
      rmSync(temp, { recursive: true, force: true });
    }
  });
});

describe('a failed backup leaves nothing behind (pre-launch audit, 2026-12-10)', () => {
  test('no half-made folder stays in the backup folder', async () => {
    const temp = mkdtempSync(path.join(os.tmpdir(), 'surronking-failed-backup-'));
    try {
      const dataDir = path.join(temp, 'data');
      const backupDir = path.join(temp, 'backups');
      mkdirSync(dataDir);
      writeFileSync(path.join(dataDir, 'surronking.db'), 'this is not a database, like a damaged file');
      await assert.rejects(makeBackup({ copy: 'live', name: 'x', dataDir, backupDir, nightly: true }));
      assert.deepEqual(readdirSync(backupDir), []);
    } finally {
      rmSync(temp, { recursive: true, force: true });
    }
  });
});

describe('backup protection (scripts/windows/seal-backups.ps1, pre-launch audit 2026-12-10)', () => {
  const root = path.join(import.meta.dirname, '..');
  const seal = readFileSync(path.join(root, 'scripts', 'windows', 'seal-backups.ps1'), 'utf8');
  const install = readFileSync(path.join(root, 'scripts', 'windows', 'protect-backups.ps1'), 'utf8');

  test('the protection task deletes nightly backups after the same number of days as the site and the Privacy page', () => {
    const pattern = /'(nightlyBackupDays:\\s\*\(\\d\+\))'/.exec(seal)?.[1];
    assert.ok(pattern, 'seal-backups.ps1 reads nightlyBackupDays from policies.ts');
    const policies = readFileSync(path.join(root, 'src', 'data', 'policies.ts'), 'utf8');
    assert.equal(Number(new RegExp(pattern!).exec(policies)?.[1]), NIGHTLY_KEEP_DAYS);
  });

  test('it only ever deletes live nightly backups', () => {
    assert.match(seal, /-Filter 'nightly-\*'/);
    assert.match(seal, /"kind":\\s\*"nightly"/);
    assert.match(seal, /"copy":\\s\*"live"/);
    assert.equal((seal.match(/Remove-Item/g) ?? []).length, 1, 'one place deletes, the nightly pruning');
  });

  test('the installer checks as the site account and undoes everything if a check fails', () => {
    assert.match(install, /-LogonType S4U/);
    assert.match(install, /catch \{[\s\S]*Undo-Protection/);
    assert.match(install, /FAIL\*/);
  });

  test('the Health page reads what the task writes, also as PowerShell writes it', () => {
    const dir = mkdtempSync(path.join(os.tmpdir(), 'surronking-protection-'));
    try {
      assert.equal(readProtection(dir), undefined, 'never ran');
      writeFileSync(path.join(dir, 'protection.json'), '\uFEFF{"at":"2026-12-10T20:40:20Z","sealed":["nightly-x"],"pruned":[],"errors":"one problem"}\n');
      assert.deepEqual(readProtection(dir), { at: '2026-12-10T20:40:20Z', sealed: ['nightly-x'], pruned: [], errors: ['one problem'] });
      writeFileSync(path.join(dir, 'protection.json'), 'not json');
      assert.equal(readProtection(dir), undefined);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
});
