// When the live service runs its scheduled jobs (Module 13). Checked every minute:
//   nightly      every day from 3 AM Chicago time (catches up later if the PC was off);
//                a failed try is retried an hour later
//   offsite      after a good nightly backup, when the last good copy is 7+ days old
//                (or never made); tried at most once a day while it fails or is not set up
//   restoreTest  after a good nightly backup, when the last good test is 28+ days old;
//                tried at most once a day while it fails
// One job at a time, in this order. A job that runs longer than JOB_TIME_LIMIT_MINUTES
// is ended and recorded as failed, so one stuck job can't block every later one.
import { spawn } from 'node:child_process';
import { readdirSync, rmSync, statSync } from 'node:fs';
import path from 'node:path';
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

/**
 * A job that hasn't finished after this long is stuck (a normal one takes seconds:
 * the restore test about 10 s). It is ended and recorded as failed, and the next
 * one can run (pre-launch audit, 2026-12-10: a stuck job blocked all later jobs
 * until the service restarted).
 */
export const JOB_TIME_LIMIT_MINUTES = 30;

export interface JobRun {
  /** The exit code (1 if the job could not start or was ended). */
  code: number;
  /** Everything the job printed. */
  output: string;
  /** True if the job was ended for taking longer than the time limit. */
  timedOut: boolean;
}

/** Runs one job with Node and waits for it, ending it after timeLimitMs. */
export function runJob(args: string[], options: { cwd: string; env: NodeJS.ProcessEnv; timeLimitMs?: number; onOutput?: (chunk: string) => void }): Promise<JobRun> {
  const { timeLimitMs = JOB_TIME_LIMIT_MINUTES * 60_000 } = options;
  return new Promise((resolve) => {
    let output = '';
    let timedOut = false;
    let done = false;
    const child = spawn(process.execPath, args, { cwd: options.cwd, env: options.env, stdio: ['ignore', 'pipe', 'pipe'] });
    const save = (chunk: Buffer) => {
      const text = chunk.toString();
      output += text;
      options.onOutput?.(text);
    };
    child.stdout.on('data', save);
    child.stderr.on('data', save);
    const timer = setTimeout(() => {
      timedOut = true;
      child.kill();
    }, timeLimitMs);
    const finish = (code: number) => {
      if (done) return; // 'error' and 'exit' can both arrive
      done = true;
      clearTimeout(timer);
      resolve({ code: timedOut ? 1 : code, output, timedOut });
    };
    // 'close', not 'exit': it comes after the job's output is fully read, so its last line
    // ("OK: ..." or "FAILED: ...") is never lost from the note.
    child.on('close', (code) => finish(code ?? 1));
    child.on('error', (error) => {
      output += error.message;
      finish(1);
    });
  });
}

/** The line recorded for a job that was ended for taking too long. */
export function timedOutNote(limitMs = JOB_TIME_LIMIT_MINUTES * 60_000): string {
  const limit = limitMs >= 60_000 ? `${Math.round(limitMs / 60_000)} minutes` : `${Math.round(limitMs / 1000)} seconds`;
  return `FAILED: took longer than ${limit} and was stopped; it is tried again later`;
}

/** The restore test's temporary folders start with this (in the system's temp folder). */
export const RESTORE_TEST_PREFIX = 'surronking-restore-test-';

/**
 * Deletes restore-test folders left by a test that was ended part way (stuck, or the
 * PC stopped). Each holds a copy of the live data, so it shouldn't stay behind. Only
 * folders older than an hour: a test running now is never touched. Returns the names.
 */
export function removeLeftoverRestoreTests(tempDir: string, now = Date.now()): string[] {
  const removed: string[] = [];
  for (const name of readdirSync(tempDir)) {
    if (!name.startsWith(RESTORE_TEST_PREFIX)) continue;
    const folder = path.join(tempDir, name);
    try {
      if (!statSync(folder).isDirectory() || now - statSync(folder).mtimeMs < 3_600_000) continue;
      rmSync(folder, { recursive: true, force: true, maxRetries: 3, retryDelay: 300 });
      removed.push(name);
    } catch {
      // In use or already gone: try again next time.
    }
  }
  return removed;
}
