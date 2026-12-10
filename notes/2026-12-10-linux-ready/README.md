# Module 13 item 5: is the site ready to move to Linux? (2026-12-10)

Report and plan only: nothing was changed (handbook rule 10: the app runs on Windows, Mac and
Linux; OS-specific code only in `scripts/`). Checked against the code at commit `abc50b8`.

**Short answer: yes.** The app itself has no Windows-only code. What is Windows-only is how it is
started and kept running (the Task Scheduler task, `scripts/windows/`), the off-PC copy (Google
Drive for desktop has no Linux version) and where the keys live (Windows user variables). Each
has a Linux replacement below.

## 1. Windows-only code

Searched `src/`, `tools/`, `tests/`, `scripts/`, `astro.config.mjs` and `package.json` for
platform checks, `.exe`, PowerShell, Windows folders and drive letters.

| Where | What | On Linux |
| --- | --- | --- |
| `scripts/windows/install-live-task.ps1`, `uninstall-live-task.ps1` | the `surronking-live` Task Scheduler task | not used; the systemd unit below does the same job |
| `scripts/live-service.mjs` `rights()` | asks Windows' `whoami.exe` for the rights level | already has a Linux branch: "rights: normal user", or "ROOT (should never be)" |
| `scripts/browser-check.mjs` `browserPath()` | Edge/Chrome paths; `--inprivate` only on Windows | already lists `/usr/bin/microsoft-edge`, `google-chrome`, `chromium`, `chromium-browser` |
| `tests/stage-env.test.ts` | the text `C:\Windows` as a made-up PATH value | only a string in a test; passes anywhere |
| `src/lib/config.ts` | error messages give Windows example paths (`DATA_DIR`'s also gives `/var/lib/surronking/live`) | wording only |

Nothing outside `scripts/` calls the operating system. Other things that could differ:

- **Paths** are always built with `path.join`/`path.resolve`; data, backups and temp folders come
  from settings or `os.tmpdir()`.
- **Upper and lower case.** Linux treats `Photo.webp` and `photo.webp` as two names; Windows does
  not, so a mismatch would only show after the move. `case-check.mjs` (this folder) compared 333
  paths (every relative import, every `/photos/...` path, every photo in `products.ts`) with the
  real file names letter for letter: all match. No photo file name has a capital letter.
- **Time.** Chicago times come from `Intl` with `America/Chicago`, stored times are UTC: the
  server's own time zone does not matter (keep its clock synced).
- **Stopping.** systemd stops a service with SIGTERM. `scripts/live-service.mjs` and
  `src/start.ts` both handle it and stop cleanly (requests in progress finish, up to 10 s).
- **Node.** The app runs `.ts` files directly and uses `node:sqlite`: it needs the same Node line
  as the PC (26, `node -v` = v26.14.0 today), not Ubuntu's own older `nodejs` package.

## 2. Every setting and key

Settings (not secret, in `.env.live` etc.; the only names the secret scan allows):

| Name | Live now (PC) | Live on Linux |
| --- | --- | --- |
| `SITE_COPY` | `live` | `live` |
| `HOST` | `127.0.0.1` | `127.0.0.1` (only `cloudflared` on the same machine talks to it) |
| `PORT` | `8080` | `8080` |
| `DATA_DIR` | `C:\SiteData\surronking\live` | `/var/lib/surronking/live` |
| `SITE_URL` | `https://surronking.com` | same |
| `MAIL_MODE` | `send` | `send` |
| `ALLOWED_HOSTS` | `surronking.com,www.surronking.com,new.surronking.com,localhost,127.0.0.1` | same |
| `BEHIND_CLOUDFLARE` | `1` | `1` |
| `BACKUP_DIR` | `C:\SiteData\surronking\backups` | `/var/lib/surronking/backups` |
| `OFFSITE_DIR` | not set yet (Google Drive) | not set; see "Off-PC copy" below |

Keys (secret; environment variables only, never in a project file; listed by name only):

| Name | Used by | Needed on the Linux server |
| --- | --- | --- |
| `SK_STRIPE_SECRET_KEY`, `SK_STRIPE_WEBHOOK_SECRET` | live checkout and webhook (`src/lib/stripe.ts`); not set yet, on purpose | yes, at go-live |
| `SK_STRIPE_TEST_SECRET_KEY`, `SK_STRIPE_TEST_WEBHOOK_SECRET` | stage and dev only | no (stage stays on the PC) |
| `SK_MATON_KEY` | all email (`src/lib/mail.ts`) | yes |
| `CLOUDFLARE_API_KEY`, `CLOUDFLARE_EMAIL`, `CLOUDFLARE_ACCOUNT_ID` | `scripts/cf.mjs` (read-only checks, run by hand) | no: keep them off the server |
| the tunnel token | `cloudflared`'s own service, not our code | yes, given to `cloudflared service install` once |

Names the code sets or reads for itself: `ASTRO_NODE_AUTOSTART` (set by `src/start.ts`),
`SERVICE_TEST_JOBS` (stage test mode of the service), `SystemRoot` (Windows only, `rights()`).

## 3. Everything written to disk

| What | Where | Inside DATA_DIR? |
| --- | --- | --- |
| The database `surronking.db` with `-wal` and `-shm` (orders, accounts, sessions, messages, mail log, visit totals, login failures, action log) | `DATA_DIR` | yes |
| Service files: `status.json`, `request.txt`, `service.lock`, `start-log.txt`, `jobs.json`, `logs/server-<day>.txt` (30 days) | `DATA_DIR/service/` | yes |
| Backups `pre-deploy-*`, `nightly-*` (14 days), `stage-*`, and `replaced-*` after a restore | `BACKUP_DIR` | no, on purpose: `config.ts` refuses a `BACKUP_DIR` inside `DATA_DIR` |
| Weekly off-PC copy | `OFFSITE_DIR` | no, on purpose (must be its own folder) |
| Restore test: a copy of the newest backup, deleted at the end | the system temp folder (`os.tmpdir()`) | no; temporary |
| Browser walk: a fresh browser profile (deleted), screenshots | temp folder; `check-shots/` in the project (git-ignored) | no; stage only, never customer data |
| Build output | `dist/`, `dist-stage/`, `node_modules/.astro/` in the project | no; code and pages, never customer data |
| Contact form limit (5 an hour) and repeat check | memory only (start again empty after a restart); login lockouts are in the database | n/a |

Astro's sessions ("Enabling sessions with filesystem storage") are unused, so they write nothing;
if they are ever used, their storage must point inside `DATA_DIR`. Nothing with customer data is
written outside `DATA_DIR` except the backups (by design) and the restore test's temporary copy
(deleted after each test).

## 4. The move, step by step (Ubuntu Server 26.04 LTS)

Before each step that uses Node's, Cloudflare's or Ubuntu's commands, check their current docs
(handbook rule 6): the commands below are the shape, not a promise.

### A. Prepare the server (visitors notice nothing)

1. Ubuntu Server LTS, updates on: `sudo apt update && sudo apt full-upgrade`, then
   `sudo apt install unattended-upgrades git sqlite3`. Clock: `timedatectl` shows "synchronized: yes".
2. Firewall: `sudo ufw allow OpenSSH && sudo ufw enable`. Nothing else is opened: the site
   listens on 127.0.0.1 and the tunnel connects outwards.
3. Node 26 LTS from nodejs.org's official Linux packages (NodeSource) so `node -v` matches the
   PC. Not Ubuntu's `nodejs` package (too old for `.ts` files and `node:sqlite`).
4. A user with no login that owns the site: `sudo adduser --system --group --home /srv/surronking surronking`.
5. Folders, readable only by that user:
   `sudo install -d -o surronking -g surronking -m 700 /var/lib/surronking /var/lib/surronking/live /var/lib/surronking/backups`.
6. The code: `sudo -iu surronking`, then `git clone https://github.com/<owner>/surronking.git
   /srv/surronking/app`, `cd /srv/surronking/app`, `npm ci`, `npm run build`.
7. `.env.live` in `/srv/surronking/app` with the Linux values from section 2 (no keys).
8. The keys, outside the project, readable only by root (systemd reads the file before it
   switches to the `surronking` user, so the site's own user cannot read the file):
   `sudo install -d -m 700 /etc/surronking`, then `sudo nano /etc/surronking/keys.env` with
   lines `SK_MATON_KEY=...` (and later the live Stripe keys), `sudo chmod 600 /etc/surronking/keys.env`.
   **The owner types the values; Claude never sees them.** This is a file, but outside the project
   and never in Git, which is how Linux services are given keys; the owner decides (the rule "keys
   never in a file" was written for the project folder and Windows).
9. The service file `/etc/systemd/system/surronking-live.service` (below), then
   `sudo systemctl daemon-reload`. Do not start it yet.
10. `cloudflared` from Cloudflare's own apt repository (`pkg.cloudflare.com`). Do not install the
    tunnel service yet.

### B. Rehearse on the server (visitors notice nothing)

1. Copy the newest PC backup folder (`npm run backup -- linux-rehearsal` on the PC) to
   `/var/lib/surronking/backups/` (`scp -r`), owned by `surronking`.
2. As `surronking`: `npm run restore-test`. It opens the backup in a temporary folder with every
   key removed and checks pages and counts. This proves Node, the build and the data work here.
3. Practise the service with an empty test data folder only if wanted; never with
   `MAIL_MODE=send` and the real keys while the PC is still live (it would send real email).

### C. Switch-over (owner's yes; about 15 minutes; checkout and contact unavailable meanwhile)

1. PC: `npm run backup -- linux-move`, then `npm run live -- stop`.
2. PC, admin PowerShell: `Disable-ScheduledTask -TaskName surronking-live` (it stays installed for
   the way back), and `Stop-Service cloudflared; Set-Service cloudflared -StartupType Manual`.
   **The PC's tunnel connector must be off before the server's starts.** Both connected to the
   same tunnel would share visitors between two machines with two different databases.
3. Copy `C:\SiteData\surronking\backups\` (all of it: release backups are kept forever) to the
   server's `/var/lib/surronking/backups/`.
4. Server, as `surronking`: `npm run restore -- <linux-move folder> --live` (the data folder is
   empty, so nothing is replaced).
5. Server: `sudo systemctl enable --now surronking-live`, then as `surronking`:
   `npm run live -- status` and `npm run live-check` (counts equal the `linux-move` backup).
6. Server: `sudo cloudflared service install <token>` with the token from Cloudflare's tunnel page
   (same tunnel `surronking-pc`, so DNS, Access and the route `→ http://localhost:8080` stay as
   they are; no Cloudflare change). Rename the tunnel later if wanted (owner's yes).
7. From anywhere: `npm run live-check -- --outside`, open the site, a test contact message (owner's
   yes, it sends real email), the Health page.
8. Nothing changes at Stripe or Maton: same web address for the webhook, same keys.

### D. Way back (rollback), at any time in the first two weeks

1. Server: `sudo systemctl stop cloudflared surronking-live`.
2. If orders or messages came in on the server: as `surronking`, `npm run backup -- rollback`, copy
   that folder to the PC's `C:\SiteData\surronking\backups\`, and on the PC
   `npm run restore -- <rollback folder> --live`.
3. PC, admin PowerShell: `Set-Service cloudflared -StartupType Automatic; Start-Service cloudflared`,
   `Enable-ScheduledTask -TaskName surronking-live`, then `npm run live -- start` and
   `npm run live-check`.
4. Leave everything on the PC installed and untouched for those two weeks.

### E. After the move

- **Release routine:** stage and `npm run check` stay on the PC (they need a browser, the Stripe
  CLI and the test keys). Push `main`, then on the server as `surronking`: `git pull`,
  `npm run backup -- <name>`, `npm run live -- stop`, `npm ci`, `npm run build`,
  `npm run live -- start`, `npm run live-check`.
- **Logs:** `DATA_DIR/service/start-log.txt` and `logs/` as now; systemd's own:
  `journalctl -u surronking-live`.
- **Off-PC copy:** Google Drive for desktop has no Linux version. Use `rclone` (Google Drive
  supported) on a daily systemd timer: `rclone copy /var/lib/surronking/backups gdrive:surronking-backups`
  into the same Drive folder, leaving `OFFSITE_DIR` unset (or point `OFFSITE_DIR` at a folder that
  rclone uploads). Owner's choice at move time.
- **Updates:** monthly `sudo apt full-upgrade` (with unattended security updates in between) and
  the monthly package check of `npm outdated` already on the security list.

### The service file

```ini
# /etc/systemd/system/surronking-live.service
[Unit]
Description=surronking.com live copy (scripts/live-service.mjs)
After=network-online.target
Wants=network-online.target

[Service]
Type=simple
User=surronking
Group=surronking
WorkingDirectory=/srv/surronking/app
# The keys (owner-typed, root-only file, outside the project).
EnvironmentFile=/etc/surronking/keys.env
ExecStart=/usr/bin/node scripts/live-service.mjs
Restart=always
RestartSec=5
# The service and the server both stop cleanly on SIGTERM (up to 10 s for requests).
KillSignal=SIGTERM
TimeoutStopSec=30
# Safety: the site cannot change its own code or the system, only its data.
NoNewPrivileges=yes
PrivateTmp=yes
ProtectSystem=strict
ProtectHome=yes
ReadWritePaths=/var/lib/surronking
UMask=0077

[Install]
WantedBy=multi-user.target
```

The service keeps doing what it does on Windows: starts and restarts the server, the start log,
`npm run live -- stop|start|restart` (run as `surronking`), and the 3 AM backup, weekly off-PC
copy and monthly restore test. `ProtectSystem=strict` makes the project folder read-only for the
site; builds are run by hand as `surronking`, outside the service. If `OFFSITE_DIR` is ever set,
add its folder to `ReadWritePaths`.

## Found on the way (not changed)

- When the service itself is ended, it stops the server cleanly but does not stop a job that is
  running at that moment (for example a restore test on port 8082). On Linux systemd ends the
  whole group anyway. On Windows a restore test could be left running until it finishes by itself
  (it always stops its test server at the end). Small; can be tidied in a later change.
