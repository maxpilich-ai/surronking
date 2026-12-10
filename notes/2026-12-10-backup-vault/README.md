# Backup vault (2026-12-10)

Owner's request: "Protect backups so the site's account can't delete them." The first design was
withdrawn (`notes/2026-12-10-pre-launch-audit-2/`): its SYSTEM task changed rights on, and deleted,
folders the site's account can write, and that account could swap one for a folder link pointing
anywhere. This design keeps SYSTEM away from anything the site's account can write.

## How it works

- `scripts/windows/backup-vault.ps1` runs every hour and at startup as SYSTEM
  (task `surronking-backup-vault`). It **only reads** `BACKUP_DIR`. It copies each finished live backup
  into the vault and never replaces a copy already there.
- A backup is copied only if it looks exactly right:
  - a `nightly-...` or `pre-deploy-...` folder, not a link;
  - holding only `surronking.db` and `backup.json`, both plain files;
  - copy `live`, made over an hour ago, under 2 GB.
  Anything else is skipped and named in the status.
- Each copy is written under a temporary name, checked byte for byte, then renamed.
- Old nightly copies (over 14 days) are removed **in the vault only**. Pre-deploy copies are kept
  forever.
- The vault (default `C:\SiteVault`) can be opened only by SYSTEM, administrators and the owner. The
  site's account can read only `status\vault-status.json`, which the Health page shows as
  "Backup vault".
- The task runs the copy of the script **inside the vault**, so no other account can change it.
- `scripts/windows/install-backup-vault.ps1` (owner, once, as administrator) makes the vault already
  locked (in one step), checks it, copies the script in, registers the task and runs it once.
  `-Undo` removes the task and keeps the vault.

## What was tested (on this PC, as a normal user, temporary folders only)

`tests/backup-vault.test.ts` runs the real script with PowerShell:

- **Copied:** the real backups, with the right contents.
- **Skipped, and named in the status:**
  - a folder link named like a backup, pointing at a private folder (the target was neither
    copied nor touched);
  - a fake backup with an extra file;
  - a backup that is too new;
  - stage backups;
  - a backup whose name and kind disagree;
  - a backup over the size limit.
- **Never changed:** the backup folder. Nothing was added, changed or removed.
- **Kept:** an existing vault copy is never replaced, even when the source changed. Pre-deploy copies
  are kept.
- **Removed:** old nightly copies, in the vault only.
- **Refused:** a vault that is a folder link. Nothing was written through it.

Static checks (any system):
- The copy job never changes rights or owners.
- It deletes only in the vault.
- The installer creates the vault locked, checks it, and runs the script from inside the vault.

**Not practised:** the installer itself. It needs administrator rights, so it runs for the first
time when the owner runs it. It stops on any surprise: an existing folder it didn't make, a link,
the wrong owner, or extra rights.

## What it does not protect against

- A copy is made only after a backup is an hour old. In that hour, the site's account could
  change or delete it before it reaches the vault.
- The site's account can still fill `BACKUP_DIR`. The vault skips folders that look wrong and
  anything over 2 GB.
- An administrator (or malware running as one) can still change the vault. The weekly Google Drive
  copy is the off-PC copy.

## To put a vault copy back

As administrator:
1. Copy the folder from `C:\SiteVault\backups` into `BACKUP_DIR`.
2. Run `npm run restore -- <that folder> --live`, with the owner's yes.

## After installing

Set `VAULT_DIR=C:\SiteVault` in `.env.live` and restart the live server
(`npm run live -- restart`, owner's yes). Health then shows "Backup vault".
