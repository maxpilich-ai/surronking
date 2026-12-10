// How `npm run live` and the live service find each other (Module 13).
import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, utimesSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { after, describe, test } from 'node:test';
import { appendSafely, isAlive, readStatus, runningService, servicePaths, writeRequest, writeSafely } from '../tools/live-control.ts';

const dataDir = mkdtempSync(path.join(os.tmpdir(), 'surronking-service-test-'));
after(() => rmSync(dataDir, { recursive: true, force: true }));

describe('live service control files', () => {
  test('all files live in DATA_DIR/service', () => {
    const p = servicePaths(dataDir);
    for (const file of [p.request, p.status, p.lock, p.startLog, p.logs]) assert.ok(file.startsWith(path.join(dataDir, 'service')), file);
  });

  test('a request is one word in request.txt', () => {
    writeRequest(dataDir, 'restart');
    assert.equal(readFileSync(servicePaths(dataDir).request, 'utf8'), 'restart');
  });

  test('no status yet, or a damaged one, reads as unknown', () => {
    assert.equal(readStatus(dataDir), undefined);
    writeFileSync(servicePaths(dataDir).status, '{not json');
    assert.equal(readStatus(dataDir), undefined);
  });

  test('a lock file only counts while its process is alive', () => {
    const p = servicePaths(dataDir);
    mkdirSync(p.dir, { recursive: true });
    assert.equal(runningService(dataDir), undefined);
    writeFileSync(p.lock, String(process.pid));
    assert.equal(runningService(dataDir), process.pid);
    writeFileSync(p.lock, '999999999');
    assert.equal(runningService(dataDir), undefined);
    assert.equal(isAlive(undefined), false);
  });

  test('a lock from before the computer last started never counts, even if its number is in use (power cut)', () => {
    const p = servicePaths(dataDir);
    mkdirSync(p.dir, { recursive: true });
    writeFileSync(p.lock, String(process.pid)); // a number that is certainly in use now
    const anHourAgo = new Date(Date.now() - 3_600_000);
    utimesSync(p.lock, anHourAgo, anHourAgo);
    assert.equal(runningService(dataDir, Date.now() - 60_000), undefined, 'written an hour ago, computer started a minute ago');
    assert.equal(runningService(dataDir, Date.now() - 7_200_000), process.pid, 'written after the computer started');
    writeFileSync(p.lock, String(process.pid));
    assert.equal(runningService(dataDir), process.pid, 'a fresh lock with the real start time');
  });
});

describe('the service never stops over a failed log write (pre-launch audit, 2026-12-10)', () => {
  test('appendSafely and writeSafely report a failure instead of throwing', () => {
    const dir = mkdtempSync(path.join(os.tmpdir(), 'surronking-safe-'));
    try {
      const file = path.join(dir, 'log.txt');
      assert.equal(appendSafely(file, 'one\n'), true);
      assert.equal(appendSafely(file, 'two\n'), true);
      assert.equal(readFileSync(file, 'utf8'), 'one\ntwo\n');
      // Writing to a folder fails on every system, like a full disk or a locked file.
      assert.equal(appendSafely(dir, 'x'), false);
      assert.equal(writeSafely(dir, 'x'), false);
      assert.equal(writeSafely(file, 'new'), true);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  test('scripts/live-service.mjs writes logs and status only through them, and has a last safety net', () => {
    const service = readFileSync(path.join(import.meta.dirname, '..', 'scripts', 'live-service.mjs'), 'utf8');
    assert.doesNotMatch(service, /appendFileSync\(/);
    assert.doesNotMatch(service, /writeFileSync\(paths\.status/);
    assert.match(service, /process\.on\('uncaughtException'/);
    assert.match(service, /process\.on\('unhandledRejection'/);
  });
});
