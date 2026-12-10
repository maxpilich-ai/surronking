// Reads and checks every setting the app needs. Settings come only from
// environment variables. Secrets (Stripe, Maton, Cloudflare) are NOT read here
// and never go in a settings file: see CLAUDE.md.
import path from 'node:path';

export type MailMode = 'log' | 'send';

/** Which copy of the site this is. Only "live" may send real email. */
export type SiteCopy = 'live' | 'stage' | 'dev';
const siteCopies: readonly string[] = ['live', 'stage', 'dev'];

export interface Config {
  siteCopy: SiteCopy;
  host: string;
  port: number;
  dataDir: string;
  siteUrl: string;
  mailMode: MailMode;
  /** Host names the server answers for; any other name is refused. */
  allowedHosts: string[];
  /** Trust Cloudflare's headers on requests from this machine (the tunnel). Live only. */
  behindCloudflare: boolean;
  /** Where `npm run backup` puts copies of the live data (live copy only; Module 12). */
  backupDir?: string;
  /** A folder a cloud drive syncs off this PC; the weekly backup copy goes there (live only; Module 13). */
  offsiteDir?: string;
  /** Live only: the backup vault (install-backup-vault.ps1); the Health page reads its status. */
  vaultDir?: string;
}

/** Used when ALLOWED_HOSTS is not set: this computer only. */
export const DEFAULT_ALLOWED_HOSTS = ['localhost', '127.0.0.1'];

export class ConfigError extends Error {}

type Env = Record<string, string | undefined>;

export function loadConfig(env: Env = process.env): Config {
  const problems: string[] = [];
  const read = (name: string): string => {
    const value = env[name]?.trim() ?? '';
    if (!value) problems.push(`${name} is not set.`);
    return value;
  };

  const siteCopyText = read('SITE_COPY');
  if (siteCopyText && !siteCopies.includes(siteCopyText)) {
    problems.push(`SITE_COPY must be "live", "stage" or "dev" (got "${siteCopyText}").`);
  }

  const host = read('HOST');

  const portText = read('PORT');
  const port = Number(portText);
  if (portText && !(Number.isInteger(port) && port >= 1 && port <= 65535)) {
    problems.push(`PORT must be a whole number from 1 to 65535 (got "${portText}").`);
  }

  const dataDir = read('DATA_DIR');
  if (dataDir && !path.isAbsolute(dataDir)) {
    problems.push(`DATA_DIR must be a full path, like C:\\SiteData\\surronking\\live or /var/lib/surronking/live (got "${dataDir}").`);
  }

  let siteUrl = read('SITE_URL');
  if (siteUrl) {
    try {
      const url = new URL(siteUrl);
      if (url.protocol !== 'http:' && url.protocol !== 'https:') throw new Error();
      siteUrl = url.origin;
    } catch {
      problems.push(`SITE_URL must be a web address starting with http:// or https:// (got "${siteUrl}").`);
    }
  }

  const mailModeText = read('MAIL_MODE');
  if (mailModeText && mailModeText !== 'log' && mailModeText !== 'send') {
    problems.push(`MAIL_MODE must be "log" or "send" (got "${mailModeText}").`);
  }
  // Safety net: a stage or dev copy must never email real people.
  if (mailModeText === 'send' && siteCopies.includes(siteCopyText) && siteCopyText !== 'live') {
    problems.push(`MAIL_MODE=send is only allowed when SITE_COPY=live (this copy is "${siteCopyText}"). Use MAIL_MODE=log.`);
  }

  // Optional: the host names this copy answers for, separated by commas.
  const hostsText = env.ALLOWED_HOSTS?.trim() ?? '';
  const allowedHosts = hostsText ? hostsText.split(',').map((h) => h.trim().toLowerCase()).filter(Boolean) : DEFAULT_ALLOWED_HOSTS;
  for (const h of allowedHosts) {
    if (!/^[a-z0-9]([a-z0-9-]*[a-z0-9])?(\.[a-z0-9]([a-z0-9-]*[a-z0-9])?)*$/.test(h)) {
      problems.push(`ALLOWED_HOSTS must be host names separated by commas, like surronking.com,localhost (got "${h}").`);
    }
  }

  // Optional: 1 = behind the Cloudflare Tunnel, 0 or unset = not.
  const behindText = env.BEHIND_CLOUDFLARE?.trim() ?? '';
  if (behindText && behindText !== '0' && behindText !== '1') {
    problems.push(`BEHIND_CLOUDFLARE must be 1 or 0 (got "${behindText}").`);
  }
  const behindCloudflare = behindText === '1';
  // The tunnel only reaches the live copy; stage and dev never trust Cloudflare's headers.
  if (behindCloudflare && siteCopies.includes(siteCopyText) && siteCopyText !== 'live') {
    problems.push(`BEHIND_CLOUDFLARE=1 is only allowed when SITE_COPY=live (this copy is "${siteCopyText}").`);
  }

  // Optional: the backups folder. A full path, outside the data folder.
  const backupDir = env.BACKUP_DIR?.trim() || undefined;
  if (backupDir && !path.isAbsolute(backupDir)) {
    problems.push(`BACKUP_DIR must be a full path, like C:\\SiteData\\surronking\\backups (got "${backupDir}").`);
  } else if (backupDir && dataDir && path.isAbsolute(dataDir) && isInside(backupDir, dataDir)) {
    problems.push(`BACKUP_DIR (${backupDir}) must not be inside DATA_DIR (${dataDir}).`);
  }

  // Optional: the off-PC folder (for example the Google Drive for desktop folder). A full path.
  const offsiteDir = env.OFFSITE_DIR?.trim() || undefined;
  if (offsiteDir && !path.isAbsolute(offsiteDir)) {
    problems.push(`OFFSITE_DIR must be a full path, like C:\\Users\\Max\\My Drive\\surronking-backups (got "${offsiteDir}").`);
  } else if (offsiteDir && ((dataDir && path.isAbsolute(dataDir) && isInside(offsiteDir, dataDir)) || (backupDir && path.isAbsolute(backupDir) && isInside(offsiteDir, backupDir)))) {
    problems.push(`OFFSITE_DIR (${offsiteDir}) must be its own folder, not inside DATA_DIR or BACKUP_DIR.`);
  }

  // Optional: the backup vault (scripts/windows/install-backup-vault.ps1). The site only reads
  // its status file; the vault itself is closed to the site's account.
  const vaultDir = env.VAULT_DIR?.trim() || undefined;
  if (vaultDir && !path.isAbsolute(vaultDir)) {
    problems.push(`VAULT_DIR must be a full path, like C:\\SiteVault (got "${vaultDir}").`);
  } else if (vaultDir && ((dataDir && path.isAbsolute(dataDir) && isInside(vaultDir, dataDir)) || (backupDir && path.isAbsolute(backupDir) && isInside(vaultDir, backupDir)))) {
    problems.push(`VAULT_DIR (${vaultDir}) must be its own folder, not inside DATA_DIR or BACKUP_DIR.`);
  }

  if (problems.length > 0) {
    throw new ConfigError(
      problems.map((p) => `  - ${p}`).join('\n') +
        '\n  Put these settings in the .env file for this copy (see .env.example).',
    );
  }

  return { siteCopy: siteCopyText as SiteCopy, host, port, dataDir, siteUrl, mailMode: mailModeText as MailMode, allowedHosts, behindCloudflare, backupDir, offsiteDir, vaultDir };
}

/** True if `folder` is `parent` itself or anywhere inside it. */
export function isInside(folder: string, parent: string): boolean {
  const relative = path.relative(path.resolve(parent), path.resolve(folder));
  return relative === '' || (!relative.startsWith('..') && !path.isAbsolute(relative));
}

// The data folder must live outside the project, so data can never end up in git.
export function assertDataDirOutside(dataDir: string, projectRoot: string): void {
  if (isInside(dataDir, projectRoot)) {
    throw new ConfigError(
      `  - DATA_DIR (${dataDir}) is inside the project folder. Point it at a folder outside, like C:\\SiteData\\surronking\\live.`,
    );
  }
}
