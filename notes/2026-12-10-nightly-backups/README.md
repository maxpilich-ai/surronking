# Module 13 item 2: nightly backups, the off-PC copy and the restore test (2026-12-10)

Owner's rules (2026-12-09): keep before-release backups forever, delete nightly ones after 14
days; the off-PC copy goes to a private Google Drive folder on the business Google account
(Google Drive for desktop, not installed yet).

## How it runs

The live service (`scripts/live-service.mjs`, started at boot by the `surronking-live` task)
already runs as the owner's user at all times, so it runs the jobs too: no second scheduled
task, no second stored password. Every minute it asks `dueJobs` (`tools/jobs.ts`) what is due,
runs one job at a time as a separate Node process, and records the result in
`DATA_DIR\service\jobs.json` and the start log.

| Job | When | Command |
| --- | --- | --- |
| Nightly backup | every day from 3 AM Chicago time (catches up when the PC was off at 3); a failure is retried an hour later | `npm run backup -- --nightly`: `nightly-<date>-<time>`, checked like every backup; then deletes nightly backups older than 14 days (only folders named `nightly-` whose `backup.json` says nightly; never `pre-deploy-` or `stage-`) |
| Off-PC copy | after a good nightly backup, when the last good copy is 7+ days old; at most one try a day while failing or not set up | `npm run offsite-copy`: copies the newest backup folder into `OFFSITE_DIR`, checks the copy opens and has the same size, never deletes |
| Restore test | after a good nightly backup, when the last good test is 28+ days old; at most one try a day while failing | `npm run restore-test`: the newest backup into a NEW temporary folder, a test server on port 8082 from `dist/` (MAIL_MODE=log, every live key removed), checks `/healthz`, the home page, a bike page, and orders and accounts equal to the backup's summary; then stops it and deletes the temporary copy |

The restore test never writes to the live or stage data folders. It differs from the handbook's
"restore into the stage copy" on purpose: stage keeps its own test data, and real customer data
is only ever in a temporary folder that is deleted after the test.

`OFFSITE_DIR` is a new optional, non-secret setting in `.env.live` (allowed by the secret scan,
checked by `config.ts`: full path, not inside `DATA_DIR` or `BACKUP_DIR`). Until it is set, the
job records "not set up" and the Health page says so ("check", never "ok").

Health page (live): new lines **Nightly backup**, **Off-PC copy**, **Restore test**: problem when
the last try failed; "check" when none yet, not set up, or older than 8 days (copy) / 35 days
(test).

## When Google Drive is installed

1. Google Drive for desktop, signed in to the business Google account, **Mirror files** mode
   (a real folder on this PC, so the service can write even when nobody is logged in; Drive
   uploads it when it runs).
2. Folder `My Drive\surronking-backups`, shared with nobody.
3. Add to `.env.live`: `OFFSITE_DIR=C:\Users\Max\My Drive\surronking-backups` (Claude checks the
   real path first), then `npm run offsite-copy` once by hand. The service reads `.env.live` for
   each job, so no restart is needed for the copy itself; the Health page line needs the next
   live restart.

## Tests

- `tests/jobs.test.ts`: the schedule (nothing before 3 AM; nightly first; yesterday's backup does
  not count; retry after an hour; off-PC copy and restore test only after a good nightly, when
  due, once a day while failing), deleting only nightly backups older than 14 days (a
  `pre-deploy` from October stays), the off-PC copy (refuses a missing folder, copies once),
  `jobs.json`. `tests/team.test.ts`: the three Health lines. `tests/config.test.ts` unchanged in
  spirit (OFFSITE_DIR checks are the same as BACKUP_DIR's).
- By hand on stage: `npm run restore-test -- --stage` passed (orders 44/44, accounts 2/2,
  messages 9/9, mail_log 58/58).
- The service end to end, in a test mode for the stage copy (`SERVICE_TEST_JOBS=1 node
  scripts/live-service.mjs stage`: stage backups, as if it were 4 AM): start log "nightly backup
  ok", "off-PC copy ok: copied and checked: ...\offsite-test\stage-2026-12-10-0011-service-test",
  "restore test ok"; `jobs.json` written; port 8082 free and no temporary folder left after.
- `npm run check` (fresh stage build): 0 type errors, 210 tests, no secrets, browser walk ok.

## Takes effect

The live service reads its own code when it starts. `npm run live -- stop|start|restart` restart
only the server inside it, not the service, so they do not load these jobs. The jobs start on
live at the next start of the service itself: the owner's PC-restart test (or ending and running
the `surronking-live` task, which needs an admin window). Released 2026-12-10 01:14 (site code
live; jobs waiting for that restart).

## Off-PC copy set up (2026-12-10)

- The owner installed Google Drive for desktop, signed in as the business Google account, and
  set it to sync only `C:\SiteData\surronking\offsite-copy` (a folder outside the owner's user
  folder: the site's account `surronking-site` cannot write inside it, so "My Drive" in the
  owner's profile was not used). On drive.google.com it appears under **Computers**.
- The folder was created by Claude; its rights are inherited from `C:\SiteData` (Authenticated
  Users: modify), so the site's account can write and the owner's account (Drive) can read.
- `.env.live`: `OFFSITE_DIR=C:\SiteData\surronking\offsite-copy` (non-secret; secret scan ok).
- Test by hand: `npm run offsite-copy` -> "OK: copied and checked:
  ...\offsite-copy\pre-deploy-2026-12-10-0114-module-13-jobs-csp" (surronking.db 98304 bytes +
  backup.json); a second run -> "OK: already there".
- Tonight the service runs it as `surronking-site` after the 3 AM backup (no off-PC result in
  `jobs.json` yet, so it is due) and copies the new nightly backup: the first run as that account.
- The Health page's "Off-PC copy" line reads `OFFSITE_DIR` when the server starts, so it says
  "Not set up yet" until the next live restart (next release). The job itself reads `.env.live`
  each time, so it works now.
- Drive for desktop runs only while the owner is signed in to Windows; copies made while nobody is
  signed in are uploaded at the next sign-in.
