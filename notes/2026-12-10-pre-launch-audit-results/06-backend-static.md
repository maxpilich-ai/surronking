# Audit item 6 (static part): back end, data, jobs, logs, health

Date: 2026-12-10, about 02:30 Chicago time. Read-only review: code read, `node --test` run on 6 test files
(db, jobs, visits, team, live-control, backup: 66 pass, 0 fail), live service files read, folders
listed, folder rights read with `icacls`. No server, browser, build, backup or job was started; no
request to localhost; nothing in the project was changed except this file.

Severity: **bug** = wrong today; **risk** = breaks in a plausible scenario; **info** = worth knowing.
"Read" = confirmed by reading the code; "suspected" = depends on runtime behaviour not yet seen.

## Summary table

| # | Sev | Finding | Confidence |
|---|-----|---------|-----------|
| 1 | risk | Stale `service.lock` after a power cut: if its old process id now belongs to ANY process, the service exits 0 and the site stays down (no task restart) | high (read); likelihood low-medium |
| 2 | risk | Health page never flags a nightly backup that stopped happening (stuck job, dead service): "Nightly backup: OK" forever, "Backup" only after 7 days | high (read) |
| 3 | risk | A hung job is never ended: `jobRunning` stays true, every later job is skipped until the service restarts | high (read) |
| 4 | risk | Any uncaught error in the service (e.g. disk full in `appendFileSync`) kills the service, which stops the site; with a full disk it crash-loops | high (read) |
| 5 | risk | A missing or emptied `DATA_DIR` makes the live site start on a NEW empty database, and Health says OK | high (read) |
| 6 | risk | Privacy page promises (messages 2 years, orders 7 years) vs. what is kept: pre-deploy backups and off-PC copies keep everything forever; orders are never deleted; `action_log` keeps typed emails forever | high (read) |
| 7 | risk | No `500.astro`: a server error shows a blank page with no security headers | high (read of Astro 7.4.14 source) |
| 8 | risk | A failed backup leaves a partial `nightly-...` folder (full DB copy, no `backup.json`) that pruning never deletes; retried hourly | high (read) |
| 9 | info | Off-PC copy: a half-finished copy whose `backup.json` arrived is later treated as "already there" | medium |
| 10 | info | Restore test killed mid-run leaves a full copy of live data in the site account's temp folder | medium (suspected) |
| 11 | info | Server logs hold buyer email addresses and subjects on failed mail ("MAIL FAILED to ...") for 30 days | high (read) |
| 12 | info | `/api/visit` exports `REPORTS_PER_HOUR`; Astro warns "No API Route handler..." in the live log | high (seen in log) |
| 13 | info | `login_failures` are deleted only at the next login attempt, not "after a day" | high (read) |
| 14 | info | Everything else checked is correct (migrations, version refusal, WAL, busy_timeout, UTC storage, Chicago days, DST, funnel maths) | high |

## Findings in detail

### 1. Stale lock after a hard stop can keep the site down (risk)
- `scripts/live-service.mjs:58-63`, `tools/live-control.ts:51-67`.
- The lock holds only a process id. `isAlive()` counts a process as alive if it exists **or** if the
  check returns `EPERM` (a process of another user, e.g. SYSTEM). After a power cut or a Task
  Scheduler "End" (TerminateProcess: the `quit` handler never runs, so the lock stays), the next boot
  may give that id to any other process. Then the service writes "another one is already running" and
  **exits with code 0**. The task's `RestartOnFailure` (`install-live-task.ps1:76-79`) only acts on
  failures, so nothing starts the site again. Windows reuses ids quickly, and boot order is similar
  each time, so the chance is not tiny.
- Fix: write `{pid, startedAt}` (process start time) in the lock and compare it with the real process
  start time; or check that the process is `node` running `live-service.mjs`; or hold an exclusive
  lock (a listening local socket/named pipe such as `\\.\pipe\surronking-live-<copy>`) instead of a
  file. At least exit non-zero so the task retries.
- Confidence: logic high; how often it happens unknown.

### 2. Health does not notice nightly backups stopping (risk)
- `src/lib/team.ts:177-187`: "Nightly backup" is OK whenever the last result was ok, however old.
  The general "Backup" line (`team.ts:164-170`) turns "Check" only after 7 days.
- Scenario: the service dies, a job hangs (finding 3), or the PC clock/task breaks: Health shows OK
  for a week while no backup is made.
- Fix: "Nightly backup" = Check if `jobs.nightly.at` is older than about 30 hours, Problem after 3 days.
  Optionally also show `status.json` (state, since) and the number of unexpected stops in the last 7
  days from `start-log.txt`.

### 3. A hung job blocks all later jobs (risk)
- `scripts/live-service.mjs:165-191`: `jobRunning` resets only on the child's `exit`/`error`. There is
  no time limit. Possible hangs: `cpSync` into a stuck sync folder (`src/lib/backup.ts:165`), the
  restore test's `fetch` calls (no timeout; Node's default header timeout is 5 minutes per call, 60
  tries in the start loop), `backup()` restarting while the site writes.
- Fix: kill the job child after e.g. 30 minutes, record `{ok:false, note:'took too long'}`, reset
  `jobRunning`. Add `AbortSignal.timeout(5000)` to the fetches in `tools/restore-test.ts:174,179`.

### 4. A service crash takes the site down; disk full crash-loops (risk)
- `scripts/live-service.mjs` has no `uncaughtException` handler. `appendFileSync` is called in stream
  `data` handlers (`:97, :176`) and in `startLog`; `writeFileSync` in `setStatus`; `rmSync` in the
  1-second request check (`:143`). Any throw (disk full, a file briefly locked on Windows) ends the
  service; the server child sees the IPC `disconnect` and stops (`src/start.ts:116`) - by design, so
  no orphan, but the site is down until the task restarts it (1 minute; gives up after 999 tries).
- Disk full: SQLite writes fail (500s), the service dies on its next log line, restarts, dies again
  at `startLog` (`:60`/`:218`). The hourly nightly retry (finding 8) adds a full DB copy each time.
- Fix: wrap log/status writes in try/catch (drop the log line rather than die); add a free-space line
  to Health (e.g. `fs.statfsSync(dataDir)`; Check under 2 GB).

### 5. Missing DATA_DIR silently creates an empty live database (risk)
- `scripts/live-service.mjs:44` creates `DATA_DIR\service\logs` (and so `DATA_DIR`); `src/lib/db.ts:151-152`
  creates a new `surronking.db`; `src/start.ts:35` runs it at version 7 with no orders. Health
  "Database: OK". Nightly backups of the empty DB continue; after 14 days the last nightly copies of
  real data are pruned (pre-deploy backups survive).
- Fix: on the live copy, refuse to create a new database unless asked (`--create-database` or a flag
  file), and/or have `npm run live-check` / the nightly job compare counts with the last backup and fail
  if orders went down.

### 6. Retention vs. Privacy page (risk, legal wording)
Rules found (all run at start and every 24 h in `src/start.ts:37-39, 48-59`):
- `mail_log` older than 2 years (`pruneMailLog`, `db.ts:226`), tested `tests/db.test.ts:54-75`.
- `messages` older than 2 years (`pruneMessages`, `messages.ts:25`), tested `tests/team.test.ts:224`.
- `daily_counts` older than 2 years (`pruneCounts`, `visits.ts:240`), tested `tests/visits.test.ts:163`.
- `login_failures` older than 24 h and expired `sessions`: only inside `login()` (`auth.ts:183-184`).
- Nightly backup folders older than 14 days (`pruneNightly`, `backup.ts:141`; only `nightly-` folders
  whose manifest says nightly; pre-deploy never), tested `tests/jobs.test.ts:53`.
- Server log files older than 30 days by mtime (`live-service.mjs:79-86`); not tested.

Gaps against `src/data/policies.ts:237-241` ("Order records: 7 years ... Messages: 2 years"):
- **Orders are never deleted** (no 7-year rule). Harmless until 2033, but the page states a limit.
  Unpaid orders hold no personal data (checked `orders.ts:113`, `checkout.ts:229`).
- **Pre-deploy backups (kept forever) and the off-PC copies (never deleted) keep messages and the
  mail log beyond 2 years.** Fix: either word the page ("backups may keep copies for up to N years")
  or give pre-deploy/off-PC backups an age limit (e.g. 2 years) - owner decision.
- `action_log` is never pruned; `login-paused` rows store the email a stranger typed (`auth.ts:202`).
- `start-log.txt` is never trimmed (tiny, no personal data).

### 7. Error pages (risk)
- `src/pages/404.astro` is fine. There is **no `src/pages/500.astro`**. In production Astro 7.4.14
  (`node_modules/astro/dist/core/errors/default-handler.js`, end of `renderDefaultError`) answers
  `new Response(null, {status: 500})`: a **blank page**, no stack trace (good, nothing leaks; the stack
  goes to the server log). Because `src/middleware.ts:62-67` rethrows, `addSecurityHeaders` and the
  stage `X-Robots-Tag: noindex` are **not** applied to that 500.
- Fix: add a plain `500.astro` (no database use, no error details, link home + contact email); it
  will get the middleware headers on the second pass. Make sure the build scan still passes the
  no-inline-script rule.

### 8. Failed backups leave folders behind (risk)
- `src/lib/backup.ts:86-112`: the folder is created first; on any later failure (count mismatch,
  integrity, backup error) it stays with `surronking.db` and no `backup.json`. `listBackups` skips it,
  so `pruneNightly` never deletes it. A failing nightly is retried every hour (`tools/jobs.ts:34`).
- Fix: on failure `rmSync(folder)` (it is our own new folder), or prune `nightly-*` folders without a
  manifest older than 14 days.

### 9. Off-PC copy half-finished (info)
- `backup.ts:164`: "already there" if `backup.json` exists in the target. `cpSync` copies
  `backup.json` before `surronking.db` (alphabetical), so an interrupted copy looks complete next time
  for that folder. Next week a new folder is copied, so impact is one bad folder. Fix: copy the DB
  first, the manifest last, or verify instead of skipping.
- Live: `offsite-copy` holds `pre-deploy-2026-12-10-0114-module-13-jobs-csp` and Google Drive's own
  `.tmp.driveupload` (ignored by the code: no matching prefix).

### 10. Restore test interrupted (info, suspected)
- `tools/restore-test.ts:152-199`: cleanup is in `finally`; a hard kill of the job (service ended by
  Task Scheduler) skips it, leaving a full live-data copy in the `surronking-site` user's temp folder.
  The test server itself stops on IPC disconnect. If `rmSync` fails (file still locked), it throws in
  `finally` and the job reports a failure, copy left. Fix: at the start of each restore test, delete
  older `surronking-restore-test-*` folders.
- Port 8082: checked before starting (`:150`); a collision fails the job cleanly (tried again next
  day). The test uses `dist/` - if a release is mid-`npm run build` while a job runs, the test can
  fail (service keeps running jobs while live is "stopped"). Low.

### 11. Logs (info)
- Live log today: `server-2026-12-10.txt`, 40 lines, kinds: start/database lines (9 each), Astro
  "listening" (9), clean stops (5), one router warning (finding 12). No email addresses, no keys, no IPs.
- No request logging in production, so growth is small. What can appear: `MAIL FAILED to <address> |
  <subject>` (`mail.ts:225`; subjects can carry a buyer's name), order ids and amounts
  (`checkout.ts:96,220`, webhook notes), full error objects with stacks (`healthz.ts:14`). Kept 30
  days. Not a secret leak; personal data in logs is not mentioned on the Privacy page.
- Logs carry ANSI colour codes from Astro (cosmetic). No size cap per day (a crash loop or error
  flood could grow one file; low).
- `start-log.txt` keys line prints only "set/missing" (good).

### 12. `/api/visit` extra export (info)
- `src/pages/api/visit.ts:12` exports `REPORTS_PER_HOUR`; Astro lists it as a handler and logs a WARN
  on a GET. Move the constant to `src/lib/visits.ts`.

### 13. login_failures cleanup is lazy (info)
- `auth.ts:183` deletes rows older than 24 h only when someone logs in. Fix: also run it in the daily
  prune in `src/start.ts`.

### 14. Checked and correct (info)
- **Migrations**: script `git show` of every commit touching `src/lib/db.ts` (9 commits): the list
  grew 1 -> 7 entries, each earlier entry byte-identical in every later commit. Only removed line in
  history: an import. Each migration runs in `BEGIN IMMEDIATE` with `PRAGMA user_version` set inside
  the transaction; rollback on error (`db.ts:179-190`).
- Newer database refused untouched (`db.ts:173-178`, tested `tests/db.test.ts:33`). WAL, foreign keys,
  `busy_timeout=5000` on every open (`db.ts:158-161`); read-only opens also set busy_timeout.
- Integrity: `PRAGMA integrity_check` runs on every backup copy (`backup.ts:62`), not on the live DB
  at start (suggestion: `PRAGMA quick_check` in `start.ts`; Health's "Database" is version + meta only).
- **Times**: all stored times are UTC ISO `...Z` without milliseconds (SQL `strftime` defaults,
  `isoTime`); comparisons use the same format. No `getDate()/getHours()/toLocale*` without a time zone
  anywhere in `src`, `tools`, `scripts`. Shown in America/Chicago (`team.ts:11-16`,
  `order/[id].astro:29`, start log). Visit days via `Intl` Chicago (`visits.ts:47-49`); `daysBefore`
  uses noon UTC, so DST-safe. Backup stamps Chicago; duplicate names (fall-back hour) get `-2`.
  Jobs: from 3 AM Chicago, "done today" compared by Chicago day; spring-forward/fall-back days still
  give exactly one nightly; catch-up after the PC was off works (`jobs.ts:27-44`). Retention cutoffs
  use UTC years and ms, fine (29 Feb -> 1 Mar, negligible).
- **Crash recovery**: `src/start.ts` clean stop (10 s, then close connections), SIGINT/SIGTERM/IPC
  "stop"/disconnect handled. No `uncaughtException` handler: a stray error crashes the server and the
  service restarts it after 5 s (doubling to 60 s, reset after 5 calm minutes). Acceptable.
- **Health lines** (`team.ts:94-173`): database, start time (process uptime), failed emails 7 days,
  mail mode, paid orders waiting >2 days, outside-area paid not cancelled, Stripe keys, failed/slow
  requests and browser errors 7 Chicago days, backup age, jobs. Correct for what they claim; gaps are
  findings 2 and 4. Tested in `tests/team.test.ts:248-291`, `tests/visits.test.ts:136`.
- **Funnel** (`visits.ts:220-237`, `funnel.astro`): periods are N Chicago days ending today vs. the N
  before; `keptPct` absent when the step before is 0; above 100% shows "no drop". Edge cases (by
  design, worth knowing): "Paid" counts on the webhook's day, "Pressed Buy" on the press day, so
  ratios across a period boundary can exceed 100%; a visitor without JavaScript is never a "Real
  visit" but can press Buy; reports can be forged (up to 300/hour per address); leaving the order page
  (no-referrer) for the home page counts as a new "Direct" visit.
- **Folder rights**: `C:\SiteData\surronking` and below: Authenticated Users = Modify, so the
  `surronking-site` account can write data, backups and the off-PC folder (jobs will work). Note: any
  local account can also read/change/delete the live DB and backups. Fine on a one-person PC; tighten
  (owner + `surronking-site` only) before the Linux move or if other accounts exist.

## Live service state (read-only, 02:29 CST)
- `status.json`: running, server pid 14688, service pid 12264 (alive, session "Services"), since
  08:21:12Z, "start as asked".
- `start-log.txt` tail: today's release stop/start at 02:21; service runs as `surronking-site`,
  "rights: normal". Earlier lines at 01:18 and 01:20 show runs as Max with ADMINISTRATOR rights
  (before the account change; not current). Stripe live keys missing (expected).
- `jobs.json`: does not exist yet - expected, it is before the first 3 AM run.
- `backups`: 4 pre-deploy (12-09 23:38, 23:48; 12-10 01:14, 02:21), 1 `replaced-...-stage`, 3 stage.
  No nightly yet.
- `offsite-copy`: 1 pre-deploy folder (01:14) + Google Drive's `.tmp.driveupload`.

## Dynamic tests for the lead (stage only)
1. First real nightly (no action, just read after 3 AM): `type C:\SiteData\surronking\live\service\jobs.json`
   and the tail of `start-log.txt`; expect nightly ok, off-PC ok, restore test ok, and a new
   `nightly-2026-12-10-03xx` folder plus its copy in `offsite-copy`.
2. Jobs end to end on stage: `set SERVICE_TEST_JOBS=1` then `node scripts/live-service.mjs stage`
   (stop with Ctrl+C), check `C:\SiteData\surronking\stage\service\jobs.json` and `start-log.txt`.
3. Stale lock (finding 1), stage: with the stage service stopped, write the id of a running
   SYSTEM process (e.g. `tasklist /FI "IMAGENAME eq svchost.exe"`) into
   `C:\SiteData\surronking\stage\service\service.lock`, start `node scripts/live-service.mjs stage`:
   expect "another one is already running" and exit code 0 (confirms the bug). Delete the lock after.
4. Blank 500 (finding 7): on stage, make a page throw, e.g. `attrib +r C:\SiteData\surronking\stage\surronking.db`
   while stage runs, then log in to `/team/login` (the login writes, so it should fail), then
   `attrib -r` again. Expect status 500, an empty body, and no `Content-Security-Policy` header
   (`curl -si` on the same request). Simpler alternative: a temporary page that throws, on a branch.
5. Empty-DB start (finding 5), stage: point a throwaway copy at a new empty folder
   (`DATA_DIR=C:\SiteData\surronking\audit-empty` in a temp env, `node --env-file=... src/start.ts
   --build dist-stage`), see that it starts and `/healthz` says ok with zero orders. Delete the folder after.
6. Hung job (finding 3), stage service with SERVICE_TEST_JOBS=1: hold port 8082 open with a process
   that accepts and never answers (`node -e "require('net').createServer(()=>{}).listen(8082)"` makes
   the restore test fail fast instead; to see a hang, make the off-PC test folder a stalled network
   path). Expect no later job runs while it hangs.
7. Failed backup leftovers (finding 8): `npm run backup -- leftover-test --stage` while the stage DB
   is locked by an open write transaction (`node -e` with `BEGIN IMMEDIATE` and a sleep); then list
   `C:\SiteData\surronking\backups` for a `stage-...` folder without `backup.json`.
8. Day boundary: on stage, `npm run stage-seed`, then check `/team/funnel` shortly after midnight
   Chicago time that the new day starts at zero.
