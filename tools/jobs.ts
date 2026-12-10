// When the live service runs its scheduled jobs (Module 13). Checked every minute:
//   nightly      every day from 3 AM Chicago time (catches up later if the PC was off);
//                a failed try is retried an hour later
//   offsite      after a good nightly backup, when the last good copy is 7+ days old
//                (or never made); tried at most once a day while it fails or is not set up
//   restoreTest  after a good nightly backup, when the last good test is 28+ days old;
//                tried at most once a day while it fails
// One job at a time, in this order.
import type { JobResults } from '../src/lib/backup.ts';

export type JobName = 'nightly' | 'offsite' | 'restoreTest';
export const NIGHTLY_HOUR = 3;
export const OFFSITE_EVERY_DAYS = 7;
export const RESTORE_TEST_EVERY_DAYS = 28;

/** Day ("2026-12-10") and hour (0 to 23) in the team's time zone. */
export function chicago(date: Date): { day: string; hour: number } {
  const p = Object.fromEntries(
    new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Chicago', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', hourCycle: 'h23' })
      .formatToParts(date).map((x) => [x.type, x.value]),
  );
  return { day: `${p.year}-${p.month}-${p.day}`, hour: Number(p.hour) };
}

const daysSince = (at: string, now: Date) => (now.getTime() - Date.parse(at)) / 86_400_000;

export function dueJobs(jobs: JobResults, now: Date): JobName[] {
  const { day, hour } = chicago(now);
  if (hour < NIGHTLY_HOUR) return [];
  const due: JobName[] = [];
  const nightly = jobs.nightly;
  const nightlyDoneToday = nightly?.ok && chicago(new Date(nightly.at)).day === day;
  if (!nightlyDoneToday) {
    const triedRecently = nightly && !nightly.ok && now.getTime() - Date.parse(nightly.at) < 3_600_000;
    if (!triedRecently) due.push('nightly');
    return due; // the others wait for a good nightly backup today
  }
  const triedToday = (job: { at: string } | undefined) => job !== undefined && chicago(new Date(job.at)).day === day;
  const offsite = jobs.offsite;
  if (!(offsite?.ok && daysSince(offsite.at, now) < OFFSITE_EVERY_DAYS) && !(offsite && !offsite.ok && triedToday(offsite))) due.push('offsite');
  const test = jobs.restoreTest;
  if (!(test?.ok && daysSince(test.at, now) < RESTORE_TEST_EVERY_DAYS) && !(test && !test.ok && triedToday(test))) due.push('restoreTest');
  return due;
}

/** The command for each job (run from the project folder with Node). */
export const JOB_COMMAND: Record<JobName, string[]> = {
  nightly: ['tools/backup.ts', '--nightly'],
  offsite: ['tools/offsite-copy.ts'],
  restoreTest: ['tools/restore-test.ts'],
};
