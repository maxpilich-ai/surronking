// The live service (Module 13): keeps the LIVE copy running.
//
// Started at boot by the system's scheduler (Windows: the "surronking-live" task,
// scripts/windows/install-live-task.ps1), under the owner's normal user, never as
// administrator. It:
//   - starts the live server (node --env-file=.env.live src/start.ts) and starts it
//     again if it stops unexpectedly (after 5 s, then up to 60 s between tries);
//   - writes one line to DATA_DIR\service\start-log.txt at every start and stop;
//   - saves what the server prints in DATA_DIR\service\logs\server-<day>.txt and
//     deletes those log files after 30 days;
//   - stops the server CLEANLY when asked (`npm run live -- stop`, `restart`):
//     it sends the server the message "stop" and the server finishes requests in
//     progress first (src/start.ts). Between stop and start it waits, so a release
//     can run `npm run build` while nothing is running;
//   - live copy only: runs the scheduled jobs (tools/jobs.ts): the 3 AM backup
//     (nightly ones kept 14 days), the weekly off-PC copy and the monthly restore
//     test, one at a time; results in DATA_DIR\service\jobs.json (Health page).
// Reads only names of key variables to report them (never their values).
//
// node scripts/live-service.mjs stage   runs the same service for the STAGE copy
// (dist-stage build, live keys removed), to practise and test it (rule 2).
import { execFileSync, spawn } from 'node:child_process';
import os from 'node:os';
import { existsSync, mkdirSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { parseEnv } from 'node:util';
import { LOG_KEEP_DAYS, REQUESTS, appendSafely, runningService, servicePaths, writeSafely } from '../tools/live-control.ts';
import { stageEnvironment } from '../tools/stage-env.ts';
import { JOB_COMMAND, dueJobs, runJob, timedOutNote } from '../tools/jobs.ts';
import { readJobs, recordJob } from '../src/lib/backup.ts';

const root = path.resolve(import.meta.dirname, '..');
const copy = process.argv[2] === 'stage' ? 'stage' : 'live';
const settings = parseEnv(readFileSync(path.join(root, `.env.${copy}`), 'utf8'));
if (settings.SITE_COPY !== copy || !settings.DATA_DIR) {
  console.error(`live-service: .env.${copy} must say SITE_COPY=${copy} and set DATA_DIR.`);
  process.exit(1);
}
// Live: this user's environment (with its keys) plus .env.live. Stage: keys removed (tools/stage-env.ts).
const serverArgs = copy === 'live' ? ['--env-file=.env.live', path.join('src', 'start.ts')] : [path.join('src', 'start.ts'), '--build', 'dist-stage'];
const serverEnv = copy === 'live' ? process.env : stageEnvironment(process.env, settings).env;
const dataDir = settings.DATA_DIR;
const paths = servicePaths(dataDir);
mkdirSync(paths.logs, { recursive: true });

const now = () => new Date().toISOString().replace(/\.\d{3}Z$/, 'Z');
// Times in the start log and log file names: the team's time zone, like the team pages.
const chicago = (date = new Date()) => {
  const p = Object.fromEntries(new Intl.DateTimeFormat('en-CA', {
    timeZone: 'America/Chicago', year: 'numeric', month: '2-digit', day: '2-digit',
    hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23', timeZoneName: 'short',
  }).formatToParts(date).map((x) => [x.type, x.value]));
  return { day: `${p.year}-${p.month}-${p.day}`, text: `${p.year}-${p.month}-${p.day} ${p.hour}:${p.minute}:${p.second} ${p.timeZoneName}` };
};
// Log and status writes never throw (appendSafely, writeSafely): a full disk or a locked
// file costs a line, never the site.
const startLog = (line) => appendSafely(paths.startLog, `${chicago().text}  ${line}\n`);

// Only one service at a time.
const other = runningService(dataDir);
if (other && other !== process.pid) {
  startLog(`service not started: another one is already running (process ${other})`);
  process.exit(0);
}
writeFileSync(paths.lock, String(process.pid));

let server;
let wanted = 'running'; // what the owner asked for: running or stopped
let retryDelay = 5;
let retryTimer;
let startedAt = 0;

function setStatus(state, note) {
  writeSafely(paths.status, `${JSON.stringify({ state, pid: server?.pid, servicePid: process.pid, since: now(), note }, null, 2)}\n`);
}

function logFile() {
  return path.join(paths.logs, `server-${chicago().day}.txt`);
}

function removeOldLogs() {
  const cutoff = Date.now() - LOG_KEEP_DAYS * 86_400_000;
  try {
    for (const name of readdirSync(paths.logs)) {
      if (!/^server-\d{4}-\d{2}-\d{2}\.txt$/.test(name)) continue;
      const file = path.join(paths.logs, name);
      try { if (statSync(file).mtimeMs < cutoff) rmSync(file); } catch { /* in use: next time */ }
    }
  } catch { /* the logs folder can't be read: next time */ }
}

function startServer(reason) {
  clearTimeout(retryTimer);
  if (server) return;
  const keys = ['SK_MATON_KEY', 'SK_STRIPE_SECRET_KEY', 'SK_STRIPE_WEBHOOK_SECRET'].map((n) => `${n} ${serverEnv[n] ? 'set' : 'missing'}`).join(', ');
  setStatus('starting', reason);
  const child = spawn(process.execPath, serverArgs, { cwd: root, env: serverEnv, stdio: ['ignore', 'pipe', 'pipe', 'ipc'] });
  server = child;
  startedAt = Date.now();
  startLog(`server started (${reason}), process ${child.pid}; keys: ${keys}`);
  const save = (chunk) => appendSafely(logFile(), chunk);
  child.stdout.on('data', save);
  child.stderr.on('data', save);
  child.once('spawn', () => setStatus('running', reason));
  child.on('exit', (code, signal) => {
    server = undefined;
    const ranSeconds = Math.round((Date.now() - startedAt) / 1000);
    if (wanted === 'stopped') {
      startLog(`server stopped as asked (code ${code ?? signal}, ran ${ranSeconds} s)`);
      setStatus('stopped', 'stopped as asked; npm run live -- start starts it again');
      return;
    }
    if (wanted === 'restart') {
      startLog(`server stopped for a restart (code ${code ?? signal})`);
      wanted = 'running';
      startServer('restart as asked');
      return;
    }
    // Stopped by itself: try again, waiting longer each time (reset after 5 calm minutes).
    if (ranSeconds > 300) retryDelay = 5;
    startLog(`server STOPPED UNEXPECTEDLY (code ${code ?? signal}, ran ${ranSeconds} s); starting again in ${retryDelay} s. See ${logFile()}`);
    setStatus('waiting-to-retry', `stopped unexpectedly with code ${code ?? signal}; next try in ${retryDelay} s`);
    retryTimer = setTimeout(() => startServer('after an unexpected stop'), retryDelay * 1000);
    retryDelay = Math.min(retryDelay * 2, 60);
  });
}

function stopServer(next) {
  wanted = next;
  clearTimeout(retryTimer);
  if (!server) {
    if (next === 'restart') { wanted = 'running'; startServer('start as asked'); }
    else { setStatus('stopped', 'stopped as asked; npm run live -- start starts it again'); }
    return;
  }
  setStatus('stopping', `asked to ${next === 'restart' ? 'restart' : 'stop'}`);
  const child = server;
  try { child.send('stop'); } catch { child.kill(); }
  // A clean stop takes at most 10 s (src/start.ts); never wait forever.
  setTimeout(() => { if (server === child) { startLog('server did not stop within 20 s; ending it'); child.kill(); } }, 20_000).unref();
}

// Requests from `npm run live`, checked every second.
setInterval(() => {
  let request;
  try {
    if (!existsSync(paths.request)) return;
    request = readFileSync(paths.request, 'utf8').trim();
    rmSync(paths.request, { force: true });
  } catch {
    return; // being written or locked: read it next second
  }
  if (!REQUESTS.includes(request)) return;
  startLog(`asked to ${request}`);
  if (request === 'stop') stopServer('stopped');
  else if (request === 'restart') stopServer('restart');
  else if (!server) { wanted = 'running'; retryDelay = 5; startServer('start as asked'); }
}, 1000);

setInterval(removeOldLogs, 6 * 3600 * 1000).unref();
removeOldLogs();

// Scheduled jobs (live only), checked every minute, one at a time.
const JOB_LABEL = { nightly: 'nightly backup', offsite: 'off-PC copy', restoreTest: 'restore test' };
// Test mode (stage only, SERVICE_TEST_JOBS=1): the same jobs on stage backups, as if it were 4 AM.
const testJobs = copy === 'stage' && process.env.SERVICE_TEST_JOBS === '1';
const testOffsite = path.join(paths.dir, 'offsite-test');
const STAGE_TEST_COMMAND = {
  nightly: ['tools/backup.ts', 'service-test', '--stage'],
  offsite: ['tools/offsite-copy.ts', '--stage', '--to', testOffsite],
  restoreTest: ['tools/restore-test.ts', '--stage'],
};
if (testJobs) mkdirSync(testOffsite, { recursive: true });
// Test mode can shorten the time limit (SERVICE_TEST_JOB_LIMIT_MS) to practise a stuck job on stage.
const jobTimeLimitMs = testJobs && Number(process.env.SERVICE_TEST_JOB_LIMIT_MS) > 0 ? Number(process.env.SERVICE_TEST_JOB_LIMIT_MS) : undefined;
let jobRunning = false;
function runDueJob() {
  if ((copy !== 'live' && !testJobs) || jobRunning) return;
  const when = testJobs ? new Date(`${chicago().day}T10:00:00Z`) : new Date();
  const job = dueJobs(readJobs(dataDir), when)[0];
  if (!job) return;
  jobRunning = true;
  const started = new Date();
  startLog(`${JOB_LABEL[job]} started${testJobs ? ' (test mode, stage backups)' : ''}`);
  // Ended after JOB_TIME_LIMIT_MINUTES (tools/jobs.ts) if it gets stuck, so later jobs still run.
  runJob(testJobs ? STAGE_TEST_COMMAND[job] : JOB_COMMAND[job], { cwd: root, env: process.env, timeLimitMs: jobTimeLimitMs, onOutput: (chunk) => appendSafely(logFile(), chunk) })
    .then(({ code, output, timedOut }) => {
      const lines = output.split('\n').map((l) => l.trim()).filter(Boolean);
      const failure = lines.find((l) => l.startsWith('FAILED:'));
      const notSetUp = job === 'offsite' && code === 2;
      const note = timedOut ? timedOutNote(jobTimeLimitMs)
        : notSetUp ? 'not set up yet: OFFSITE_DIR is not set in .env.live'
        : code === 0 ? (lines.find((l) => l.startsWith('OK:')) ?? 'done') : (failure ?? `stopped with code ${code}`);
      try { recordJob(dataDir, job, { at: started.toISOString(), ok: code === 0, note }); } catch (error) { startLog(`could not save the job result: ${error.message}`); }
      startLog(`${JOB_LABEL[job]} ${code === 0 ? 'ok' : notSetUp ? 'not set up' : 'FAILED'}: ${note}`);
    })
    .finally(() => { jobRunning = false; });
}
setInterval(runDueJob, 60_000);
setTimeout(runDueJob, 15_000);

/** Whether this process runs with normal or administrator rights (Windows: its integrity level). */
function rights() {
  if (process.platform !== 'win32') return process.getuid?.() === 0 ? 'rights: ROOT (should never be)' : 'rights: normal user';
  try {
    const groups = execFileSync(path.join(process.env.SystemRoot ?? 'C:/Windows', 'System32', 'whoami.exe'), ['/groups', '/fo', 'csv'], { encoding: 'utf8' });
    if (groups.includes('S-1-16-12288') || groups.includes('S-1-16-16384')) return 'rights: ADMINISTRATOR (high integrity; should never be)';
    if (groups.includes('S-1-16-8192')) return 'rights: normal (medium integrity, not administrator)';
    return 'rights: unknown';
  } catch {
    return 'rights: could not check';
  }
}

// If the service itself is ended, end the server with it.
const quit = () => {
  startLog('service ending');
  if (server) { try { server.send('stop'); } catch { server.kill(); } }
  if (existsSync(paths.lock) && readFileSync(paths.lock, 'utf8').trim() === String(process.pid)) rmSync(paths.lock, { force: true });
  setTimeout(() => process.exit(0), 12_000).unref();
};
process.on('SIGINT', quit);
process.on('SIGTERM', quit);
// Last safety net: an error nothing else caught is written down and the service keeps
// running, so the site stays up (before, it ended the service and stopped the site).
process.on('uncaughtException', (error) => startLog(`service error, kept running: ${error?.message ?? error}`));
process.on('unhandledRejection', (error) => startLog(`service error, kept running: ${error?.message ?? error}`));

startLog(`service started for the ${copy} copy (process ${process.pid}), as user ${os.userInfo().username}, ${rights()}`);
if (existsSync(paths.request)) rmSync(paths.request, { force: true });
startServer('service start');
