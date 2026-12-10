// The backup vault copy job (scripts/windows/backup-vault.ps1), second pre-launch audit 2026-12-10,
// hardened after its review (notes/2026-12-10-backup-vault/review.md). Runs the real script with
// PowerShell on temporary folders, including the tricks the site's account could play. Windows only
// for the runs; the static rules hold on any system.
import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { after, describe, test } from 'node:test';
import { stamp } from '../src/lib/backup.ts';

const windows = process.platform === 'win32';
const script = path.join(import.meta.dirname, '..', 'scripts', 'windows', 'backup-vault.ps1');
const temp = mkdtempSync(path.join(os.tmpdir(), 'surronking-vault-test-'));
after(() => {
  // Remove links first, without following them.
  if (windows) spawnSync('powershell.exe', ['-NoProfile', '-Command', `Get-ChildItem -LiteralPath '${temp}' -Recurse -Force -Attributes ReparsePoint | ForEach-Object { cmd /c rmdir "$($_.FullName)" }`], { stdio: 'ignore' });
  rmSync(temp, { recursive: true, force: true });
});

const ago = (h: number) => new Date(Date.now() - h * 3_600_000);
/** A folder name like the site makes: kind and the US Central time of madeAt. */
const nameFor = (kind: string, made: Date, suffix = '') => `${kind}-${stamp(made)}${suffix}`;
function backup(dir: string, name: string, manifest: Record<string, unknown>, extra: Record<string, string> = {}, db = `database of ${name}`) {
  const folder = path.join(dir, name);
  mkdirSync(folder, { recursive: true });
  writeFileSync(path.join(folder, 'surronking.db'), db);
  writeFileSync(path.join(folder, 'backup.json'), JSON.stringify({ copy: 'live', name: 'x', schemaVersion: 7, counts: {}, bytes: 1, ...manifest }));
  for (const [f, text] of Object.entries(extra)) writeFileSync(path.join(folder, f), text);
  return folder;
}
function real(dir: string, kind: 'nightly' | 'pre-deploy', hours: number, suffix = '', more: Record<string, unknown> = {}) {
  const made = ago(hours);
  const name = nameFor(kind, made, suffix);
  backup(dir, name, { kind, madeAt: made.toISOString(), ...more });
  return name;
}
function run(source: string, vault: string, ...more: string[]) {
  const r = spawnSync('powershell.exe', ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', script, '-Source', source, '-Vault', vault, '-MinFreeGB', '0', ...more], { encoding: 'utf8' });
  return { code: r.status, out: `${r.stdout}${r.stderr}` };
}
const status = (vault: string) => JSON.parse(readFileSync(path.join(vault, 'status', 'vault-status.json'), 'utf8'));
const copiesOf = (vault: string) => readdirSync(path.join(vault, 'backups')).sort();
const base = (copy: string) => copy.replace(/-[0-9a-f]{12}$/, '');
const setup = (label: string) => {
  const source = path.join(temp, label, 'backups');
  const vault = path.join(temp, label, 'vault');
  mkdirSync(source, { recursive: true });
  mkdirSync(vault, { recursive: true });
  return { source, vault };
};

describe('backup vault copy job (Windows)', { skip: !windows && 'Windows only' }, () => {
  test('copies finished live backups, skips everything else, never follows a link', () => {
    const { source, vault } = setup('a');
    const secret = path.join(temp, 'a', 'private');
    mkdirSync(secret);
    writeFileSync(path.join(secret, 'surronking.db'), 'PRIVATE');
    writeFileSync(path.join(secret, 'backup.json'), JSON.stringify({ copy: 'live', kind: 'nightly', madeAt: ago(30).toISOString() }));

    const nightly = real(source, 'nightly', 5);
    const release = real(source, 'pre-deploy', 6, '-release');
    const oldMade = ago(200);
    const noKind = nameFor('pre-deploy', oldMade, '-old');
    backup(source, noKind, { madeAt: oldMade.toISOString() }); // no kind: an old pre-deploy backup
    real(source, 'nightly', 0.2); // too new: waits
    real(source, 'pre-deploy', 7, '-stage', { copy: 'stage' });
    // Each name is worked out once: a minute can pass during the test.
    const [t50, t70, t90, t110, t30] = [50, 70, 90, 110, 30].map(ago);
    const [extra, kindWrong, timeWrong, future, linkName] = [t50, t70, t90, t110, t30].map((d) => nameFor('nightly', d));
    backup(source, extra, { kind: 'nightly', madeAt: t50.toISOString() }, { 'evil.exe': 'x' });
    backup(source, kindWrong, { kind: 'pre-deploy', madeAt: t70.toISOString() }); // kind disagrees
    backup(source, timeWrong, { kind: 'nightly', madeAt: ago(20).toISOString() }); // time disagrees
    backup(source, future, { kind: 'nightly', madeAt: new Date(Date.now() + 86_400_000).toISOString() });
    // The trick that sank the first design: a folder link with a backup's name.
    execFileSync('cmd', ['/c', 'mklink', '/J', path.join(source, linkName), secret], { stdio: 'ignore' });

    const r = run(source, vault);
    assert.equal(r.code, 0, r.out);
    assert.deepEqual(copiesOf(vault).map(base).sort(), [nightly, noKind, release].sort());
    for (const c of copiesOf(vault)) assert.match(c, /-[0-9a-f]{12}$/, 'named with the database fingerprint');
    const nightlyCopy = copiesOf(vault).find((c) => base(c) === nightly)!;
    assert.equal(readFileSync(path.join(vault, 'backups', nightlyCopy, 'surronking.db'), 'utf8'), `database of ${nightly}`);
    const s = status(vault);
    assert.equal(s.copies, 3);
    assert.deepEqual(s.errors, []);
    const why = (n: string) => s.skipped.find((x: string) => x.startsWith(`${n}: `)) ?? '';
    assert.match(why(linkName), /is a link/);
    assert.match(why(extra), /does not hold exactly/);
    assert.match(why(kindWrong), /name and kind disagree/);
    assert.match(why(timeWrong), /time in the name does not match/);
    assert.match(why(future), /in the future/);
    assert.ok(!JSON.stringify(s).includes('evil.exe'), 'names found inside source folders never reach the status');
    assert.equal(readFileSync(path.join(secret, 'surronking.db'), 'utf8'), 'PRIVATE', 'the link target is untouched');
    assert.equal(readdirSync(source).length, 10, 'the source is only read');
    assert.equal(readdirSync(path.join(source, extra)).length, 3);
  });

  test('a fake made earlier under a real name cannot keep the real backup out', () => {
    const { source, vault } = setup('b');
    const made = ago(5);
    const name = nameFor('nightly', made);
    backup(source, name, { kind: 'nightly', madeAt: made.toISOString() }, {}, 'FAKE');
    assert.equal(run(source, vault).code, 0);
    rmSync(path.join(source, name), { recursive: true });
    backup(source, name, { kind: 'nightly', madeAt: made.toISOString() }, {}, 'REAL');
    assert.equal(run(source, vault).code, 0);
    const contents = copiesOf(vault).map((c) => readFileSync(path.join(vault, 'backups', c, 'surronking.db'), 'utf8')).sort();
    assert.deepEqual(contents, ['FAKE', 'REAL']);
    assert.equal(run(source, vault).code, 0);
    assert.equal(copiesOf(vault).length, 2, 'an unchanged backup is not copied twice');
  });

  test('never replaces a copy; removes old nightly copies in the vault only; keeps pre-deploy forever', () => {
    const { source, vault } = setup('c');
    const oldNightly = real(source, 'nightly', 24 * 20);
    const oldRelease = real(source, 'pre-deploy', 24 * 40, '-first');
    assert.equal(run(source, vault).code, 0);
    const s = status(vault);
    assert.deepEqual(s.pruned.map(base), [oldNightly], 'copied, then removed as older than 14 days');
    assert.deepEqual(copiesOf(vault).map(base), [oldRelease], 'pre-deploy kept forever');
    assert.ok(existsSync(path.join(source, oldNightly)), 'the source is never pruned');
  });

  test('limits: size, hidden streams, copies per run and the vault total', () => {
    const { source, vault } = setup('d');
    const big = real(source, 'nightly', 5);
    writeFileSync(path.join(source, big, 'surronking.db'), Buffer.alloc(2 * 1024 * 1024));
    const r = run(source, vault, '-MaxBackupMB', '1');
    assert.equal(r.code, 0, r.out);
    assert.match(status(vault).skipped.join(' '), /larger than 1 MB/);

    // A small file with a big hidden stream: only the main data is copied.
    const { source: s2, vault: v2 } = setup('e');
    const hidden = real(s2, 'nightly', 5);
    writeFileSync(`${path.join(s2, hidden, 'surronking.db')}:extra`, Buffer.alloc(3 * 1024 * 1024));
    assert.equal(run(s2, v2, '-MaxBackupMB', '1').code, 0);
    const copy = path.join(v2, 'backups', copiesOf(v2)[0]!, 'surronking.db');
    assert.ok(!existsSync(`${copy}:extra`), 'the hidden stream is not copied');

    const { source: s3, vault: v3 } = setup('f');
    for (let i = 0; i < 4; i++) real(s3, 'pre-deploy', 5 + i, `-n${i}`);
    const r3 = run(s3, v3, '-MaxCopiesPerRun', '2');
    assert.equal(r3.code, 1, 'a limit reached is reported');
    assert.equal(copiesOf(v3).length, 2);
    assert.match(status(v3).errors.join(' '), /more than 2 new backups in one hour/);

    const { source: s4, vault: v4 } = setup('g');
    real(s4, 'pre-deploy', 5, '-x');
    const r4 = run(s4, v4, '-MaxVaultGB', '0');
    assert.equal(r4.code, 1);
    assert.match(status(v4).errors.join(' '), /at its 0 GB limit/);
  });

  test('refuses a vault that is a link; status times are plain UTC', () => {
    const { source } = setup('h');
    const realDir = path.join(temp, 'h', 'elsewhere');
    mkdirSync(realDir);
    const vault = path.join(temp, 'h', 'vault-link');
    execFileSync('cmd', ['/c', 'mklink', '/J', vault, realDir], { stdio: 'ignore' });
    real(source, 'nightly', 5);
    const r = run(source, vault);
    assert.notEqual(r.code, 0);
    assert.match(r.out, /is, or is inside, a link/);
    assert.deepEqual(readdirSync(realDir), [], 'nothing written through the link');

    const v2 = path.join(temp, 'h', 'vault');
    assert.equal(run(source, v2).code, 0);
    const s = status(v2);
    for (const t of [s.at, s.newest, s.newestCopiedAt]) assert.match(t, /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}Z$/);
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
    const pruneLoop = copyJob.slice(copyJob.indexOf('# ---- Remove old nightly copies'));
    assert.match(pruneLoop, /Get-ChildItem -LiteralPath \$vaultBackups/);
    assert.doesNotMatch(copyJob.slice(0, copyJob.indexOf('# ---- Remove old nightly copies')), /Remove-Item -LiteralPath \$folder/);
  });
  test('the copy job checks where each opened file really is, and copies only main data', () => {
    assert.match(copyJob, /GetFinalPathNameByHandleW/);
    assert.doesNotMatch(copyJob, /\[IO\.File\]::Copy|Copy-Item/, 'File.Copy also copies hidden streams');
  });
  test('the installer makes the vault already locked, checks it, and keeps the script admin-only', () => {
    assert.match(installer, /\[IO\.Directory\]::CreateDirectory\(\$Vault, \(New-LockedSecurity\)\)/);
    assert.match(installer, /CreateDirectory[\s\S]{0,200}Assert-Locked/);
    assert.match(installer, /SetAccessRuleProtection\(\$true, \$false\)/);
    assert.match(installer, /\$ownerSid, 'ReadAndExecute'/, 'the owner reads the vault but cannot change it without admin');
    assert.doesNotMatch(installer, /\$ownerSid, 'FullControl'/);
    assert.match(installer, /-File `"\$runScript`"/, 'the task runs the copy inside the vault');
    assert.match(installer, /AllowStartIfOnBatteries/);
  });
});
