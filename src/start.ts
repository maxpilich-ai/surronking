// Starts the built site. Run by `npm start`, which first loads the settings
// file with Node's --env-file. Checks every setting and the database BEFORE
// the server starts, so a problem stops it with a clear message instead of
// failing later.
import { existsSync } from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { ConfigError, assertDataDirOutside, loadConfig } from './lib/config.ts';
import { DATABASE_FILE, DatabaseError, openDatabase, pruneMailLog, schemaVersion } from './lib/db.ts';
import { retention } from './data/policies.ts';
import { pruneMessages } from './lib/messages.ts';
import { pruneCounts } from './lib/visits.ts';

const projectRoot = path.resolve(import.meta.dirname, '..');
// Which build to run: dist (npm run build, the live copy) or dist-stage
// (npm run stage builds its own, so it never touches the live copy's files).
const BUILDS = ['dist', 'dist-stage'];
const buildArg = process.argv.indexOf('--build');
const buildDir = buildArg === -1 ? 'dist' : process.argv[buildArg + 1] ?? '';
if (!BUILDS.includes(buildDir)) {
  console.error(`surronking: cannot start.\n  - --build must be one of: ${BUILDS.join(', ')} (got "${buildDir}").`);
  process.exit(1);
}
const serverEntry = path.join(projectRoot, buildDir, 'server', 'entry.mjs');

try {
  const config = loadConfig();
  assertDataDirOutside(config.dataDir, projectRoot);
  if (!existsSync(serverEntry)) {
    console.error(`surronking: cannot start.\n  - The site is not built yet (no ${buildDir} folder). Run "npm run build" (or "npm run stage") first.`);
    process.exit(1);
  }
  // Create or upgrade the database now, then close: the site opens its own.
  const db = openDatabase(config.dataDir);
  const version = schemaVersion(db);
  const pruned = pruneMailLog(db, retention.messageYears);
  const prunedMessages = pruneMessages(db, retention.messageYears);
  pruneCounts(db, retention.visitYears);
  db.close();
  console.log(
    `surronking: starting the ${config.siteCopy.toUpperCase()} copy at http://${config.host}:${config.port}  mail: ${config.mailMode}\n` +
      `surronking: database ${path.join(config.dataDir, DATABASE_FILE)} (version ${version})` +
      `, email log: ${pruned} entr${pruned === 1 ? 'y' : 'ies'} and ${prunedMessages} message${prunedMessages === 1 ? '' : 's'} older than ${retention.messageYears} years removed`,
  );
  // Keep removing old email-log entries and messages once a day while the site runs.
  const dataDir = config.dataDir;
  setInterval(() => {
    try {
      const daily = openDatabase(dataDir);
      const n = pruneMailLog(daily, retention.messageYears);
      const m = pruneMessages(daily, retention.messageYears);
      pruneCounts(daily, retention.visitYears);
      daily.close();
      if (n || m) console.log(`surronking: ${n} email-log entr${n === 1 ? 'y' : 'ies'} and ${m} message${m === 1 ? '' : 's'} older than ${retention.messageYears} years removed`);
    } catch (error) {
      console.error(`surronking: could not prune the email log or messages: ${(error as Error).message}`);
    }
  }, 24 * 60 * 60 * 1000).unref();
} catch (error) {
  if (error instanceof ConfigError) {
    console.error(`surronking: cannot start.\n${error.message}`);
    process.exit(1);
  }
  if (error instanceof DatabaseError) {
    console.error(`surronking: cannot start.\n  - ${error.message}`);
    process.exit(1);
  }
  throw error;
}

await import(pathToFileURL(serverEntry).href);
