// Shared by the Module 12 commands (stage, backup, restore, live-check): reads one
// copy's settings file WITHOUT loading it into this process's environment, and
// tells whether a copy's server is answering on its port.
import { readFileSync } from 'node:fs';
import net from 'node:net';
import path from 'node:path';
import { parseEnv } from 'node:util';
import { type Config, ConfigError, loadConfig } from '../src/lib/config.ts';

export const root = path.resolve(import.meta.dirname, '..');
export type CopyName = 'live' | 'stage' | 'dev';

/** The settings in .env.<copy>, checked by loadConfig. Exits with a clear message if they are wrong. */
export function copySettings(copy: CopyName): { settings: Record<string, string>; config: Config } {
  const file = path.join(root, `.env.${copy}`);
  let settings: Record<string, string>;
  try {
    settings = parseEnv(readFileSync(file, 'utf8')) as Record<string, string>;
  } catch (error) {
    fail(`cannot read ${file}: ${(error as Error).message}`);
  }
  try {
    const config = loadConfig(settings);
    if (config.siteCopy !== copy) fail(`${file} says SITE_COPY=${config.siteCopy}, expected ${copy}.`);
    return { settings, config };
  } catch (error) {
    if (error instanceof ConfigError) fail(`${file} has problems:\n${error.message}`);
    throw error;
  }
}

/** The backups folder (BACKUP_DIR in .env.live; one folder for every copy's backups). */
export function backupFolder(): string {
  const { config } = copySettings('live');
  if (!config.backupDir) fail('BACKUP_DIR is not set in .env.live (for example BACKUP_DIR=C:\SiteData\surronking\backups).');
  return config.backupDir;
}

/** True if something accepts connections on host:port (a server is running there). */
export function isAnswering(host: string, port: number): Promise<boolean> {
  return new Promise((resolve) => {
    const socket = net.connect({ host, port });
    socket.setTimeout(2000);
    socket.once('connect', () => { socket.destroy(); resolve(true); });
    socket.once('timeout', () => { socket.destroy(); resolve(false); });
    socket.once('error', () => resolve(false));
  });
}

export function fail(message: string): never {
  console.error(`\nFAILED: ${message}`);
  process.exit(1);
}
