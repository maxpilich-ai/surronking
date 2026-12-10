// npm run restore -- <backup folder name> --stage    put a backup back into the stage copy
// npm run restore -- <backup folder name> --live     the same for the LIVE copy (owner's yes first)
//
// The copy's server must be stopped first (this refuses while its port answers).
// The current data is MOVED into BACKUP_DIR\replaced-<date>-<copy> (nothing is
// deleted), then the backup's database is copied in. Start the copy again after.
import { existsSync } from 'node:fs';
import path from 'node:path';
import { BackupError, restoreBackup } from '../src/lib/backup.ts';
import { backupFolder, copySettings, fail, isAnswering } from './copies.ts';

const args = process.argv.slice(2);
const copy = args.includes('--live') ? 'live' : args.includes('--stage') ? 'stage' : undefined;
const name = args.find((a) => !a.startsWith('--'));
if (!copy || !name || (args.includes('--live') && args.includes('--stage'))) {
  fail('usage: npm run restore -- <backup folder name> --stage|--live   (say which copy; there is no default)');
}

const { config } = copySettings(copy);
const backupDir = backupFolder();
const folder = path.join(backupDir, path.basename(name));
if (!existsSync(folder)) fail(`there is no backup folder ${folder}.`);
if (await isAnswering(config.host, config.port)) {
  fail(`the ${copy} copy is still running on port ${config.port}. Stop it first, then run this again.`);
}
try {
  const { replacedFolder, counts } = restoreBackup({ backupFolder: folder, dataDir: config.dataDir, backupDir, copy });
  console.log(`\nOK: ${path.basename(folder)} is back in the ${copy} copy's data folder (${config.dataDir}).`);
  console.log(`  Counts now:      ${Object.entries(counts).map(([t, n]) => `${t} ${n}`).join(', ')}`);
  console.log(`  Replaced data:   moved to ${replacedFolder} (nothing deleted)`);
  console.log(`  Next:            start the ${copy} copy again.`);
} catch (error) {
  if (error instanceof BackupError) fail(error.message);
  throw error;
}
