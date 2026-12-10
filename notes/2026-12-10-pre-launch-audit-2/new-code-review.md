# Independent review of the 8 new commits (7516d4e..937fa87), 2026-12-10

Read-only review. Checked: `git show` of each commit, the full current `protect-backups.ps1`,
`seal-backups.ps1`, `backup-access-test.ps1`, `live-service.mjs`, `tools/jobs.ts`,
`tools/restore-test.ts`, `src/lib/backup.ts`, `src/start.ts`, `12-disaster.md`.
Ran: `node --test` on jobs/team/db/live-control/legal tests (66 pass), `npm run typecheck`
(0 errors), two PowerShell 5.1 experiments (below). Nothing was changed except this file.

## 1. HIGH, confirmed: the installer can never succeed, and its undo crashes half-way

`scripts/windows/protect-backups.ps1:44-45` keeps `$ownerSid` (a SecurityIdentifier), then
dot-sources `seal-backups.ps1`, whose `param([string]$OwnerSid)` is bound **in the caller's
scope**. PowerShell names are case-insensitive, so `$ownerSid` becomes a plain string.

Proof (PowerShell 5.1.26100, a dot-sourced scriptblock with the same param): afterwards
`$ownerSid.GetType()` is `System.String`, `$ownerSid.Value` is empty, and
`DirectorySecurity.SetOwner($ownerSid)` fails: "Cannot convert ... to type IdentityReference".

Effects:
- Line 114: `-OwnerSid $($ownerSid.Value)` becomes `-OwnerSid  -SiteUser surronking-site`.
  Running the seal script that way gives "Missing an argument for parameter 'OwnerSid'", exit 1
  (also proven, with `-FunctionsOnly`). So the hourly task fails every time, `protection.json` is
  never written, step 4 throws, and the catch calls `Undo-Protection`.
- Line 71 (`$c.SetOwner($ownerSid)`) throws inside `Undo-Protection`. The first root's own rights
  are put back, but it stops at that root's first child. **OFFSITE_DIR keeps the new rights**,
  because it is never reached. The script then exits with an error, not the message "everything
  works as before". `-Undo` on its own fails the same way, because line 45 runs before `if ($Undo)`.
- Step 2's rights are still correct, because `$ownerId` was built from the right value before the
  name was overwritten.

**Fix:** after the dot-source, use the `$ownerId` that the seal script builds: `$ownerId.Value` on
line 114 and `SetOwner($ownerId)` on line 71. Or rename the installer's variable (`$installerSid`).
`tests/jobs.test.ts` only checks the text, so it can't catch this. Add a test that dot-sources the
script and checks the type.

## 2. HIGH, suspected (mechanism well known; not tried here): the SYSTEM seal task follows junctions

The threat model is a compromised `surronking-site`. Before sealing, that account owns its new
folders and has Modify on them, and it may make new folders in the root. A folder it makes can be
turned into a **junction** (no privilege needed), or it can put a junction inside its own backup
folder. `seal-backups.ps1:116` lists root directories without excluding reparse points, and
`Test-Sealed` (54) and `Protect-Folder` (67-84) call `GetAccessControl()` and `SetAccessControl()`
by path. In .NET Framework those are the named-security calls, which follow the reparse point to
its target. They run as SYSTEM.

Scenario: the site account makes `backups\x` as a junction to `C:\Windows\System32` or
`C:\Users\<owner>`. An hour later the task gives the target a protected DACL and makes
Administrators its owner. `Get-ChildItem -LiteralPath <junction> -Recurse` lists the target's
whole tree, and every item loses its explicit rules and its owner. The result is a broken Windows
or a locked-out profile, possibly worse. The experiment here showed that PowerShell 5.1 doesn't
recurse into nested links, but a junction passed as the root, or a junction child given to
`$child.SetAccessControl`, still reaches its target. The same applies to
`Remove-OldNightly`/`Remove-Item -Recurse` and to the `-Undo` loop.

**Fix:** skip and report any item with `[IO.FileAttributes]::ReparsePoint` at every level (roots'
children, `Get-ChildItem -Recurse` results, prune). Better: seal or prune a folder only if it holds
exactly the expected plain files (`backup.db`, `backup.json`, `-wal/-shm` for `replaced-*`).

## 3. MEDIUM, confirmed: the Privacy text says daily backups are kept 14 days, but the Google Drive copies never expire

`src/data/policies.ts:244`. `copyOffsite` (`src/lib/backup.ts:178-189`) "never deletes", and
`seal-backups.ps1:129` prunes only `BackupDir`. The weekly copy is usually a `nightly-...` folder,
so nightly backups stay in `offsite-copy` and Google Drive indefinitely. `replaced-*` folders
(live data moved aside by a restore) are also kept forever and aren't mentioned.

**Fix:** either prune `nightly-*` folders in `OffsiteDir` too (call `Remove-OldNightly` for both
roots; Drive then keeps them in its trash for 30 more days), or reword: "weekly copies in Google
Drive are kept until we delete them".

## 4. LOW, suspected: a stuck restore test can leave its test server on port 8082

`tools/jobs.ts:89-91`: `child.kill()` ends only the restore-test process. Its server gets
`'disconnect'` (`src/start.ts:131`). But if the server was what got stuck (a busy event loop),
`stopCleanly` never runs, and `process.exit` only happens in the close callback. Port 8082 stays
taken, and every later restore test fails with "port 8082 is in use" until a reboot. If the server
is healthy it stops: the broken stdout pipe or the disconnect ends it.

**Fix:** on Windows, end the whole tree after the limit (`taskkill /PID <pid> /T /F`). Or in
`start.ts`, on `'disconnect'`, add an unref'd `setTimeout(() => process.exit(1), 15_000)`.

## 5. LOW, confirmed: small races and edge cases in runJob, makeBackup and the start check

- `tools/jobs.ts:89-99`: if the job exits in the same tick the timer fires, `timedOut` is set and a
  successful job is recorded as failed. The nightly backup then runs again an hour later, making
  one extra backup. Fix: in the timer, `if (child.exitCode !== null) return;`.
- `runJob` resolves on `'exit'`, before stdout may have drained, so the `OK:`/`FAILED:` line can
  be missing from the note. Fix: listen to `'close'` (it fires after `'exit'`, with the same code).
- A nightly backup that hits the time limit, or a power cut, leaves a folder with no `backup.json`.
  It is never listed or pruned, and the seal then locks it so the site can't remove it. That is
  rare, and the owner can delete it.
- `src/lib/backup.ts:95`: if the cleanup `rmSync` itself throws, it hides the real `BackupError`
  (the job note becomes "stopped with code 1"). Fix: `try { rmSync(...) } catch {}`.
- `src/lib/db.ts:160`: `assertLiveDatabase` checks only that the file exists. A 0-byte
  `surronking.db` passes, and `openDatabase` turns it into a new, empty shop. Fix: also require
  `statSync(file).size > 0`. Separately, `npm run team-account` on live with a missing database
  creates an empty one through `openDatabase`, which defeats the check. The disaster steps don't do
  that, so only note it.

## Checked and fine

- **Site-account rights after protection.** The nightly backup works: making a folder in the root
  (CreateDirectories), and inside its own folder writing `backup.db`, the temporary `-journal`,
  `-wal` and `-shm` and `backup.json`, and deleting them (CREATOR OWNER gives Modify, which
  includes DELETE). Backups are in DELETE journal mode, so read-only opens of sealed copies create
  no files. The off-PC copy works: `cpSync` makes a new folder, CopyFile doesn't copy the source
  ACL, and the copy is checked in place. The restore test, Health (`protection.json`, the backup
  list) and `live-check` only read. `mkdirSync(..., {recursive:true})` on an existing folder returns
  "already exists" and needs no new rights. Nothing writes files directly in the roots.
- **The time limit.** 'exit' and 'error' are de-duplicated. A sync spawn throw rejects the promise
  and `.finally` resets `jobRunning`. The missing-database check fits first setup (database
  exists), the disaster steps (restore before the first start) and `restore` (run while stopped).
  The live service only retries, with backoff.
- **The scheduled task.** The `-Once -RepetitionInterval` trigger with no duration repeats
  indefinitely. The S4U principal works: setup-site-user grants SeBatchLogonRight. The JSON shapes
  are handled in `readProtection`. The `.env.live` paths have no quotes, so `Get-LiveSetting` is
  fine.
- **The delivered email** matches `policies.ts`: warranty and wear parts counted from delivery, the
  7-day damage rule, Reply-To `contact.email`.
- The disk-space line and the never-throwing log writes: no issues.
