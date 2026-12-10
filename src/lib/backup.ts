// Backups of a copy's data folder (Module 12). Used by `npm run backup`,
// `npm run restore`, `npm run live-check` and the team Health page.
//
// A backup is one folder in BACKUP_DIR:
//   pre-deploy-2026-12-10-1530-<name>/   (stage-... for the stage copy)
//     surronking.db    the whole database, made with SQLite's online backup
//     backup.json      when, which copy, version and row counts (no customer data)
// Nothing here ever deletes a file: a restore moves the data it replaces into a
// "replaced-..." folder next to the backups.
import { copyFileSync, existsSync, mkdirSync, readFileSync, readdirSync, renameSync, statSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import {
  DATABASE_FILE, SCHEMA_VERSION, backupDatabase, integrityCheck, openReadOnly, rowCounts, schemaVersion, type RowCounts,
} from './db.ts';

export const MANIFEST_FILE = 'backup.json';
export type BackupCopy = 'live' | 'stage';
const PREFIX: Record<BackupCopy, string> = { live: 'pre-deploy', stage: 'stage' };

export interface Manifest {
  copy: BackupCopy;
  name: string;
  madeAt: string;
  schemaVersion: number;
  counts: RowCounts;
  bytes: number;
}

export class BackupError extends Error {}

/** A backup's name: lowercase letters, digits and dashes, like "buyer-tracking". */
export function checkName(name: string): string {
  if (!/^[a-z0-9]+(-[a-z0-9]+)*$/.test(name) || name.length > 40) {
    throw new BackupError(`The backup name must be lowercase letters, digits and dashes, up to 40 characters, like "buyer-tracking" (got "${name}").`);
  }
  return name;
}

/** "2026-12-10-1530" in the team's time zone (America/Chicago), for folder names. */
export function stamp(now: Date): string {
  const parts = Object.fromEntries(
    new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Chicago', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' })
      .formatToParts(now).map((p) => [p.type, p.value]),
  );
  return `${parts.year}-${parts.month}-${parts.day}-${parts.hour}${parts.minute}`;
}

const sameCounts = (a: RowCounts, b: RowCounts) => Object.keys(a).every((k) => a[k as keyof RowCounts] === b[k as keyof RowCounts]);

/** Opens a backup's database and checks it: SQLite's page check, its version, its counts. */
export function verifyBackupFile(file: string): { version: number; counts: RowCounts } {
  if (!existsSync(file) || statSync(file).size === 0) throw new BackupError(`${file} is missing or empty.`);
  const db = openReadOnly(file);
  try {
    const integrity = integrityCheck(db);
    if (integrity !== 'ok') throw new BackupError(`SQLite's check of ${file} found problems: ${integrity}`);
    const version = schemaVersion(db);
    if (version < 1 || version > SCHEMA_VERSION) throw new BackupError(`${file} is at version ${version}; this code knows 1 to ${SCHEMA_VERSION}.`);
    return { version, counts: rowCounts(db) };
  } finally {
    db.close();
  }
}

/**
 * Backs up the database in dataDir into a new folder in backupDir, then checks
 * the copy: SQLite's page check, the same row counts as the source, exactly two
 * files, and a size above zero. Throws BackupError if any check fails.
 */
export async function makeBackup(options: { copy: BackupCopy; name: string; dataDir: string; backupDir: string; now?: Date }): Promise<{ folder: string; manifest: Manifest }> {
  const { copy, dataDir, backupDir, now = new Date() } = options;
  const name = checkName(options.name);
  const source = path.join(dataDir, DATABASE_FILE);
  if (!existsSync(source)) throw new BackupError(`There is no database at ${source}.`);

  mkdirSync(backupDir, { recursive: true });
  let folder = path.join(backupDir, `${PREFIX[copy]}-${stamp(now)}-${name}`);
  for (let n = 2; existsSync(folder); n++) folder = path.join(backupDir, `${PREFIX[copy]}-${stamp(now)}-${name}-${n}`);
  mkdirSync(folder);
  const target = path.join(folder, DATABASE_FILE);

  try {
    await backupDatabase(dataDir, target);
  } catch (error) {
    throw new BackupError(`The backup itself failed: ${(error as Error).message}`);
  }

  const checked = verifyBackupFile(target);
  const sourceDb = openReadOnly(source);
  const sourceCounts = rowCounts(sourceDb);
  sourceDb.close();
  if (!sameCounts(checked.counts, sourceCounts)) {
    throw new BackupError(
      `The copy's row counts (${JSON.stringify(checked.counts)}) differ from the data folder's (${JSON.stringify(sourceCounts)}). ` +
        'Something was probably saved during the backup: run it again.',
    );
  }

  const manifest: Manifest = { copy, name, madeAt: now.toISOString(), schemaVersion: checked.version, counts: checked.counts, bytes: statSync(target).size };
  writeFileSync(path.join(folder, MANIFEST_FILE), `${JSON.stringify(manifest, null, 2)}\n`);
  const files = readdirSync(folder).sort();
  if (files.join(',') !== [DATABASE_FILE, MANIFEST_FILE].sort().join(',')) throw new BackupError(`Expected 2 files in ${folder}, found: ${files.join(', ')}.`);
  if (manifest.bytes <= 0) throw new BackupError(`${target} is empty.`);
  return { folder, manifest };
}

/** The backups of one copy, newest first (folders with a readable backup.json). */
export function listBackups(backupDir: string, copy: BackupCopy): { folder: string; manifest: Manifest }[] {
  if (!existsSync(backupDir)) return [];
  const found: { folder: string; manifest: Manifest }[] = [];
  for (const entry of readdirSync(backupDir, { withFileTypes: true })) {
    if (!entry.isDirectory() || !entry.name.startsWith(`${PREFIX[copy]}-`)) continue;
    const folder = path.join(backupDir, entry.name);
    try {
      const manifest = JSON.parse(readFileSync(path.join(folder, MANIFEST_FILE), 'utf8')) as Manifest;
      if (manifest.copy === copy) found.push({ folder, manifest });
    } catch {
      // Not a finished backup (no or unreadable backup.json): skip it.
    }
  }
  return found.sort((a, b) => b.manifest.madeAt.localeCompare(a.manifest.madeAt));
}

/**
 * Puts a backup back: moves the copy's current database files (.db, -wal, -shm)
 * into a new "replaced-..." folder in backupDir (nothing is deleted), then
 * copies the backup's database in. The copy's server must be stopped first;
 * the caller checks that. Returns the folder holding the replaced files.
 */
export function restoreBackup(options: { backupFolder: string; dataDir: string; backupDir: string; copy: BackupCopy; now?: Date }): { replacedFolder: string; counts: RowCounts } {
  const { backupFolder, dataDir, backupDir, copy, now = new Date() } = options;
  const file = path.join(backupFolder, DATABASE_FILE);
  const checked = verifyBackupFile(file);

  let replacedFolder = path.join(backupDir, `replaced-${stamp(now)}-${copy}`);
  for (let n = 2; existsSync(replacedFolder); n++) replacedFolder = path.join(backupDir, `replaced-${stamp(now)}-${copy}-${n}`);
  mkdirSync(replacedFolder, { recursive: true });
  for (const suffix of ['', '-wal', '-shm']) {
    const current = path.join(dataDir, DATABASE_FILE + suffix);
    if (existsSync(current)) renameSync(current, path.join(replacedFolder, DATABASE_FILE + suffix));
  }
  mkdirSync(dataDir, { recursive: true });
  copyFileSync(file, path.join(dataDir, DATABASE_FILE));
  return { replacedFolder, counts: checked.counts };
}

