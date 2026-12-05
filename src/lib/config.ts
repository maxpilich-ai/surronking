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
}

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

  if (problems.length > 0) {
    throw new ConfigError(
      problems.map((p) => `  - ${p}`).join('\n') +
        '\n  Put these settings in the .env file for this copy (see .env.example).',
    );
  }

  return { siteCopy: siteCopyText as SiteCopy, host, port, dataDir, siteUrl, mailMode: mailModeText as MailMode };
}

// The data folder must live outside the project, so data can never end up in git.
export function assertDataDirOutside(dataDir: string, projectRoot: string): void {
  const relative = path.relative(projectRoot, path.resolve(dataDir));
  const inside = relative === '' || (!relative.startsWith('..') && !path.isAbsolute(relative));
  if (inside) {
    throw new ConfigError(
      `  - DATA_DIR (${dataDir}) is inside the project folder. Point it at a folder outside, like C:\\SiteData\\surronking\\live.`,
    );
  }
}
