# Module 13 item 1: the live site starts by itself (2026-12-09/10)

Goal (handbook Module 13): the live copy starts when the PC starts, before anyone logs in,
starts again if it stops, runs as the owner's normal user (never administrator), writes a start
log, and stops cleanly for a release.

## Checked first

- Account `PILIPC\Max`: a local account in the Administrators group; Claude's shell is not
  elevated. The keys (`SK_MATON_KEY`, Stripe test keys, `CLOUDFLARE_*`) are **user-level**
  environment variables, so the site must run as this user with its profile loaded.
- The tunnel (`cloudflared`) is already a Windows service, Automatic, Running (Module 5).
- Power plan "High performance": sleep and hibernate are off (never), so the PC stays reachable.
- Microsoft's docs (2026-12-09): "Only a member of the Administrators group can create a task
  with a boot trigger" (BootTrigger). Logon type S4U: "no password is stored by the system and
  there is no access to either the network or encrypted files", so it cannot reach Stripe or
  Maton. Hence logon type **Password**, which needs the owner's Windows password once.
- `@astrojs/node`: no stop handling of its own; its `stop()` cuts every connection at once.
  `ASTRO_NODE_AUTOSTART=disabled` plus the exported `startServer()` give us the server to stop
  gently.

## Built

- `src/start.ts`: starts the server itself and stops **cleanly** on Ctrl+C, a stop signal, the
  message "stop" from the service, or the service going away: no new requests, the ones in
  progress finish (up to 10 s), then exit.
- `scripts/live-service.mjs`: the service. Starts `node --env-file=.env.live src/start.ts`,
  restarts it after an unexpected stop (5 s, doubling to 60 s), one service at a time (lock
  file), start log and server logs in `DATA_DIR\service\` (Chicago time; server logs kept 30
  days). `node scripts/live-service.mjs stage` runs the same for stage (live keys removed).
- `npm run live -- status|stop|start|restart [--stage]` (`tools/live.ts`, `tools/live-control.ts`):
  talks to the service through files in `DATA_DIR\service\`; waits until the copy is stopped, or
  running with `/healthz` ok.
- `scripts/windows/install-live-task.ps1` (owner runs it once in an administrator PowerShell;
  asks for the Windows password) and `uninstall-live-task.ps1`. Task `surronking-live`: boot
  trigger with 30 s delay, logon type Password, run level LeastPrivilege (normal rights), no time
  limit (`PT0S`), restart on failure every minute, ignore a second start, runs on battery.
  Checked without installing: PowerShell parse errors 0; the task XML parses, with BootTrigger,
  Password, LeastPrivilege, `"C:\Program Files\nodejs\node.exe" scripts\live-service.mjs`, PT0S.

## Tests on stage (the service in stage mode)

| Test | Result |
| --- | --- |
| Status | service and server running, `/healthz` ok; start log lists the live keys as missing on stage, as intended |
| A second service | refused: "another one is already running" |
| Clean stop during a request (`slow-request.mjs`: an empty contact form sent over 3 s, refused and not saved) | stop asked at +1 s; the request got its answer (400) after 3.4 s; then "stopped cleanly" |
| A request slower than 10 s | the stop waited 10 s, then closed it ("still busy after 10 seconds") |
| Server ended hard (`Stop-Process`) | start log: "STOPPED UNEXPECTEDLY ... starting again in 5 s"; running again 5 s later, `/healthz` ok |
| `restart` | running again, `/healthz` ok |
| Service ended hard | its server stopped too; nothing left on port 8081 |

`npm run check` (full, fresh stage build): 0 type errors, 202 tests, no secrets, 7 browser files
clean, all browser walk steps ok.

## Still to do (with the owner)

1. Owner runs the install script (administrator PowerShell, Windows password).
2. With the owner's yes: stop the hand-started live copy, `Start-ScheduledTask surronking-live`,
   `npm run live -- status`, `npm run live-check`.
3. The real test: restart the PC, do not log in, open new.surronking.com from the phone; then
   `npm run live -- status` and the start log.

## Switch-over (2026-12-10, owner's yes)

- Owner ran the install script. Task `surronking-live`: user Max, logon type Password, run level
  Limited, boot trigger with 30 s delay, `"C:\Program Files\nodejs\node.exe"
  scripts\live-service.mjs` in `C:\Projects\surronking`.
- Stopped the hand-started live copy, `Start-ScheduledTask surronking-live`. Start log: "server
  started ... keys: SK_MATON_KEY set, SK_STRIPE_SECRET_KEY missing, SK_STRIPE_WEBHOOK_SECRET
  missing" (the user's environment loads; live Stripe keys wait for go-live on purpose).
  `npm run live -- status`: running, `/healthz` ok. `npm run live-check`: all 6 checks ok.
- A non-elevated window cannot look into the task's processes (they run in the background
  "Services" session), so the service now writes its user and rights level into the start log
  at every start (Windows' `whoami /groups`: medium integrity = normal rights). Tried on stage:
  "as user Max, rights: normal (medium integrity, not administrator)". The live line appears at the
  next start (the PC-restart test).

## The real PC-restart test (owner, 2026-12-10)

- The owner restarted the PC twice (Windows shutdown events at 01:16 and 01:19); boot at 01:19:56.
- Start log: "service started for the live copy (process 12304)" at 01:20:40, 44 s after boot
  (the task's 30 s delay), without a login, then "server started (service start)" with
  `SK_MATON_KEY set`. `npm run live -- status`: running. The site opened on the owner's phone.
- `npm run live-check`: all passed, counts unchanged. `cloudflared`: Running, Automatic.
- **Found: the service runs with administrator rights.** Start log: "rights: ADMINISTRATOR (high
  integrity; should never be)". The task is set to `RunLevel=Limited` (LogonType Password, user
  Max), and UAC is on (`EnableLUA=1`), yet the processes it starts get the full administrator
  token: the owner's Windows account is in the Administrators group, and Windows does not give a
  stored-password task of an administrator the reduced token. The handbook box "The server process
  is not running as administrator" is therefore not ticked. Not fixed yet: the fix (a separate
  standard Windows user for the site) needs the owner's decision.
- The nightly jobs loaded with this start (code from f269f8d onward); the first run is due at 3 AM.

## Moving the task to its own ordinary account (2026-12-10)

`scripts/windows/setup-site-user.ps1` (owner runs it in an administrator window) creates the
local account `surronking-site` (only in Users, password never expires, hidden from sign-in),
stops it changing `C:\Projects`, reinstalls the task for it (`install-live-task.ps1 -User
-Password`), copies `SK_MATON_KEY` (and the live Stripe keys once set) from the owner's
variables into the account's (never shown), and restarts.

- Run 1 stopped at step 1: a Windows account description may have 48 characters, ours had 77.
  Nothing was created. Fixed (b90e457).
- Run 2: steps 1 to 4 worked (account, rule, clean stop, task reinstalled), then the task never
  started (Last run still the boot run, result 0x41306 = the earlier stop). Live was down about
  two minutes; Claude started `scripts/live-service.mjs` by hand as the owner (normal rights,
  "rights: normal (medium integrity, not administrator)"), live-check passed.
  Causes found in the script (Windows' own logs need an administrator window, so not confirmed
  there; the script now prints them if it happens again):
  1. A new ordinary account lacks "Log on as a batch job", which a task that runs while nobody
     is logged in needs; registering the task does not add it. The script now grants it with
     `secedit` (that right only) and checks it took.
  2. The read-only rule used icacls' short code `W`, which also denies "synchronize", needed
     just to open a folder or start a program, so node could not have started in
     `C:\Projects\surronking`. Now only `WD,AD,WEA,WA,D,DC` (write, add, attributes, delete).
  Also: step 3 now ends a hand-started service too (it holds the lock), and Task Scheduler's
  history log is switched on.
- Run 3 stopped at step 2b: "Windows did not accept the 'Log on as a batch job' right". Live
  was untouched (step 3 never ran; live-check passed after). Windows edition: Pro 26H2, so not
  a Home limit (Pro has secpol.msc and the same rights). Found:
  1. The step 2 rule still blocked "Synchronize" (`Get-Acl`: Deny mask 0x110156): icacls adds
     Synchronize to every rule it writes, even with WD,AD,WEA,WA,D,DC. Step 2 now writes the
     rule with .NET (`FileSystemAccessRule` leaves Synchronize out of a deny rule; checked in
     memory: mask 0x10156), access list only, removing any earlier rule for the account, and
     checks the result (one deny rule, no Synchronize).
  2. Step 2b's check read secedit's text export, which can name an account instead of giving
     its SID, so the check may have missed a right that was granted (whether secedit's change
     took could not be read from a normal window: both secedit export and Windows' rights list
     need an administrator). Step 2b now grants and checks through Windows' own security-policy
     functions by SID (`scripts/windows/account-rights.ps1`, `LsaAddAccountRights` /
     `LsaEnumerateAccountRights`), prints the rights before and after, and if it still fails
     stops before touching the live site and shows how to give the right by hand in secpol.msc.
- **Run 4 worked (2026-12-10 01:50).** Start log: "service started for the live copy (process
  5420), as user surronking-site, rights: normal (medium integrity, not administrator)", then
  "server started ... keys: SK_MATON_KEY set". `npm run live -- status`: running;
  `npm run live-check`: all passed, counts unchanged. The rule on `C:\Projects`: one Deny rule,
  mask 0x10156 (no Synchronize). `surronking-site` is not in Administrators. Live was down about
  10 seconds for the switch.
- **From now on:** the site's keys live in the `surronking-site` account's variables. When a key
  is added or changed in the owner's variables (the live Stripe keys at go-live), run
  `setup-site-user.ps1` again in an administrator window (it reuses the account, asks its
  password once and copies the keys), which also restarts the site.

## Second PC restart, now as surronking-site (owner, 2026-12-10)

Boot 01:55:29. The owner's first try on the phone showed Cloudflare error 1033 ("tunnel not
connected"); a few minutes later the site loaded. Read-only check of the logs and of Cloudflare's
API (tunnel connections):

| Time | What |
| --- | --- |
| 01:55:29 | boot finished |
| 01:55:45 | `cloudflared` service starts; ends a second later (System log 7031: "terminated unexpectedly") because the network is not up yet |
| 01:55:48 / 53 | network connected (NetworkProfile log) |
| 01:56:06 | Windows restarts `cloudflared` (its recovery setting: restart after 20 s) |
| 01:56:07 | tunnel connected (Cloudflare API: 4 connections, ord12 and msp01, opened 07:56:07Z to 07:56:09Z), status healthy |
| 01:56:13 | site started as `surronking-site`, "rights: normal (medium integrity, not administrator)", SK_MATON_KEY set |

So the site was reachable about 44 s after boot. Error 1033 means Cloudflare had no tunnel
connection: any visit in the first ~40 s after boot gets it (between 01:56:07 and 01:56:13 it
would have been a 502). Nothing to fix. Optional, a few seconds each (owner's choice, admin
window): `cloudflared` recovery delay 20 s to 5 s (`sc.exe failure cloudflared reset= 86400
actions= restart/5000`), and the task's 30 s start delay. The uptime monitor (go-live) should
alert only after two failed checks in a row, so a restart does not count as an outage.
