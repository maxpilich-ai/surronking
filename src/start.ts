// Starts the built site. Run by `npm start`, which first loads the settings
// file with Node's --env-file. Checks every setting and the database BEFORE
// the server starts, so a problem stops it with a clear message instead of
// failing later.
import { existsSync } from 'node:fs';
import type { IncomingMessage, Server, ServerResponse } from 'node:http';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { ConfigError, assertDataDirOutside, loadConfig } from './lib/config.ts';
import { refusedMethod } from './lib/request-guard.ts';
import { DATABASE_FILE, DatabaseError, assertLiveDatabase, openDatabase, pruneMailLog, schemaVersion } from './lib/db.ts';
import { retention } from './data/policies.ts';
import { pruneMessages } from './lib/messages.ts';
import { pruneNotifyRequests } from './lib/notify.ts';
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
  // Live: refuse a missing database instead of starting on a new, empty one.
  assertLiveDatabase(config.siteCopy, config.dataDir, process.argv.slice(2));
  // Create or upgrade the database now, then close: the site opens its own.
  const db = openDatabase(config.dataDir);
  const version = schemaVersion(db);
  const pruned = pruneMailLog(db, retention.messageYears);
  const prunedMessages = pruneMessages(db, retention.messageYears);
  pruneCounts(db, retention.visitYears);
  pruneNotifyRequests(db, retention.notifyMonths);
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
      pruneNotifyRequests(daily, retention.notifyMonths);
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

// Start the server ourselves (not on import), so it can also stop cleanly.
process.env.ASTRO_NODE_AUTOSTART = 'disabled';
const entry = (await import(pathToFileURL(serverEntry).href)) as { startServer: () => { server: { server: Server }; done: Promise<unknown> } };
const started = entry.startServer();
const httpServer = started.server.server;
// Methods Astro can't take (TRACE and the like) are answered here, before the adapter,
// which would otherwise answer 500 and log a long error for each (request-guard.ts).
const astroHandlers = httpServer.listeners('request') as ((req: IncomingMessage, res: ServerResponse) => void)[];
httpServer.removeAllListeners('request');
httpServer.on('request', (req: IncomingMessage, res: ServerResponse) => {
  const refused = refusedMethod(req.method);
  if (refused) {
    res.writeHead(refused.status, refused.headers).end(refused.body);
    return;
  }
  for (const handler of astroHandlers) handler.call(httpServer, req, res);
});
started.done.catch((error: unknown) => {
  console.error(error);
  process.exit(1);
});

/** Seconds a clean stop waits for requests in progress before closing them anyway. */
const STOP_WAIT_SECONDS = 10;
let stopping = false;

/**
 * A clean stop: take no new requests, let the ones in progress finish (up to
 * STOP_WAIT_SECONDS), then exit. Asked for by Ctrl+C, by a stop signal, or by
 * the message "stop" from scripts/live-service.mjs (Module 13). Every save is a
 * committed SQLite transaction, so even a hard stop loses no saved data; this
 * also lets a buyer's request or a Stripe webhook in progress finish.
 */
function stopCleanly(reason: string): void {
  if (stopping) return;
  stopping = true;
  console.log(`surronking: stopping (${reason}): no new requests, waiting for the ones in progress`);
  const forced = setTimeout(() => {
    console.log(`surronking: still busy after ${STOP_WAIT_SECONDS} seconds, closing the remaining connections`);
    httpServer.closeAllConnections();
  }, STOP_WAIT_SECONDS * 1000);
  forced.unref();
  httpServer.close(() => {
    console.log('surronking: stopped cleanly');
    process.exit(0);
  });
  httpServer.closeIdleConnections();
}

process.on('SIGINT', () => stopCleanly('Ctrl+C'));
process.on('SIGTERM', () => stopCleanly('stop signal'));
process.on('message', (message) => {
  if (message === 'stop') stopCleanly('asked by the live service');
});
// Started by the live service and the service ended (or was ended): stop too,
// so no server is left behind holding the port.
process.on('disconnect', () => stopCleanly('the live service ended'));
