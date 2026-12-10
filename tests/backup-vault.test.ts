// The backup vault copy job (scripts/windows/backup-vault.ps1), second pre-launch audit 2026-12-10.
// Runs the real script with PowerShell on temporary folders, including the tricks the site's
// account could play: a folder link, a fake backup, a huge file, extra files. Windows only.
import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { after, describe, test } from 'node:test';

const windows = process.platform === 'win32';
const script = path.join(import.meta.dirname, '..', 'scripts', 'windows', 'backup-vault.ps1');
const temp = mkdtempSync(path.join(os.tmpdir(), 'surronking-vault-test-'));
after(() => {
  // Remove links first, without following them.
  if (windows) spawnSync('cmd', ['/c', 'for', '/d', '%d', 'in', `("${temp}\\*\\*")`, 'do', 'rmdir', '"%d"'], { stdio: 'ignore' });
  rmSync(temp, { recursive: true, force: true });
});

const hoursAgo = (h: number) => new Date(Date.now() - h * 3_600_000).toISOString();
function backup(dir: string, name: string, manifest: Record<string, unknown>, extra: Record<string, string> = {}) {
  const folder = path.join(dir, name);
  mkdirSync(folder, { recursive: true });
  writeFileSync(path.join(folder, 'surronking.db'), `database of ${name}`);
  writeFileSync(path.join(folder, 'backup.json'), JSON.stringify({ copy: 'live', name: 'x', schemaVersion: 7, counts: {}, bytes: 1, ...manifest }));
  for (const [f, text] of Object.entries(extra)) writeFileSync(path.join(folder, f), text);
  return folder;
}
function run(source: string, vault: string, ...more: string[]) {
  const r = spawnSync('powershell.exe', ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', script, '-Source', source, '-Vault', vault, ...more], { encoding: 'utf8' });
  return { code: r.status, out: `${r.stdout}${r.stderr}` };
}
const status = (vault: string) => JSON.parse(readFileSync(path.join(vault, 'status', 'vault-status.json'), 'utf8'));

describe('backup vault copy job (Windows)', { skip: !windows && 'Windows only' }, () => {
  test('copies finished live backups, skips everything else, never follows a link', () => {
    const source = path.join(temp, 'a', 'backups');
    const vault = path.join(temp, 'a', 'vault');
    const secret = path.join(temp, 'a', 'private');
    mkdirSync(vault, { recursive: true });
    mkdirSync(secret, { recursive: true });
    writeFileSync(path.join(secret, 'surronking.db'), 'PRIVATE');
    writeFileSync(path.join(secret, 'backup.json'), JSON.stringify({ copy: 'live', kind: 'nightly', madeAt: hoursAgo(5) }));

    backup(source, 'nightly-2026-12-09-0300', { kind: 'nightly', madeAt: hoursAgo(5) });
    backup(source, 'pre-deploy-2026-12-09-1200-release', { kind: 'pre-deploy', madeAt: hoursAgo(5) });
    backup(source, 'pre-deploy-2026-12-01-1200-old', { madeAt: hoursAgo(200) }); // no kind: pre-deploy
    backup(source, 'nightly-2026-12-10-0300', { kind: 'nightly', madeAt: hoursAgo(0.2) }); // too new
    backup(source, 'stage-2026-12-09-0300-test', { copy: 'stage', kind: 'pre-deploy', madeAt: hoursAgo(5) });
    backup(source, 'nightly-2026-12-08-0300', { copy: 'stage', kind: 'nightly', madeAt: hoursAgo(30) }); // not live
    backup(source, 'nightly-2026-12-07-0300', { kind: 'nightly', madeAt: hoursAgo(50) }, { 'evil.exe': 'x' });
    backup(source, 'nightly-2026-12-06-0300', { kind: 'pre-deploy', madeAt: hoursAgo(70) }); // name and kind disagree
    // The trick that sank the first design: a folder link with a backup's name.
    execFileSync('cmd', ['/c', 'mklink', '/J', path.join(source, 'nightly-2026-12-05-0300'), secret], { stdio: 'ignore' });

    const r = run(source, vault);
    assert.equal(r.code, 0, r.out);
    const copies = readdirSync(path.join(vault, 'backups')).sort();
    assert.deepEqual(copies, ['nightly-2026-12-09-0300', 'pre-deploy-2026-12-01-1200-old', 'pre-deploy-2026-12-09-1200-release']);
    assert.equal(readFileSync(path.join(vault, 'backups', 'nightly-2026-12-09-0300', 'surronking.db'), 'utf8'), 'database of nightly-2026-12-09-0300');
    const s = status(vault);
    assert.equal(s.copies, 3);
    assert.deepEqual(s.errors, []);
    assert.ok(s.skipped.some((x: string) => x.startsWith('nightly-2026-12-05-0300: is a link')), s.skipped.join('; '));
    assert.ok(s.skipped.some((x: string) => x.includes('unexpected file')));
    assert.ok(s.skipped.some((x: string) => x.includes('too new')));
    assert.ok(readFileSync(path.join(secret, 'surronking.db'), 'utf8') === 'PRIVATE', 'the link target is untouched');
    // The source is only read: nothing added, changed or removed.
    assert.equal(readdirSync(source).length, 9);
    assert.equal(readdirSync(path.join(source, 'nightly-2026-12-07-0300')).length, 3);
  });

  test('never replaces a copy; removes old nightly copies in the vault only; keeps pre-deploy forever', () => {
    const source = path.join(temp, 'b', 'backups');
    const vault = path.join(temp, 'b', 'vault');
    mkdirSync(vault, { recursive: true });
    backup(path.join(vault, 'backups'), 'nightly-2026-11-01-0300', { kind: 'nightly', madeAt: hoursAgo(24 * 20) });
    backup(path.join(vault, 'backups'), 'pre-deploy-2026-11-01-1200-first', { kind: 'pre-deploy', madeAt: hoursAgo(24 * 40) });
    backup(source, 'nightly-2026-11-01-0300', { kind: 'nightly', madeAt: hoursAgo(24 * 20) }); // also in the source
    backup(source, 'nightly-2026-12-09-0300', { kind: 'nightly', madeAt: hoursAgo(5) });
    const vaultCopy = path.join(vault, 'backups', 'nightly-2026-12-09-0300');
    backup(path.join(vault, 'backups'), 'nightly-2026-12-09-0300', { kind: 'nightly', madeAt: hoursAgo(5) });
    writeFileSync(path.join(vaultCopy, 'surronking.db'), 'the vault copy');
    writeFileSync(path.join(source, 'nightly-2026-12-09-0300', 'surronking.db'), 'changed later by someone');

    const r = run(source, vault);
    assert.equal(r.code, 0, r.out);
    assert.equal(readFileSync(path.join(vaultCopy, 'surronking.db'), 'utf8'), 'the vault copy', 'never replaced');
    const s = status(vault);
    assert.deepEqual(s.pruned, ['nightly-2026-11-01-0300']);
    assert.ok(!existsSync(path.join(vault, 'backups', 'nightly-2026-11-01-0300')));
    assert.ok(existsSync(path.join(vault, 'backups', 'pre-deploy-2026-11-01-1200-first')), 'pre-deploy kept forever');
    assert.ok(existsSync(path.join(source, 'nightly-2026-11-01-0300')), 'the source is never pruned');
  });

  test('refuses a vault that is a link, and a size over the limit is skipped', () => {
    const source = path.join(temp, 'c', 'backups');
    const real = path.join(temp, 'c', 'elsewhere');
    mkdirSync(real, { recursive: true });
    const vault = path.join(temp, 'c', 'vault');
    execFileSync('cmd', ['/c', 'mklink', '/J', vault, real], { stdio: 'ignore' });
    backup(source, 'nightly-2026-12-09-0300', { kind: 'nightly', madeAt: hoursAgo(5) });
    const r = run(source, vault);
    assert.notEqual(r.code, 0);
    assert.match(r.out, /is, or is inside, a link/);
    assert.deepEqual(readdirSync(real), [], 'nothing written through the link');

    const vault2 = path.join(temp, 'c', 'vault2');
    mkdirSync(vault2);
    writeFileSync(path.join(source, 'nightly-2026-12-09-0300', 'surronking.db'), Buffer.alloc(2 * 1024 * 1024));
    const r2 = run(source, vault2, '-MaxBackupMB', '1');
    assert.equal(r2.code, 0, r2.out);
    assert.ok(status(vault2).skipped.some((x: string) => x.includes('larger than 1 MB')));
  });
});

describe('backup vault scripts: rules that must never be broken (any system)', () => {
  const copyJob = readFileSync(script, 'utf8');
  const installer = readFileSync(path.join(import.meta.dirname, '..', 'scripts', 'windows', 'install-backup-vault.ps1'), 'utf8');
  test('the SYSTEM copy job never changes rights or ownership anywhere', () => {
    assert.doesNotMatch(copyJob, /Set-Acl|SetAccessControl|SetOwner|icacls|takeown/i);
  });
  test('the copy job deletes only inside the vault', () => {
    for (const m of copyJob.matchAll(/Remove-Item -LiteralPath (\$\w+(?:\.\w+)*)/g)) {
      assert.ok(['$partial', '$folder.FullName'].includes(m[1]!), `Remove-Item on ${m[1]}`);
    }
    // $folder.FullName is removed only in the vault loop (Get-ChildItem of $vaultBackups).
    const pruneLoop = copyJob.slice(copyJob.indexOf('# ---- Remove old nightly copies'));
    assert.match(pruneLoop, /Get-ChildItem -LiteralPath \$vaultBackups/);
    assert.doesNotMatch(copyJob.slice(0, copyJob.indexOf('# ---- Remove old nightly copies')), /Remove-Item -LiteralPath \$folder/);
  });
  test('the installer makes the vault already locked and checks it afterwards', () => {
    assert.match(installer, /\[IO\.Directory\]::CreateDirectory\(\$Vault, \(New-LockedSecurity\)\)/);
    assert.match(installer, /CreateDirectory[\s\S]{0,200}Assert-Locked/);
    assert.match(installer, /SetAccessRuleProtection\(\$true, \$false\)/);
    assert.match(installer, /Copy-Item -LiteralPath \(Join-Path \$PSScriptRoot 'backup-vault\.ps1'\) -Destination \$runScript/, 'the task runs the copy inside the vault');
    assert.match(installer, /-File `"\$runScript`"/);
  });
});
