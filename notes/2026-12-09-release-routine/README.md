# Module 12 part A: the release routine (2026-12-09)

The handbook's routine (Module 12, "Ship safely") as commands. Part B, go-live day, waits: the
owner wants a full pre-launch audit first.

Owner's decisions: backups in `C:\SiteData\surronking\backups` for now (an off-PC copy in Module
13); keep all backups; check whether a clean stop is simple, else leave it for Module 13.

## Commands

| Command | What it does |
| --- | --- |
| `npm run stage` | Builds into `dist-stage/` (never touches `dist/`, which live runs from, so stage can be rebuilt while live runs) and starts stage on 8081. Every key except the two Stripe **test** keys is removed from its environment (Stripe live, Maton, Cloudflare, anything named like a key or password); the names removed are printed. Refuses if 8081 is in use. `tools/stage.ts`, `tools/stage-env.ts`. |
| `npm run check` | `check-code` (typecheck, tests, secret scan), then `tools/build-scan.ts`, then `scripts/browser-check.mjs`. |
| `npm run check-code` | The old `npm run check`, for quick runs while working (no stage needed). |
| `npm run backup -- <name>` | SQLite online backup of the live data into `BACKUP_DIR\pre-deploy-<date>-<time>-<name>` (`--stage`: `stage-...`). Then checks the copy: SQLite's page check, the same row counts as the data folder, exactly 2 files, size above zero. `backup.json` holds when, version and counts (no customer data). `src/lib/backup.ts`, `tools/backup.ts`. |
| `npm run restore -- <folder> --stage\|--live` | Puts a backup back. Refuses while that copy is running, refuses a damaged backup, and **moves** the replaced data into `BACKUP_DIR\replaced-<date>-<copy>` (nothing is deleted). `--live` only with the owner's yes. |
| `npm run live-check` | Read-only checks of the running live copy: `/healthz` ok, 16 key pages 200, `/team` asks for the login, an unknown order is 404, the contact form refuses empty fields with the right message (nothing saved or sent), and orders/accounts/messages/mail log are not fewer than in the last live backup. Until go-live it asks the server on this PC with `Host: surronking.com` (Access blocks outside checks of new.surronking.com); `-- --outside` uses https://surronking.com. |

`BACKUP_DIR` is a new non-secret setting in `.env.live` (allowed by the secret scan; checked by
`config.ts`: full path, not inside `DATA_DIR`). The Health page's Backup line now shows the last
live backup: problem if none, "check" if older than 7 days (`BACKUP_CHECK_DAYS`).

## The checks in `npm run check`

1. **Build scan** (`tools/build-scan.ts`): fails if any file in `src/`, `public/` or the config is
   newer than the stage build ("run npm run stage again"), then scans every text file in
   `dist-stage/client` for key shapes, the values of key variables on this PC, and server-only code
   (`findServerCode` in `tools/secrets.ts`: `node:` modules, `process.env`, database and password
   code, key variable names, the Maton address, Stripe server calls, any Gmail address).
2. **Browser walk** (`scripts/browser-check.mjs`, headless Edge, InPrivate), at 390 and 1440 wide:
   home (4 bikes) → bike page, pick another colour → Buy → Stripe test checkout with 4242… →
   our confirmation page showing the payment received → contact form refuses empty fields → (phone
   only) contact form sends one message → `/team` asks for the login, log in, Orders, log out, locked
   again. Fails on any script error, console error, failed file or 5xx on our pages, and scans each
   page's HTML like the build scan. It starts and stops Stripe's forwarder (`stripe listen`, output
   never printed) and a temporary stage team login (deleted at the end, even on failure). Before
   walking it confirms stage runs the current `dist-stage` build. Screenshots: `check-shots/`
   (git-ignored, replaced each run). About 30 to 50 seconds.

Each run adds two paid test orders and one contact message to stage (test data). The contact
form's limit (5 an hour from one visitor) applies to stage too: after 5 runs in an hour, restart
stage.

## Proof

- `npm run stage` while live ran: `dist/server/entry.mjs` kept its time (23:24:11) and size;
  stage built `dist-stage/`; both `/healthz` answered `ok`. Removed from stage's environment:
  `CLAUDE_CODE_MESSAGING_TOKEN, CLOUDFLARE_ACCOUNT_ID, CLOUDFLARE_API_KEY, CLOUDFLARE_EMAIL,
  SK_MATON_KEY` (no live Stripe keys are set yet).
- **Deliberate mistake:** a line in the contact page's script that reads a missing element
  (`querySelector('#deliberate-mistake')!.focus()`). The type check and all tests passed; the
  browser walk failed: `phone, contact form refuses empty fields: script error: TypeError: Cannot
  read properties of null (reading 'focus')`. After removing it, `npm run check` without
  rebuilding stage failed: "the stage copy was built before your latest change
  (src\pages\contact.astro)". After `npm run stage` again, `npm run check` passed: 0 type errors,
  198 tests, no secrets, 7 browser files clean, 11 walk steps ok.
- **Backup and restore on stage:** backup `stage-2026-12-09-2338-practice` (orders 37, accounts 2,
  messages 6, mail_log 41). Restore refused while stage ran. With stage stopped, one message was
  added (7), then restored: 6 again, and the replaced database (with 7) kept in
  `replaced-2026-12-09-2338-stage`.
- **Live:** backup `pre-deploy-2026-12-09-2338-module-12-first` (orders 0, accounts 1, messages 0,
  mail_log 2), then `npm run live-check`: all 6 checks ok.

## Found on the way

- **Edge fills email fields from the Windows account**, even in a brand-new test profile: the
  login field got the business Gmail in front of the typed address. The server never sends it
  (checked with curl). The walk now runs Edge InPrivate with sync off, sets our fields directly
  and confirms each holds exactly what was typed. The failure screenshot showing it was in the
  git-ignored `check-shots/` and has been replaced.
- **Node's `fetch` drops a custom `Host` header**, so a first live-check really asked as
  "127.0.0.1" and the forged-form guard refused the POST (403). It now uses `node:http`; the 400
  answer proves the Origin and Host match.

## Clean stop (decision: Module 13)

`@astrojs/node`'s standalone server has no stop handling, and on Windows one process cannot send
another a polite stop (Ctrl+C) unless they share a console; `Stop-Process` and TaskStop end it at
once. Data is safe on a hard stop: every save is a committed SQLite transaction in WAL mode, and an
unfinished one is rolled back. What can be cut is a request in progress (a buyer pressing Buy, or
Stripe's webhook, which Stripe retries). Not simple now; Module 13 runs the site as a Windows
service, whose wrapper can send Ctrl+C and wait.
