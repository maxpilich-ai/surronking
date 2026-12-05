// Starts the built site. Run by `npm start`, which first loads the settings
// file with Node's --env-file. Checks every setting and the database BEFORE
// the server starts, so a problem stops it with a clear message instead of
// failing later.
import { existsSync } from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { ConfigError, assertDataDirOutside, loadConfig } from './lib/config.ts';
import { DATABASE_FILE, DatabaseError, openDatabase, schemaVersion } from './lib/db.ts';

const projectRoot = path.resolve(import.meta.dirname, '..');
const serverEntry = path.join(projectRoot, 'dist', 'server', 'entry.mjs');

try {
  const config = loadConfig();
  assertDataDirOutside(config.dataDir, projectRoot);
  if (!existsSync(serverEntry)) {
    console.error('surronking: cannot start.\n  - The site is not built yet. Run "npm run build" first.');
    process.exit(1);
  }
  // Create or upgrade the database now, then close: the site opens its own.
  const db = openDatabase(config.dataDir);
  const version = schemaVersion(db);
  db.close();
  console.log(
    `surronking: starting the ${config.siteCopy.toUpperCase()} copy at http://${config.host}:${config.port}  mail: ${config.mailMode}\n` +
      `surronking: database ${path.join(config.dataDir, DATABASE_FILE)} (version ${version})`,
  );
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
