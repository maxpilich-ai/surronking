// How `npm run live` and the live service find each other (Module 13).
import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { after, describe, test } from 'node:test';
import { isAlive, readStatus, runningService, servicePaths, writeRequest } from '../tools/live-control.ts';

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
});
