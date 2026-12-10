// Checks that bad settings are refused with a clear message.
// Uses the system's temp folder for paths, so it runs the same on Windows and Linux.
import assert from 'node:assert/strict';
import os from 'node:os';
import path from 'node:path';
import { describe, test } from 'node:test';
import { ConfigError, assertDataDirOutside, loadConfig } from '../src/lib/config.ts';

const good = {
  SITE_COPY: 'stage',
  HOST: '127.0.0.1',
  PORT: '8081',
  DATA_DIR: path.join(os.tmpdir(), 'surronking-test-data'),
  SITE_URL: 'http://localhost:8081/',
  MAIL_MODE: 'log',
};

const refusedWith = (env: Record<string, string | undefined>, text: string) =>
  assert.throws(() => loadConfig(env), (error: unknown) => error instanceof ConfigError && error.message.includes(text));

describe('loadConfig', () => {
  test('accepts good settings and tidies the site address', () => {
    const config = loadConfig(good);
    assert.equal(config.port, 8081);
    assert.equal(config.siteCopy, 'stage');
    assert.equal(config.siteUrl, 'http://localhost:8081');
  });

  test('names every missing setting', () => {
    refusedWith({}, 'DATA_DIR is not set');
    refusedWith({ ...good, SITE_COPY: undefined }, 'SITE_COPY is not set');
  });

  test('reads the optional backups folder, which must be a full path outside the data folder', () => {
    assert.equal(loadConfig(good).backupDir, undefined);
    const backups = path.join(os.tmpdir(), 'surronking-test-backups');
    assert.equal(loadConfig({ ...good, BACKUP_DIR: backups }).backupDir, backups);
    refusedWith({ ...good, BACKUP_DIR: 'backups' }, 'BACKUP_DIR must be a full path');
    refusedWith({ ...good, BACKUP_DIR: path.join(good.DATA_DIR, 'backups') }, 'must not be inside DATA_DIR');
  });

  test('refuses a bad port, a relative data folder, a bad address and unknown values', () => {
    refusedWith({ ...good, PORT: '99999' }, 'PORT must be');
    refusedWith({ ...good, DATA_DIR: 'siteData' }, 'DATA_DIR must be a full path');
    refusedWith({ ...good, SITE_URL: 'surronking.com' }, 'SITE_URL must be');
    refusedWith({ ...good, MAIL_MODE: 'yes' }, 'MAIL_MODE must be');
    refusedWith({ ...good, SITE_COPY: 'staging' }, 'SITE_COPY must be');
  });

  test('only the live copy may send real email', () => {
    refusedWith({ ...good, SITE_COPY: 'stage', MAIL_MODE: 'send' }, 'only allowed when SITE_COPY=live');
    refusedWith({ ...good, SITE_COPY: 'dev', MAIL_MODE: 'send' }, 'only allowed when SITE_COPY=live');
    assert.equal(loadConfig({ ...good, SITE_COPY: 'live', MAIL_MODE: 'send' }).mailMode, 'send');
  });

  test('ALLOWED_HOSTS: this PC only when unset, a tidy list when set, bad names refused', () => {
    assert.deepEqual(loadConfig(good).allowedHosts, ['localhost', '127.0.0.1']);
    assert.deepEqual(loadConfig({ ...good, ALLOWED_HOSTS: ' Surronking.com, new.surronking.com ,localhost' }).allowedHosts,
      ['surronking.com', 'new.surronking.com', 'localhost']);
    refusedWith({ ...good, ALLOWED_HOSTS: 'surronking.com,http://evil.example' }, 'ALLOWED_HOSTS must be host names');
    refusedWith({ ...good, ALLOWED_HOSTS: 'surronking.com:8080' }, 'ALLOWED_HOSTS must be host names');
  });

  test('BEHIND_CLOUDFLARE: off unless 1, and only the live copy may turn it on', () => {
    assert.equal(loadConfig(good).behindCloudflare, false);
    assert.equal(loadConfig({ ...good, BEHIND_CLOUDFLARE: '0' }).behindCloudflare, false);
    refusedWith({ ...good, BEHIND_CLOUDFLARE: 'yes' }, 'BEHIND_CLOUDFLARE must be 1 or 0');
    refusedWith({ ...good, SITE_COPY: 'stage', BEHIND_CLOUDFLARE: '1' }, 'only allowed when SITE_COPY=live');
    refusedWith({ ...good, SITE_COPY: 'dev', BEHIND_CLOUDFLARE: '1' }, 'only allowed when SITE_COPY=live');
    assert.equal(loadConfig({ ...good, SITE_COPY: 'live', BEHIND_CLOUDFLARE: '1' }).behindCloudflare, true);
  });
});

describe('assertDataDirOutside', () => {
  const project = path.join(os.tmpdir(), 'surronking-project');

  test('refuses the project folder itself and anything inside it', () => {
    assert.throws(() => assertDataDirOutside(project, project), ConfigError);
    assert.throws(() => assertDataDirOutside(path.join(project, 'data'), project), ConfigError);
  });

  test('accepts a folder next to or outside the project', () => {
    assertDataDirOutside(path.join(os.tmpdir(), 'surronking-data'), project);
    assertDataDirOutside(path.join(os.tmpdir(), 'surronking-project-data'), project);
  });
});

describe('VAULT_DIR (backup vault, owner 2026-12-10)', () => {
  test('optional, a full path, never inside DATA_DIR or BACKUP_DIR', () => {
    assert.equal(loadConfig(good).vaultDir, undefined);
    const vault = path.join(os.tmpdir(), 'surronking-vault');
    assert.equal(loadConfig({ ...good, VAULT_DIR: vault }).vaultDir, vault);
    refusedWith({ ...good, VAULT_DIR: 'vault' }, 'VAULT_DIR must be a full path');
    refusedWith({ ...good, VAULT_DIR: path.join(good.DATA_DIR, 'vault') }, 'must be its own folder');
    const backups = path.join(os.tmpdir(), 'surronking-backups');
    refusedWith({ ...good, BACKUP_DIR: backups, VAULT_DIR: path.join(backups, 'vault') }, 'must be its own folder');
  });
});
