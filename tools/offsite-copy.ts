// npm run offsite-copy                 copy the newest LIVE backup to OFFSITE_DIR (weekly, by the live service)
// npm run offsite-copy -- --stage --to <folder>   practise with the newest stage backup
//
// OFFSITE_DIR (in .env.live) is a folder that a cloud drive syncs off this PC:
// Google Drive for desktop in "Mirror files" mode, for example
// C:\Users\Max\My Drive\surronking-backups. Copies the backup folder, checks the
// copy opens and has the same size, and never deletes anything. Prints
// "not set up" (and exits 2) while OFFSITE_DIR is not set.
import path from 'node:path';
import { BackupError, copyOffsite } from '../src/lib/backup.ts';
import { backupFolder, copySettings, fail } from './copies.ts';

const args = process.argv.slice(2);
const copy = args.includes('--stage') ? 'stage' : 'live';
const toIndex = args.indexOf('--to');
const to = toIndex === -1 ? undefined : args[toIndex + 1];
if (copy === 'stage' && !to) fail('usage: npm run offsite-copy -- --stage --to <folder>   (practice: give the folder)');

const offsiteDir = to ? path.resolve(to) : copySettings('live').config.offsiteDir;
if (!offsiteDir) {
  console.log('Off-PC copy: not set up yet (OFFSITE_DIR is not set in .env.live).');
  process.exit(2);
}
try {
  const { folder, copied } = copyOffsite(backupFolder(), offsiteDir, copy);
  console.log(copied ? `OK: copied and checked: ${folder}` : `OK: already there: ${folder}`);
} catch (error) {
  if (error instanceof BackupError) fail(error.message);
  throw error;
}
