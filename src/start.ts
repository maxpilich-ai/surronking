// Starts the built site. Run by `npm start`, which first loads the settings
// file with Node's --env-file. Checks every setting BEFORE the server starts,
// so a wrong setting stops it with a clear message instead of failing later.
import { existsSync, mkdirSync } from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { ConfigError, assertDataDirOutside, loadConfig } from './lib/config.ts';

const projectRoot = path.resolve(import.meta.dirname, '..');
const serverEntry = path.join(projectRoot, 'dist', 'server', 'entry.mjs');

try {
  const config = loadConfig();
  assertDataDirOutside(config.dataDir, projectRoot);
  mkdirSync(config.dataDir, { recursive: true });
  if (!existsSync(serverEntry)) {
    console.error('surronking: cannot start.\n  - The site is not built yet. Run "npm run build" first.');
    process.exit(1);
  }
  console.log(
    `surronking: starting at http://${config.host}:${config.port}  data: ${config.dataDir}  mail: ${config.mailMode}`,
  );
} catch (error) {
  if (error instanceof ConfigError) {
    console.error(`surronking: cannot start.\n${error.message}`);
    process.exit(1);
  }
  throw error;
}

await import(pathToFileURL(serverEntry).href);
