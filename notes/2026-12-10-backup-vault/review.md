# Review: backup vault scripts (2026-12-10)

Read-only review of `scripts/windows/backup-vault.ps1`, `scripts/windows/install-backup-vault.ps1`,
`tests/backup-vault.test.ts` and this folder's README. Threat model: the site's account
`surronking-site` is fully compromised (Modify on everything under `C:\SiteData\surronking`, can
make folders at `C:\` and in `C:\SiteData`, can make junctions, no symlink privilege).

Nothing was installed, no task was made, `C:\SiteData` and `C:\SiteVault` were not touched.
Experiments ran as the normal user in `%TEMP%\vault-review-x` (removed afterwards, junctions first).
`node --test tests/backup-vault.test.ts`: 6/6 pass.

Summary: the installer looks correct and the PowerShell 5.1 details it depends on all behave as
intended (see "Checked and fine" below). No way was found for the site's account to change or delete
vault copies, to make SYSTEM write or delete outside the vault, or to run code as SYSTEM. The
real problems: the site's account can **fill the C: drive through the SYSTEM job** (1), can
**stop real backups from ever reaching the vault and fake the Health line** (2), and can **swap
a checked folder for a junction** between the check and the copy, so SYSTEM reads another
folder (3). Item 4 is outside the site-account threat model but is a real way to gain SYSTEM.

---

## 1. HIGH: the site's account can fill the disk through the SYSTEM job (the size limit doesn't hold)

**What.** The only limit on what SYSTEM copies is "under `-MaxBackupMB` per folder". There is no
limit on the number of folders, `madeAt` is whatever the attacker writes, pre-deploy copies are
never pruned, and the size check misses data that `[IO.File]::Copy` copies anyway:
- **Alternate data streams** are copied by `CopyFile` but are not in `Length`. *Confirmed:* a
  4-byte `surronking.db` with a 5 MB stream `:hidden` reported `Length` 4; after
  `[IO.File]::Copy` the copy had `:$DATA=4 hidden=5000000`, and `Get-FileHash` (main stream only)
  still said "equal".
- **Sparse files** cost the attacker almost no disk, but the copy is written in full. *Confirmed:*
  a 300 MB sparse file (no data written) copied with `[IO.File]::Copy` became a non-sparse copy
  that used 300 MB of free space.
- **Growth after the check**: the size is measured at line 81 and the copy happens at line 122, so a
  file grown in between is copied whole (suspected; same race as item 3).

**Where.** `backup-vault.ps1:81-82` (size from `Length` only), `:89` (age from attacker-written
`madeAt`), `:122` (`[IO.File]::Copy`), `:140` (pre-deploy kept forever), `:106` (no count limit).

**Scenario.** The site's account writes 500 folders `pre-deploy-2026-12-10-1200-a1` ... each with
`backup.json` `{"copy":"live","kind":"pre-deploy","madeAt":"2026-12-01T00:00:00Z"}` and a
`surronking.db` that is a 1.9 GB sparse file (or a tiny file with a large data stream). It uses
almost no disk itself. Within the hour SYSTEM writes about 950 GB into `C:\SiteVault`, which the
site's account can neither see nor delete, and which is never pruned. C: fills up: the live site,
the nightly backup, Windows updates and the vault's own real copies all fail until an
administrator cleans it out by hand.

**Fix.**
- Copy the main stream only: open the source with `FileStream` and copy with
  `CopyTo` into a new file (this drops data streams and writes only the visible length), and
  count bytes while copying; stop at the limit.
- Check the volume's free space before each copy (for example keep at least 20 GB or 20 % free)
  and stop copying, with an error in the status, below it.
- Cap new copies per run (e.g. 3) and the vault's total size; refuse a folder whose name date is
  far from `madeAt`, or whose `madeAt` is in the future or older than the newest copy already in
  the vault for pre-deploy.
- Consider limiting pre-deploy copies kept forever to ones the owner confirms, or prune
  pre-deploy copies after N when the vault is over a size budget (owner's decision, since he asked
  to keep them forever).

## 2. MEDIUM: name squatting keeps real backups out of the vault; the Health line can be faked

**What.** A source folder is skipped when a vault folder with the same name exists (line 109).
Names are predictable (`nightly-YYYY-MM-DD-0300`, `src/lib/backup.ts:86`), and the content and
`madeAt` of what lands in the vault under that name come from the attacker. The status's `newest`
and `copies` (lines 153-161), shown on the Health page, are computed from those attacker-written
manifests.

**Where.** `backup-vault.ps1:109`, `:153-161`; `src/lib/backup.ts:86-88`.

**Scenario.** The site's account makes `nightly-2026-12-11-0300` ... `nightly-2026-12-24-0300`
now, each with a junk database and `madeAt` = two hours ago. The next run copies them all into the
vault. The attacker then deletes them from `BACKUP_DIR`, so the real nightly backups get those exact
names. Each real one is then skipped ("already in the vault"), for 14 days, *even after the owner
has cleaned up the site*. Health shows "copies: 14+, newest: a few hours ago" the whole time, so
nothing looks wrong. (The README's own limit, "in the first hour the site can change a backup",
is smaller than this: here, backups made after the attack ends are lost too.)

**Fix.** Do not use the source name alone as the vault's identity: name vault copies by
`<source name>-<SHA-256 prefix of surronking.db>` (or put each into a folder with the vault's own
timestamp), so a different source never counts as "already there". Refuse a source whose name
timestamp is in the future or does not match `madeAt` (within a few minutes, using the same clock
rule as `stamp()`). Compute `newest` from the vault's own copy time (the folder's creation time,
which SYSTEM sets), not from `madeAt`.

## 3. MEDIUM: check-then-copy race: a checked folder can be swapped for a junction (confirmed)

**What.** `Get-SkipReason` checks the folder (attributes from the `Get-ChildItem` listing at line
106, contents at line 74, manifest at line 83), then lines 120-123 open
`$folder.FullName\surronking.db` again by path. The site's account owns its backup folders and can
rename them; between the check and the copy it can move the real folder away and put a junction
with the same name in its place. SYSTEM then reads through the junction. The `Test-Link` checks on
`$Source` and `$Vault` (lines 95-96) are also made once, at the start, so `BACKUP_DIR` itself can be
swapped for a junction after them.

**Confirmed.** In `%TEMP%`, a background loop swapped a valid backup folder with a junction to a
"private" folder (holding `surronking.db` = `PRIVATE` and a valid `backup.json`) by two renames,
with random 5-60 ms waits. In 60 runs of the real `backup-vault.ps1`: **3 vault copies held
`PRIVATE`** (the junction target), 10 held the real data, the rest were skipped as links or failed
cleanly. With an opportunistic lock on `backup.json` (which fires exactly when SYSTEM reads it in
`Read-Manifest`) the attacker could win every time.

**Impact, as far as found.**
- SYSTEM copies a `surronking.db` + `backup.json` from any folder it can read into the vault. The
  site's account cannot read the vault, so this is not a read-out by itself.
- **Directory names do leak out.** If the junction points at a folder with other contents,
  `Get-SkipReason` (lines 74-78) lists it as SYSTEM and writes `holds an unexpected file (<name>)`
  or `holds a folder (<name>)` into `status\vault-status.json`, which the site's account can read.
  So it can learn the first entry of any folder SYSTEM can list (one per run per folder name).
  Error messages there can also carry paths. Not tried separately; it follows from the code and
  the confirmed swap.
- Suspected, not tried: a junction to `\RPC Control` plus an object-manager symbolic link (no
  privilege needed) makes SYSTEM open any path, including a named pipe or a `\Device\Mup` (network)
  path. Pipe impersonation should not give SYSTEM to `surronking-site` (it has no
  SeImpersonatePrivilege), but a network path makes the PC authenticate as its machine account. No
  write or delete outside the vault follows from this, because every write goes to a path built
  from `$Vault`.

**Fix (best first).**
- Run the task as its own low-rights local account (e.g. `surronking-vault`, Users only, read on
  `BACKUP_DIR`, Modify on `C:\SiteVault\backups` and `status`, nothing else; task logon type
  `S4U`, so no password is stored) instead of SYSTEM. Then a redirect can only reach what that
  account can read, and any trick in this class stops mattering. The script and `tools` stay
  admin-owned and read-only to it.
- And/or work from handles: open each source file once with `FileShare.Read`, then check on that
  handle (`GetFinalPathNameByHandle` must equal `<Source>\<name>\<file>`, attributes not a reparse
  point, one hard link, size), and copy and hash from the same open stream. Do the folder listing
  after opening. Re-run `Test-Link` on `$Source` right before each folder.
- Do not write names found inside source folders into the status: write only the source folder's
  name and a fixed reason ("unexpected contents").

## 4. MEDIUM (outside the site-account threat model): the owner's ordinary, unelevated account can change the script SYSTEM runs

**What.** `New-LockedSecurity` gives the owner's own SID FullControl, inherited by everything in
the vault, including `tools\backup-vault.ps1`. That SID is in the owner's normal, unelevated
token, so any program the owner runs without "Run as administrator" (a browser exploit, a bad npm
package, Claude Code itself) can edit the script and get SYSTEM within the hour, without a UAC
prompt. It can also delete every vault copy. The README says only "an administrator (or malware
running as one)" can change the vault; that is not true as written.

**Where.** `install-backup-vault.ps1:73-74` (`$ownerSid` FullControl), `:88` (allowed by
`Assert-Locked`), `:128` (script copied into the inherited folder).

**Scenario.** A malicious package in `npm install` (running as Max, unelevated) appends a line to
`C:\SiteVault\tools\backup-vault.ps1`. At the next hour it runs as SYSTEM.

**Confirmed** by reading the ACL the code builds (not tried: making an Administrators-owned folder
needs elevation).

**Fix.** Give the owner `ReadAndExecute` only (or nothing) on the vault; the owner can still
open it as administrator. At the very least, set `tools` (and the script file) to SYSTEM +
Administrators only, with inheritance turned off, and check that in `Assert-Locked`. Update the
README sentence.

## 5. LOW: a huge `backup.json` is read whole as SYSTEM every hour

**What.** `Read-Manifest` reads `backup.json` with `Get-Content -Raw` and `ConvertFrom-Json`;
only the folder total (up to 2 GB) limits it. A 1.9 GB `backup.json` means a ~4 GB string and a
JSON parse in a SYSTEM process every hour (memory pressure; the failure is caught and reported as
"not readable").
**Where.** `backup-vault.ps1:57`, `:83`. Suspected (not tried, to avoid using that much memory).
**Fix.** Skip a folder whose `backup.json` is over, say, 64 KB before reading it.

## 6. LOW: status times depend on SYSTEM's culture

**What.** `ToString('yyyy-MM-ddTHH:mm:ssZ')` uses the current culture's time separator for `:`.
**Where.** `backup-vault.ps1:159`, `:161`.
**Confirmed:** with culture `fi-FI` it printed `2026-12-10T22.19.13Z`, which `Date.parse` in
`readVaultStatus` rejects, so Health would say "unreadable". With en-US (the likely system locale
here) it is fine.
**Fix.** `ToString('yyyy-MM-ddTHH:mm:ssZ', [Globalization.CultureInfo]::InvariantCulture)`, or
`ToString('o')`.

## 7. LOW: the task does not run on battery power

**What.** `New-ScheduledTaskSettingsSet` defaults `DisallowStartIfOnBatteries` and
`StopIfGoingOnBatteries` to `True` (*confirmed* on this PC). On a laptop, or a desktop on a UPS
that reports as a battery, copies stop.
**Where.** `install-backup-vault.ps1:136`.
**Fix.** Add `-AllowStartIfOnBatteries -DontStopIfGoingOnBatteries`.

## 8. LOW: a vault path under a folder the site's account controls is not refused

**What.** The installer refuses a vault inside `BACKUP_DIR` only. A path like
`C:\SiteData\vault` or `C:\SiteData\surronking\vault` is accepted. If the site's account owns an
ancestor it can rename it and put a junction in its place after the job's one-time `Test-Link`
(item 3), and then SYSTEM's writes and the prune's `Remove-Item -Recurse` land wherever it points.
The default `C:\SiteVault` is safe (its parent is `C:\`).
**Where.** `install-backup-vault.ps1:60-62`; `backup-vault.ps1:95`.
**Fix.** Require the vault's parent to be a drive root (or check that every ancestor is owned by
SYSTEM/Administrators/TrustedInstaller and grants the site's account no write), both in the
installer and at the start of each job run.

## 9. LOW (hardening): the task starts `powershell.exe` by name

**Where.** `install-backup-vault.ps1:133`.
**Fix.** Use the full path `"$env:SystemRoot\System32\WindowsPowerShell\v1.0\powershell.exe"`, so
a writable folder ever added to the system PATH cannot supply it. Also `TrimEnd('\')` on
`$Source` and `$Vault` before quoting them in `$arguments` (line 132): a value ending in `\` would
turn `\"` into an escaped quote and break the arguments.

---

## Checked and fine

- **Variable-name collisions (the earlier bug class):** no dot-sourcing in either script; no
  variable matches an automatic variable (`$errors` is not `$Error`, `$arguments` is not `$args`,
  `$principal`/`$taskPrincipal`, `$owner`/`$ownerSid` are distinct). Function parameters `$Folder`,
  `$File` shadow script-scope `$folder`, `$file` only inside the functions, harmlessly; `$s` and
  `$sid` in `New-LockedSecurity` are local.
- **`New-ScheduledTaskTrigger -Once -RepetitionInterval` without `-RepetitionDuration`:** builds a
  trigger with `Interval=PT1H` and an empty `Duration`, which Task Scheduler treats as "indefinitely"
  (confirmed object; not registered).
- **`New-ScheduledTaskPrincipal -UserId SYSTEM -LogonType ServiceAccount -RunLevel Highest`:** valid
  (confirmed object).
- **`[IO.Directory]::CreateDirectory(string, DirectorySecurity)`:** exists in PowerShell 5.1's .NET
  Framework (confirmed). Setting the owner to Administrators is allowed from an elevated token
  (Administrators carries the owner flag). If someone makes the folder first, `CreateDirectory`
  returns it silently, but `Assert-Locked` then refuses it (owner would be the site's account,
  which cannot make Administrators the owner, or it is a link).
- **SID comparisons** in `Assert-Locked` (`-ne`, `-notcontains` on `SecurityIdentifier`) work
  (confirmed).
- **`Set-Acl` on `status`:** `Get-Acl` returns owner Administrators (the default owner for things
  made by an elevated administrator) and the access list; writing it back from an elevated
  session is allowed. The site's account gets read only there. Opening the full path to
  `status\vault-status.json` works without list rights on `C:\SiteVault` (bypass traverse
  checking, held by everyone); `readVaultStatus` only does `readFileSync` on that full path.
- **Time parsing:** in PowerShell 5.1 `ConvertFrom-Json` leaves `"2026-12-10T09:00:13.845Z"` as a
  string; the `Parse` with `AssumeUniversal|AdjustToUniversal` gives `2026-12-10T09:00:13.845Z`,
  Kind Utc (confirmed). Comparisons are UTC against UTC.
- **JSON output:** empty lists come out as `[]`, one-item lists as `["x"]`, `$null` as `null`
  (confirmed); written without BOM, then moved into place.
- **Writes and deletes:** every write and `Remove-Item` uses a path built from `$Vault`, which the
  site's account cannot write; the source is only read. The installer refuses an existing
  `C:\SiteVault` it did not make (needs `vault.txt` and an Administrators/SYSTEM owner, which the
  site's account cannot set).
- **Project folder:** `setup-site-user.ps1` denies the site's account write/delete under
  `C:\Projects`, so it cannot change the script or `.env.live` before the installer copies or reads
  them.
