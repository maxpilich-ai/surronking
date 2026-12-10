// npm run backup -- <name>            back up the LIVE copy's data (before each release; kept forever)
// npm run backup -- --nightly         the 3 AM backup (the live service runs it); then deletes
//                                     nightly backups older than 14 days, and nothing else
// npm run backup -- <name> --stage    back up the stage copy's data (for practice)
//
// Uses SQLite's online backup, so the site can keep running. The copy goes to
// BACKUP_DIR (set in .env.live) and is checked before this says OK: SQLite's page
// check, the same row counts as the data folder, two files, size above zero.
// Only reads the copy's data.
import path from 'node:path';
import { BackupError, NIGHTLY_KEEP_DAYS, makeBackup, pruneNightly } from '../src/lib/backup.ts';
import { backupFolder, copySettings, fail } from './copies.ts';

const args = process.argv.slice(2);
const copy = args.includes('--stage') ? 'stage' : 'live';
const nightly = args.includes('--nightly');
const name = args.find((a) => !a.startsWith('--'));
const known = ['--stage', '--nightly'];
if ((!name && !nightly) || (nightly && (name || copy === 'stage')) || args.some((a) => a.startsWith('--') && !known.includes(a))) {
  fail('usage: npm run backup -- <name> [--stage]   or   npm run backup -- --nightly   (name: lowercase letters, digits and dashes, like buyer-tracking)');
}

const { config } = copySettings(copy);
const backupDir = backupFolder();
try {
  const { folder, manifest } = await makeBackup({ copy, name: name ?? 'nightly', nightly, dataDir: config.dataDir, backupDir });
  const counts = Object.entries(manifest.counts).map(([table, n]) => `${table} ${n}`).join(', ');
  console.log(`\nOK: the ${copy} copy's data is backed up and checked${nightly ? ' (nightly)' : ''}.`);
  console.log(`  Folder:   ${folder}`);
  console.log(`  Size:     ${(manifest.bytes / 1024).toFixed(0)} KB in 2 files (surronking.db, backup.json)`);
  console.log(`  Version:  ${manifest.schemaVersion}`);
  console.log(`  Counts:   ${counts}`);
  console.log(`  Checked:  SQLite's page check is ok, and the counts match the data folder.`);
  if (nightly) {
    const removed = pruneNightly(backupDir);
    console.log(`  Removed:  ${removed.length ? removed.map((f) => path.basename(f)).join(', ') : 'none'} (nightly backups older than ${NIGHTLY_KEEP_DAYS} days)`);
  }
} catch (error) {
  if (error instanceof BackupError) fail(error.message);
  throw error;
}
