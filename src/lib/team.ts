// What the team pages read (Module 11 step 2): the order lists, the mail log,
// the health checks, and how times and email addresses are shown. Pages under
// src/pages/team/ only show what these return.
import type { DatabaseSync } from 'node:sqlite';
import { checkDatabase } from './db.ts';
import type { Order } from './orders.ts';
import type { JobResults, VaultStatus } from './backup.ts';
import { SLOW_MS, dayOf, daysBefore, totals } from './visits.ts';

/** The owner's time zone (Minnesota, policies.ts business.state): every time on the team pages. */
export const TEAM_TIME_ZONE = 'America/Chicago';
const stamp = new Intl.DateTimeFormat('en-US', {
  timeZone: TEAM_TIME_ZONE, month: 'short', day: 'numeric', year: 'numeric', hour: 'numeric', minute: '2-digit', timeZoneName: 'short',
});
/** "Dec 9, 2026, 6:07 PM CST" in the owner's time zone. */
export const teamTime = (iso: string | null | undefined): string => (iso ? stamp.format(new Date(iso)) : '');

/** "ma…@gmail.com": enough to recognise, not enough for someone looking over a shoulder. */
export function maskEmail(email: string | null | undefined): string {
  if (!email) return '(no email)';
  const at = email.lastIndexOf('@');
  if (at < 1) return '…';
  return `${email.slice(0, Math.min(2, at))}…${email.slice(at)}`;
}

/** Paid orders, newest first. */
export function paidOrders(db: DatabaseSync, limit = 200): Order[] {
  return db.prepare("SELECT * FROM orders WHERE status = 'paid' ORDER BY paid_at DESC, created_at DESC LIMIT ?")
    .all(limit).map((r) => ({ ...r }) as unknown as Order);
}

/** Checkouts that were started but never paid, in the last `days` days, newest first. */
export function unpaidOrders(db: DatabaseSync, days = 30, now = new Date(), limit = 100): Order[] {
  const since = new Date(now.getTime() - days * 86_400_000).toISOString().replace(/\.\d{3}Z$/, 'Z');
  return db.prepare("SELECT * FROM orders WHERE status != 'paid' AND created_at >= ? ORDER BY created_at DESC LIMIT ?")
    .all(since, limit).map((r) => ({ ...r }) as unknown as Order);
}

/** What the team did with one order, oldest first (action_log). */
export function orderHistory(db: DatabaseSync, id: string): { at: string; actor: string; action: string; detail: string | null }[] {
  return db.prepare("SELECT at, actor, action, detail FROM action_log WHERE detail = ? OR detail LIKE ? ORDER BY at, id")
    .all(id, `${id}:%`).map((r) => ({ ...r }) as { at: string; actor: string; action: string; detail: string | null });
}

export interface MailRow {
  id: number;
  sent_at: string;
  to_address: string;
  subject: string;
  mode: 'log' | 'send';
  ok: number;
  error: string | null;
  attempts: number;
}

/** The newest emails first; only failed ones if `failedOnly`. */
export function mailLog(db: DatabaseSync, failedOnly = false, limit = 200): MailRow[] {
  return db.prepare(`SELECT id, sent_at, to_address, subject, mode, ok, error, attempts FROM mail_log
                     ${failedOnly ? 'WHERE ok = 0' : ''} ORDER BY sent_at DESC, id DESC LIMIT ?`)
    .all(limit).map((r) => ({ ...r }) as unknown as MailRow);
}

// ---- Health ---------------------------------------------------------------------

export type Level = 'ok' | 'check' | 'problem';
export interface HealthLine {
  name: string;
  level: Level;
  text: string;
}
export const LEVEL_LABEL: Record<Level, string> = { ok: 'OK', check: 'Check', problem: 'Problem' };

/** Paid orders older than this, still not sent to the supplier, are flagged. */
export const SUPPLIER_DAYS = 2;

export interface HealthInfo {
  siteCopy: 'live' | 'stage' | 'dev';
  mailMode: 'log' | 'send';
  /** When this server process started. */
  startedAt: Date;
  /** Problems with the Stripe keys (variable names only), empty when fine. */
  stripeProblems: string[];
  /** Live copy: BACKUP_DIR and the newest backup in it (npm run backup). */
  backup?: { dir?: string; last?: { madeAt: string; name: string }; offsiteDir?: string; jobs?: JobResults; vaultDir?: string; vault?: VaultStatus | 'unreadable' };
  /** Free space on the drive that holds the data folder, in bytes (undefined if it couldn't be read). */
  freeBytes?: number;
}

/**
 * Free disk space: below DISK_CHECK_GB needs checking, below DISK_PROBLEM_GB is a problem
 * (pre-launch audit, 2026-12-10). A full disk stops orders being saved and backups being
 * made; the database and each backup are small, so these leave plenty of warning.
 */
export const DISK_CHECK_GB = 5;
export const DISK_PROBLEM_GB = 1;

/** A live backup older than this many days needs checking (owner, 2026-12-09). */
export const BACKUP_CHECK_DAYS = 7;
/**
 * The last good nightly backup is older than this: needs checking (one night missed),
 * and after NIGHTLY_PROBLEM_DAYS a problem (pre-launch audit, 2026-12-10: before, the line
 * stayed OK however old the last good one was, e.g. if the live service had stopped).
 */
export const NIGHTLY_CHECK_HOURS = 30;
export const NIGHTLY_PROBLEM_DAYS = 3;
/** The weekly off-PC copy needs checking after this many days without a good one. */
export const OFFSITE_CHECK_DAYS = 8;
/** The monthly restore test needs checking after this many days without a good one. */
export const RESTORE_TEST_CHECK_DAYS = 35;
/** The hourly vault task needs checking after this many hours without a run. */
export const VAULT_CHECK_HOURS = 3;

export function healthChecks(db: DatabaseSync, info: HealthInfo, now = new Date()): HealthLine[] {
  const lines: HealthLine[] = [];
  const iso = (d: Date) => d.toISOString().replace(/\.\d{3}Z$/, 'Z');
  const count = (sql: string, ...args: (string | number)[]) => (db.prepare(sql).get(...args) as { n: number }).n;

  try {
    checkDatabase(db);
    lines.push({ name: 'Database', level: 'ok', text: 'Reads and is at the right version.' });
  } catch (error) {
    lines.push({ name: 'Database', level: 'problem', text: (error as Error).message });
    return lines;
  }

  lines.push({ name: 'Site started', level: 'ok', text: teamTime(iso(info.startedAt)) });

  const failed = count("SELECT COUNT(*) AS n FROM mail_log WHERE ok = 0 AND sent_at >= ?", iso(new Date(now.getTime() - 7 * 86_400_000)));
  lines.push(failed
    ? { name: 'Emails', level: 'problem', text: `${failed} failed in the last 7 days. See the mail log.` }
    : { name: 'Emails', level: 'ok', text: 'None failed in the last 7 days.' });

  if (info.mailMode === 'log') {
    lines.push(info.siteCopy === 'live'
      ? { name: 'Email sending', level: 'check', text: 'Off: emails are only printed in the server window, not sent.' }
      : { name: 'Email sending', level: 'ok', text: `Off on the ${info.siteCopy} copy, as it should be: emails are only printed.` });
  } else {
    lines.push({ name: 'Email sending', level: 'ok', text: 'On.' });
  }

  const waiting = count(
    "SELECT COUNT(*) AS n FROM orders WHERE status = 'paid' AND progress IS NULL AND (outside_area IS NULL OR outside_area = 0) AND paid_at < ?",
    iso(new Date(now.getTime() - SUPPLIER_DAYS * 86_400_000)),
  );
  lines.push(waiting
    ? { name: 'Orders', level: 'check', text: `${waiting} paid order${waiting === 1 ? '' : 's'} not sent to the supplier after ${SUPPLIER_DAYS} days.` }
    : { name: 'Orders', level: 'ok', text: `No paid order waiting more than ${SUPPLIER_DAYS} days for the supplier.` });

  const outside = count("SELECT COUNT(*) AS n FROM orders WHERE status = 'paid' AND outside_area = 1 AND progress IS NOT 'cancelled'");
  if (outside) lines.push({ name: 'Outside the delivery area', level: 'problem', text: `${outside} paid order${outside === 1 ? '' : 's'} to cancel and refund in full.` });

  lines.push(info.stripeProblems.length
    ? { name: 'Checkout', level: info.siteCopy === 'live' ? 'check' : 'problem', text: `Stripe keys missing, so Buy shows the temporary page. ${info.stripeProblems.join(' ')}` }
    : { name: 'Checkout', level: 'ok', text: 'Stripe keys are set.' });

  // Requests and browser errors in the last 7 days (src/lib/visits.ts).
  const today = dayOf(now);
  const week = daysBefore(today, 6);
  const top = (m: Map<string, number>) => [...m].slice(0, 3).map(([k, v]) => `${k} (${v})`).join(', ');
  const failedReq = totals(db, 'failed', week, today);
  const failedN = [...failedReq.values()].reduce((a, b) => a + b, 0);
  lines.push(failedN
    ? { name: 'Failed requests', level: 'problem', text: `${failedN} in the last 7 days answered with a server error: ${top(failedReq)}.` }
    : { name: 'Failed requests', level: 'ok', text: 'None in the last 7 days.' });
  const slow = totals(db, 'slow', week, today);
  const slowN = [...slow.values()].reduce((a, b) => a + b, 0);
  lines.push(slowN
    ? { name: 'Slow answers', level: 'check', text: `${slowN} took over ${SLOW_MS / 1000} seconds in the last 7 days: ${top(slow)}.` }
    : { name: 'Slow answers', level: 'ok', text: `None over ${SLOW_MS / 1000} seconds in the last 7 days.` });
  const scriptErrors = totals(db, 'script-error', week, today);
  const scriptN = [...scriptErrors.values()].reduce((a, b) => a + b, 0);
  lines.push(scriptN
    ? { name: 'Browser errors', level: 'check', text: `${scriptN} page view${scriptN === 1 ? '' : 's'} had a script error in the last 7 days: ${top(scriptErrors)}.` }
    : { name: 'Browser errors', level: 'ok', text: 'No page had a script error in the last 7 days.' });

  if (info.freeBytes !== undefined) {
    const gb = info.freeBytes / 1024 ** 3;
    const shown = gb >= 10 ? Math.round(gb).toString() : gb.toFixed(1);
    lines.push(gb < DISK_PROBLEM_GB
      ? { name: 'Disk space', level: 'problem', text: `Only ${shown} GB free on the drive with the data folder. Orders and backups stop being saved when it is full: free some space.` }
      : gb < DISK_CHECK_GB
        ? { name: 'Disk space', level: 'check', text: `${shown} GB free on the drive with the data folder. Free some space soon.` }
        : { name: 'Disk space', level: 'ok', text: `${shown} GB free on the drive with the data folder.` });
  }

  const last = info.backup?.last;
  if (info.siteCopy !== 'live') {
    lines.push({ name: 'Backup', level: 'ok', text: `Backups are made of the live copy (npm run backup); this is the ${info.siteCopy} copy.` });
  } else if (!info.backup?.dir) {
    lines.push({ name: 'Backup', level: 'problem', text: 'BACKUP_DIR is not set in .env.live, so there is nowhere to put backups.' });
  } else if (!last) {
    lines.push({ name: 'Backup', level: 'problem', text: 'No backup yet. Run npm run backup -- <name> on the server PC.' });
  } else {
    const days = (now.getTime() - Date.parse(last.madeAt)) / 86_400_000;
    lines.push({
      name: 'Backup',
      level: days > BACKUP_CHECK_DAYS ? 'check' : 'ok',
      text: `Last one ${teamTime(last.madeAt)} ("${last.name}")${days > BACKUP_CHECK_DAYS ? `, more than ${BACKUP_CHECK_DAYS} days ago` : ''}.`,
    });
  }
  if (info.siteCopy === 'live') lines.push(...jobLines(info.backup ?? {}, now), vaultLine(info.backup ?? {}, now));
  return lines;
}

/** The 3 AM backup, the weekly off-PC copy and the monthly restore test (live service, Module 13). */
function jobLines(backup: NonNullable<HealthInfo['backup']>, now: Date): HealthLine[] {
  const jobs = backup.jobs ?? {};
  const days = (at: string) => (now.getTime() - Date.parse(at)) / 86_400_000;
  const lines: HealthLine[] = [];
  if (jobs.nightly && !jobs.nightly.ok) {
    lines.push({ name: 'Nightly backup', level: 'problem', text: `The last one failed ${teamTime(jobs.nightly.at)}: ${jobs.nightly.note}` });
  } else {
    const age = jobs.nightly ? days(jobs.nightly.at) : 0;
    lines.push(!jobs.nightly
      ? { name: 'Nightly backup', level: 'check', text: 'None yet: the live service makes one every night from 3 AM.' }
      : age > NIGHTLY_PROBLEM_DAYS
        ? { name: 'Nightly backup', level: 'problem', text: `Last one ${teamTime(jobs.nightly.at)}, more than ${NIGHTLY_PROBLEM_DAYS} days ago: is the live service running? (npm run live -- status)` }
        : age * 24 > NIGHTLY_CHECK_HOURS
          ? { name: 'Nightly backup', level: 'check', text: `Last one ${teamTime(jobs.nightly.at)}: last night's is missing. Is the live service running? (npm run live -- status)` }
          : { name: 'Nightly backup', level: 'ok', text: `Last one ${teamTime(jobs.nightly.at)}. Nightly backups are kept 14 days, release backups forever.` });
  }
  const off = jobs.offsite;
  if (!backup.offsiteDir) {
    lines.push({ name: 'Off-PC copy', level: 'check', text: 'Not set up yet: install Google Drive for desktop, then set OFFSITE_DIR in .env.live.' });
  } else if (!off || off.note.startsWith('not set up')) {
    lines.push({ name: 'Off-PC copy', level: 'check', text: 'None yet: the live service copies the newest backup weekly, after the 3 AM backup.' });
  } else if (!off.ok) {
    lines.push({ name: 'Off-PC copy', level: 'problem', text: `The last try failed ${teamTime(off.at)}: ${off.note}` });
  } else {
    lines.push({ name: 'Off-PC copy', level: days(off.at) > OFFSITE_CHECK_DAYS ? 'check' : 'ok', text: `Last one ${teamTime(off.at)}.` });
  }
  const test = jobs.restoreTest;
  if (!test) {
    lines.push({ name: 'Restore test', level: 'check', text: 'Not run yet: the live service runs one after the next 3 AM backup, then monthly.' });
  } else if (!test.ok) {
    lines.push({ name: 'Restore test', level: 'problem', text: `The last one failed ${teamTime(test.at)}: ${test.note}` });
  } else {
    lines.push({ name: 'Restore test', level: days(test.at) > RESTORE_TEST_CHECK_DAYS ? 'check' : 'ok', text: `Last one passed ${teamTime(test.at)}: the newest backup restored and the site opened on it.` });
  }
  return lines;
}

/** The backup vault: copies the site's own account can't change (scripts/windows/backup-vault.ps1). */
function vaultLine(backup: NonNullable<HealthInfo['backup']>, now: Date): HealthLine {
  const name = 'Backup vault';
  if (!backup.vaultDir) return { name, level: 'check', text: 'Not set up yet: run scripts\\windows\\install-backup-vault.ps1 as administrator, then set VAULT_DIR in .env.live.' };
  const v = backup.vault;
  if (!v || v === 'unreadable') return { name, level: 'problem', text: "Its status can't be read. Is the task surronking-backup-vault set up and running?" };
  if (v.errors.length) return { name, level: 'problem', text: `The last run (${teamTime(v.at)}) had a problem: ${v.errors[0]}` };
  const hours = (now.getTime() - Date.parse(v.at)) / 3_600_000;
  if (hours > VAULT_CHECK_HOURS) return { name, level: 'check', text: `Last run ${teamTime(v.at)}, more than ${VAULT_CHECK_HOURS} hours ago. Is the task surronking-backup-vault running?` };
  const last = backup.last?.madeAt;
  if (last && (!v.newest || Date.parse(last) > Date.parse(v.newest)) && now.getTime() - Date.parse(last) > VAULT_CHECK_HOURS * 3_600_000) {
    return { name, level: 'check', text: `The newest backup (${teamTime(last)}) is not in the vault yet.${v.skipped.length ? ` Skipped: ${v.skipped[0]}` : ''}` };
  }
  return { name, level: 'ok', text: `${v.copies} copies, newest ${v.newest ? teamTime(v.newest) : 'none'}. The site's account can't change or delete them.` };
}
