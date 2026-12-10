# Protect the backups from the site's own account (2026-12-10)

Owner's request (2026-12-10): "Protect backups so the site's account can't delete them."
Audit finding: `notes/2026-12-10-pre-launch-audit-results/05-security-static.md`, item 11.

## The problem

Every account on this PC, including `surronking-site` (the live site's account), may change or
delete everything in `C:\SiteData\surronking\backups` and `offsite-copy` (inherited
"Authenticated Users: Modify"). If someone took over the live site, they could destroy every
backup, and Google Drive would copy the deletion to the off-PC copy.

## The design

The site's account must still MAKE backups (the 3 AM nightly, the weekly off-PC copy), so it
can't simply lose all write rights. Instead:

| Who | On `backups\` and `offsite-copy\` | On a finished ("sealed") backup |
|---|---|---|
| You (owner), Administrators, SYSTEM | full | full |
| `surronking-site` | read; make new folders; change only folders it made itself | read only |
| Everyone else | nothing | nothing |

- `scripts/windows/seal-backups.ps1`, run every hour and at start-up by the task
  `surronking-protect-backups` as SYSTEM: seals every backup folder unchanged for an hour (owner
  becomes Administrators, so the site's account can't give itself rights back), deletes nightly
  backups older than `nightlyBackupDays` (14, `policies.ts`, the number on the Privacy page; the
  site's account can no longer do that), and writes `BACKUP_DIR\protection.json`.
- The site's own nightly clean-up (`pruneNightly`) now skips a folder it may not delete instead of
  failing the job.
- The Health page has a "Backup protection" line: not set up (check), the task stopped for more
  than 3 hours (check), errors (problem), else OK.
- Window left open: a backup is changeable by the site's account for up to about 2 hours after it
  is made (until sealed). Folders starting with `.` (Google Drive's own) are left alone.

## How to install (you, once; needs an administrator window)

1. Start menu, type PowerShell, right-click, "Run as administrator".
2. Run:

   ```
   powershell -ExecutionPolicy Bypass -File C:\Projects\surronking\scripts\windows\protect-backups.ps1
   ```

3. It saves the current rights to your user folder, sets the new ones, installs the task, runs it
   once, then checks from the site's side (a one-off task as `surronking-site`, no password needed)
   on throwaway "canary" folders: 13 checks per folder. Every line must say PASS.
4. If anything fails, or the check can't run, it undoes everything by itself and says so. Copy the
   window to Claude.
5. Afterwards: the Health page shows "Backup protection: OK".

Way back at any time: the same command with `-Undo` (rights back as they were, task removed).
The live site keeps running the whole time.

## What was practised here (without administrator rights)

- `seal-backups.ps1 -KeepOwner` on scratch folders, with the real `surronking-site` account in the
  rules: 4 finished folders sealed (site: read only, `icacls` shows `(OI)(CI)(RX)`), the old
  nightly deleted, the one still being written and Drive's `.tmp.driveupload` left alone, the
  second run changed nothing, `protection.json` read by Node.
- `backup-access-test.ps1` as my own (full-rights) account: every "must be refused" check said
  FAIL, as it should for an account that has full rights. So a failure is noticed, never hidden.
  A check whose canary is already gone counts as FAIL, never PASS.
- All three scripts parse without errors. Node tests: `tests/jobs.test.ts` (same 14 days as the
  site, deletes only live nightly folders, installer undoes on failure, reads PowerShell's JSON),
  `tests/team.test.ts` (the Health line).

Not practised: the real install (needs an administrator window, so only you can run it).
