# Backup vault (2026-12-10)

Owner's request: "Protect backups so the site's account can't delete them." The first design was
withdrawn (`notes/2026-12-10-pre-launch-audit-2/`): its SYSTEM task changed rights on, and deleted,
folders the site's account can write, and that account could swap one for a folder link pointing
anywhere. This design keeps SYSTEM away from anything the site's account can write. An independent
review (`review.md`) found more gaps in the first version of this design; all are fixed below.

## How it works

- `scripts/windows/backup-vault.ps1` runs every hour and at startup as SYSTEM (task
  `surronking-backup-vault`). It **only reads** `BACKUP_DIR`. It copies finished live backups into
  the vault.
- Everything in `BACKUP_DIR` is treated as hostile. A folder is copied only if it is:
  - named `nightly-...` or `pre-deploy-...`, and not a link;
  - holding exactly `surronking.db` and `backup.json`;
  - copy `live`;
  - named with the same time as its `madeAt`, which is over an hour old and not in the future;
  - under 2 GB, with `backup.json` under 64 KB.
- **Every file is opened first, then checked.** The place Windows reports for the open file must be
  exactly `<BACKUP_DIR>\<folder>\<file>`. A folder swapped for a link between the check and the
  copy is refused.
- **Only the file's main data is copied**, through a byte limit. Hidden extra streams and "sparse"
  tricks can't make a copy bigger than the limit.
- **Limits against filling the disk:** at most 5 new copies an hour, the vault stops at 20 GB, and
  at least 10 GB must stay free on the drive. Each limit reached shows as a problem on Health.
- **Each copy is named `<folder>-<fingerprint>`** (the first 12 characters of the database's
  SHA-256). A fake made earlier under a real backup's name can't keep the real one out.
- Each copy is written under a temporary name, checked against the fingerprint, then renamed.
  Copies are never replaced.
- **Deleting happens only in the vault:** nightly copies over 14 days old. Pre-deploy copies are
  kept forever.
- **The status file** (`<vault>\status\vault-status.json`) never contains names or text from inside
  a source folder. Its times are plain UTC, whatever the PC's language.
- **Who can do what:**
  - SYSTEM and administrators can change the vault (default `C:\SiteVault`, directly on the drive).
  - The owner can only read it, so a program the owner runs normally can't edit the script or
    delete copies.
  - The site's account can't open it, except the `status` folder (read only), which Health shows as
    "Backup vault".
- The task runs the copy of the script **inside the vault**, with PowerShell's full path, also on
  battery.
- `scripts/windows/install-backup-vault.ps1` (owner, once, as administrator):
  - creates the vault already locked, in one step;
  - checks it: not a link, owned by Administrators, inheriting nothing, no other accounts, the
    owner read-only;
  - copies the script in, registers the task and runs it once.
  - It refuses a folder it didn't make. `-Undo` removes the task and keeps the vault.

## What was tested (this PC, normal user, temporary folders only)

`tests/backup-vault.test.ts` runs the real script with PowerShell:

- **Copied:** real nightly and pre-deploy backups, including an old one without `kind`, each named
  with its fingerprint.
- **Skipped:**
  - a folder link named like a backup (the target was neither copied nor touched);
  - an extra file;
  - kind or time that disagrees with the name;
  - `madeAt` in the future;
  - too new;
  - stage;
  - over the size limit.
- **Status:** no name from inside a source folder appears in it.
- **Fake under a real name:** a fake was copied, deleted, then the real backup arrived under the
  same name. The real one was copied too, and an unchanged backup isn't copied twice.
- **Hidden stream:** a 3 MB hidden stream on a small file was not copied.
- **Limits:** copies per run and the vault total each stop the run with a problem.
- **Pruning:** old nightly copies are removed in the vault only; pre-deploy copies are kept.
- **Vault link:** a vault that is a folder link is refused, and nothing is written through it.
- **Times:** status times are plain UTC.
- **Open-file check** (`fp3.ps1`, scratchpad): a plain file is accepted, and a file reached through
  a folder link is refused, because Windows reports its real place.
  - Caveat: a script that kept swapping a folder for a link did not trigger the race on this PC,
    for the old version or the new. So the race itself was not reproduced; the check above is what
    closes it.

Static checks (any system):
- The copy job never changes rights.
- It deletes only in the vault.
- It checks where opened files are, and never uses `File.Copy`.
- The owner gets read-only rights.
- The installer creates the vault locked and checks it.

**Not practised:** the installer itself (it needs administrator rights). It first runs when the
owner runs it. It stops on any surprise.

## What it still does not protect against

- **The first hour.** A copy is made only after a backup is an hour old. In that hour, the site's
  account can change or delete it before it reaches the vault.
- **Fake backups.** The site's account can make fakes that look valid. They are copied (5 an hour,
  20 GB in all), and once the limit is reached Health shows a problem until old copies are removed.
- **Linked files.** A file inside a backup folder that is a hard link to another file is copied.
  Windows only lets an account make hard links to files it can already write, so this gives that
  account nothing new.
- **Administrators.** An administrator, or malware running as one, can still change the vault. The
  weekly Google Drive copy is the off-PC copy.
- **Safer still (not built).** The review's best option was to run the job as a separate account
  with few rights instead of SYSTEM.

## To put a vault copy back

As administrator:
1. Copy the folder from `C:\SiteVault\backups` into `BACKUP_DIR`.
2. Remove the `-<fingerprint>` ending from its name.
3. Run `npm run restore -- <that folder> --live`, with the owner's yes.

## After installing

Set `VAULT_DIR=C:\SiteVault` in `.env.live` and restart the live server
(`npm run live -- restart`, owner's yes). Health then shows "Backup vault".
