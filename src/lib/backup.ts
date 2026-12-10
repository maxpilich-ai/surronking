// Backups of a copy's data folder (Module 12). Used by `npm run backup`,
// `npm run restore`, `npm run live-check` and the team Health page.
//
// A backup is one folder in BACKUP_DIR:
//   pre-deploy-2026-12-10-1530-<name>/   before a release (kept forever)
//   nightly-2026-12-10-0300/             the 3 AM backup (deleted after 14 days)
//   stage-2026-12-10-1530-<name>/        the stage copy (practice)
//     surronking.db    the whole database, made with SQLite's online backup
//     backup.json      when, which copy and kind, version and row counts (no customer data)
// The only thing ever deleted is a nightly backup older than NIGHTLY_KEEP_DAYS
// (owner, 2026-12-09). A restore moves the data it replaces into a "replaced-..."
// folder next to the backups.
import { copyFileSync, cpSync, existsSync, mkdirSync, readFileSync, readdirSync, renameSync, rmSync, statSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import {
  DATABASE_FILE, SCHEMA_VERSION, backupDatabase, integrityCheck, openReadOnly, rowCounts, schemaVersion, type RowCounts,
} from './db.ts';
import { retention } from '../data/policies.ts';

export const MANIFEST_FILE = 'backup.json';
export type BackupCopy = 'live' | 'stage';
export type BackupKind = 'pre-deploy' | 'nightly' | 'stage';
/** Nightly backups older than this are deleted; pre-deploy backups never are (owner, 2026-12-09). */
export const NIGHTLY_KEEP_DAYS: number = retention.nightlyBackupDays;

export interface Manifest {
  copy: BackupCopy;
  /** Missing in backups made before nightly backups existed: those are pre-deploy. */
  kind?: BackupKind;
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
export async function makeBackup(options: { copy: BackupCopy; name: string; dataDir: string; backupDir: string; nightly?: boolean; now?: Date }): Promise<{ folder: string; manifest: Manifest }> {
  const { copy, dataDir, backupDir, now = new Date() } = options;
  const kind: BackupKind = copy === 'stage' ? 'stage' : options.nightly ? 'nightly' : 'pre-deploy';
  const name = kind === 'nightly' ? 'nightly' : checkName(options.name);
  const source = path.join(dataDir, DATABASE_FILE);
  if (!existsSync(source)) throw new BackupError(`There is no database at ${source}.`);

  mkdirSync(backupDir, { recursive: true });
  const base = kind === 'nightly' ? `nightly-${stamp(now)}` : `${kind}-${stamp(now)}-${name}`;
  let folder = path.join(backupDir, base);
  for (let n = 2; existsSync(folder); n++) folder = path.join(backupDir, `${base}-${n}`);
  mkdirSync(folder);
  try {
    return await fillBackup(folder, { copy, kind, name, dataDir, source, now });
  } catch (error) {
    // Never leave a half-made backup behind: it has no backup.json, so it is never listed or
    // pruned, and a nightly retry every hour would fill the disk with them (pre-launch audit).
    rmSync(folder, { recursive: true, force: true, maxRetries: 3, retryDelay: 200 });
    throw error;
  }
}

async function fillBackup(folder: string, o: { copy: BackupCopy; kind: BackupKind; name: string; dataDir: string; source: string; now: Date }): Promise<{ folder: string; manifest: Manifest }> {
  const { copy, kind, name, dataDir, source, now } = o;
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

  const manifest: Manifest = { copy, kind, name, madeAt: now.toISOString(), schemaVersion: checked.version, counts: checked.counts, bytes: statSync(target).size };
  writeFileSync(path.join(folder, MANIFEST_FILE), `${JSON.stringify(manifest, null, 2)}\n`);
  const files = readdirSync(folder).sort();
  if (files.join(',') !== [DATABASE_FILE, MANIFEST_FILE].sort().join(',')) throw new BackupError(`Expected 2 files in ${folder}, found: ${files.join(', ')}.`);
  if (manifest.bytes <= 0) throw new BackupError(`${target} is empty.`);
  return { folder, manifest };
}

const kindOf = (m: Manifest): BackupKind => m.kind ?? (m.copy === 'stage' ? 'stage' : 'pre-deploy');

/** The backups of one copy (live: pre-deploy and nightly), newest first; folders with a readable backup.json. */
export function listBackups(backupDir: string, copy: BackupCopy): { folder: string; manifest: Manifest }[] {
  if (!existsSync(backupDir)) return [];
  const prefixes = copy === 'stage' ? ['stage-'] : ['pre-deploy-', 'nightly-'];
  const found: { folder: string; manifest: Manifest }[] = [];
  for (const entry of readdirSync(backupDir, { withFileTypes: true })) {
    if (!entry.isDirectory() || !prefixes.some((p) => entry.name.startsWith(p))) continue;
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
 * Deletes nightly backups older than NIGHTLY_KEEP_DAYS. Only folders named
 * nightly-... whose backup.json says kind "nightly"; pre-deploy and stage
 * backups are never touched. Returns the folders removed.
 * A folder it may not delete is skipped: once backups are protected
 * (scripts/windows/protect-backups.ps1), the site's account can't delete them and
 * the protection task removes old nightly backups instead.
 */
export function pruneNightly(backupDir: string, now = new Date(), remove = (folder: string) => rmSync(folder, { recursive: true, force: true })): string[] {
  const cutoff = now.getTime() - NIGHTLY_KEEP_DAYS * 86_400_000;
  const removed: string[] = [];
  for (const { folder, manifest } of listBackups(backupDir, 'live')) {
    if (kindOf(manifest) !== 'nightly' || !path.basename(folder).startsWith('nightly-')) continue;
    if (Date.parse(manifest.madeAt) < cutoff) {
      try {
        remove(folder);
        removed.push(folder);
      } catch {
        // Protected (or in use): left for the protection task, or the next night.
      }
    }
  }
  return removed;
}

/**
 * The weekly copy off this PC (Module 13): copies the newest live backup folder
 * into offsiteDir (a folder a cloud drive syncs, like Google Drive), then checks
 * the copy opens and has the same size. Skips a backup already copied. Never deletes.
 */
export function copyOffsite(backupDir: string, offsiteDir: string, copy: BackupCopy = 'live'): { folder: string; copied: boolean } {
  const newest = listBackups(backupDir, copy)[0];
  if (!newest) throw new BackupError(`There is no ${copy} backup in ${backupDir} to copy.`);
  if (!existsSync(offsiteDir)) throw new BackupError(`The off-PC folder ${offsiteDir} does not exist (is Google Drive for desktop installed and signed in?).`);
  const target = path.join(offsiteDir, path.basename(newest.folder));
  if (existsSync(path.join(target, MANIFEST_FILE))) return { folder: target, copied: false };
  cpSync(newest.folder, target, { recursive: true });
  const db = path.join(target, DATABASE_FILE);
  verifyBackupFile(db);
  if (statSync(db).size !== statSync(path.join(newest.folder, DATABASE_FILE)).size) throw new BackupError(`The copy in ${target} has a different size from the backup.`);
  return { folder: target, copied: true };
}

// ---- Backup protection (scripts/windows/seal-backups.ps1 writes BACKUP_DIR/protection.json) ----

export interface Protection {
  /** When the hourly task last ran. */
  at: string;
  sealed: string[];
  pruned: string[];
  errors: string[];
}
export const PROTECTION_FILE = 'protection.json';

/** The last result of the backup protection task, or undefined if it never ran. */
export function readProtection(backupDir: string | undefined): Protection | undefined {
  if (!backupDir) return undefined;
  try {
    const raw = JSON.parse(readFileSync(path.join(backupDir, PROTECTION_FILE), 'utf8').replace(/^\uFEFF/, '')) as Partial<Protection>;
    if (typeof raw.at !== 'string') return undefined;
    // PowerShell writes a one-item list as a plain value, and an empty one as null.
    const list = (v: unknown) => (Array.isArray(v) ? v.map(String) : v === undefined || v === null ? [] : [String(v)]);
    return { at: raw.at, sealed: list(raw.sealed), pruned: list(raw.pruned), errors: list(raw.errors) };
  } catch {
    return undefined;
  }
}

// ---- Scheduled jobs: their last results, for the Health page (DATA_DIR/service/jobs.json) ----

export interface JobResult {
  /** When it last ran. */
  at: string;
  ok: boolean;
  /** Plain words: what happened, or what went wrong. */
  note: string;
}
export interface JobResults {
  nightly?: JobResult;
  offsite?: JobResult;
  restoreTest?: JobResult;
}

export const jobsFile = (dataDir: string) => path.join(dataDir, 'service', 'jobs.json');

export function readJobs(dataDir: string): JobResults {
  try {
    return JSON.parse(readFileSync(jobsFile(dataDir), 'utf8')) as JobResults;
  } catch {
    return {};
  }
}

export function recordJob(dataDir: string, job: keyof JobResults, result: JobResult): void {
  const jobs = readJobs(dataDir);
  jobs[job] = result;
  mkdirSync(path.dirname(jobsFile(dataDir)), { recursive: true });
  writeFileSync(jobsFile(dataDir), `${JSON.stringify(jobs, null, 2)}\n`);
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

