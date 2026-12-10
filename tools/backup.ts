// npm run backup -- <name>            back up the LIVE copy's data (before each release)
// npm run backup -- <name> --stage    back up the stage copy's data (for practice)
//
// Uses SQLite's online backup, so the site can keep running. The copy goes to
// BACKUP_DIR (set in .env.live) as pre-deploy-<date>-<time>-<name> (stage-... for
// stage), and is checked before this says OK: SQLite's page check, the same row
// counts as the data folder, two files, size above zero. Only reads the copy's
// data; never deletes anything.
import { BackupError, makeBackup } from '../src/lib/backup.ts';
import { backupFolder, copySettings, fail } from './copies.ts';

const args = process.argv.slice(2);
const copy = args.includes('--stage') ? 'stage' : 'live';
const name = args.find((a) => !a.startsWith('--'));
if (!name || args.some((a) => a.startsWith('--') && a !== '--stage')) {
  fail('usage: npm run backup -- <name> [--stage]   (name: lowercase letters, digits and dashes, like buyer-tracking)');
}

const { config } = copySettings(copy);
const backupDir = backupFolder();
try {
  const { folder, manifest } = await makeBackup({ copy, name, dataDir: config.dataDir, backupDir });
  const counts = Object.entries(manifest.counts).map(([table, n]) => `${table} ${n}`).join(', ');
  console.log(`\nOK: the ${copy} copy's data is backed up and checked.`);
  console.log(`  Folder:   ${folder}`);
  console.log(`  Size:     ${(manifest.bytes / 1024).toFixed(0)} KB in 2 files (surronking.db, backup.json)`);
  console.log(`  Version:  ${manifest.schemaVersion}`);
  console.log(`  Counts:   ${counts}`);
  console.log(`  Checked:  SQLite's page check is ok, and the counts match the data folder.`);
} catch (error) {
  if (error instanceof BackupError) fail(error.message);
  throw error;
}
