# 12. Disaster test: rebuild the whole site on a new PC (2026-12-10)

Question: if this PC dies, can the site come back from **GitHub + the newest backup** alone?
Answer: **yes**. Rehearsed today in a temporary folder, without touching live, Cloudflare or Stripe.

## The rehearsal (what was actually run)

All in a temporary folder outside the project, on port 8083 (not live 8080, not stage 8081):

| Step | Command | Result |
|---|---|---|
| 1 Get the code | `git clone https://github.com/maxpilich-ai/surronking.git site` | commit `8ce3062` (= main), only `.env.example`, no settings or data, as expected |
| 2 Install tools | `npm ci` | 288 packages, 9 s. Steps 1-2 took 16 s in all |
| 3 Build | `npm run build` | "Complete!" (exit 0) |
| 4 Find the newest backup | `listBackups(...)[0]` from `src/lib/backup.ts` | `pre-deploy-2026-12-10-0221-about-no-name` |
| 5 Put the data in | copy that folder's `surronking.db` into a new data folder | 96 KB |
| 6 Settings | a settings file like `.env.example` (DATA_DIR = the new data folder, PORT 8083, MAIL_MODE=log) | |
| 7 Start | `node --env-file=<settings> src/start.ts` | "database ... (version 7)", "Server listening" |
| 8 Check | `/healthz`, `/`, `/about`, `/terms`, a bike page, `/llms.txt` | all 200; `/team` 303 to the login |
| 9 Compare data | `PRAGMA integrity_check`, counts | `ok`, version 7; orders 0, accounts 1, messages 0, mail_log 2 = the backup's `backup.json` |

Then the rehearsal server was stopped, port 8083 checked free, and live checked still `200`.

Not rehearsed (would touch real services): the tunnel, the Windows task, real keys.

## The real procedure (new Windows PC)

Time: about 1 to 2 hours, most of it installing and signing in.

1. **Install**: Node.js 26 LTS (nodejs.org), Git, `cloudflared`
   (`winget install --id Cloudflare.cloudflared --exact`), Google Drive for desktop.
2. **Get the newest backup**, newest first:
   - the old PC's `C:\SiteData\surronking\backups` (if the disk survived), else
   - Google Drive → Computers → `offsite-copy` (weekly; up to 7 days old), sign in as the business Google account.
   - Pick the newest `nightly-...` or `pre-deploy-...` folder. Never use a `.db` file without the
     backup folder it came in.
3. **Code**: `git clone https://github.com/maxpilich-ai/surronking.git C:\Projects\surronking`, then
   `npm ci`, `npm run build`.
4. **Settings**: copy `.env.example` to `.env.live` (and `.env.stage`, `.env.dev`), fill in the
   non-secret values (DATA_DIR `C:\SiteData\surronking\live`, BACKUP_DIR, OFFSITE_DIR, PORT 8080,
   SITE_URL, ALLOWED_HOSTS, BEHIND_CLOUDFLARE=1, MAIL_MODE=send).
5. **Data**: create `C:\SiteData\surronking\live` (empty), then
   `npm run restore -- <backup folder> --live` (puts it back and checks it). The live copy must be
   stopped (it is: it never started yet).
6. **Keys**: the owner types each key into Windows environment variables (names below). Never in a file.
7. **Windows account and task**: run `scripts\windows\setup-site-user.ps1` as administrator (creates
   `surronking-site`, the rights, the task, copies the keys into that account). Check the start log says
   `surronking-site, rights: normal`.
8. **Tunnel**: Cloudflare dashboard → Zero Trust → Networks → Tunnels → `surronking-pc` →
   install the connector on the new PC (the dashboard shows the `cloudflared service install <token>`
   command; the token is shown only there). The route to `http://localhost:8080` and DNS stay as they
   are; the old PC's connector must be removed if the old PC could come back.
9. **Stripe**: nothing to change if the domain stays the same (the webhook points at the domain).
10. **Check**: `npm run live-check`, then `npm run live-check -- --outside` (after go-live), the
    Health page, and one test as in the release routine.
11. **Afterwards**: Google Drive for desktop syncing only `C:\SiteData\surronking\offsite-copy`;
    PC power settings (never sleep); the uptime monitor still pointing at the site.

What is lost: anything after the backup used (at worst 1 day from a nightly on the PC, up to 7
days from Google Drive). Orders in that gap are still in Stripe's dashboard and emails are in Gmail,
so they can be re-entered by hand.

## Every key and account needed (names only, never values)

Keys (Windows environment variables of the owner; copied into `surronking-site` by the setup script):

| Name | Used by | Where to get a new one |
|---|---|---|
| `SK_MATON_KEY` | sending all email (`src/lib/mail.ts`) | Maton dashboard |
| `SK_STRIPE_SECRET_KEY` | live payments (not set yet, on purpose) | Stripe dashboard → Developers → API keys (live) |
| `SK_STRIPE_WEBHOOK_SECRET` | checking Stripe's paid messages (live) | Stripe → Webhooks → the endpoint → signing secret |
| `SK_STRIPE_TEST_SECRET_KEY` | stage and dev payments (test mode) | Stripe, test mode |
| `SK_STRIPE_TEST_WEBHOOK_SECRET` | stage and dev webhook (test mode) | Stripe CLI / test webhook |
| `CLOUDFLARE_API_KEY`, `CLOUDFLARE_EMAIL`, `CLOUDFLARE_ACCOUNT_ID` | read-only checks (`scripts/cf.mjs`); FULL access, so keep it off the site account | Cloudflare → My Profile → API Tokens |
| tunnel token | `cloudflared` service only, never our code | Cloudflare Zero Trust tunnel page |
| Windows password of `surronking-site` | the task | chosen new by the owner when running the setup script |

Accounts that must still work: GitHub (code), the business Google account (Gmail for mail through
Maton, Google Drive backups, Search Console), Maton, Stripe, Cloudflare (DNS, tunnel, Access, email
routing), Bing Webmaster Tools, the domain registrar. Their 2-step status: `10-email-dns-accounts.md`, section C.

## Gaps found

- None blocking. The off-PC copy is weekly: losing the PC on day 6 loses up to 6 days of data
  (orders recoverable from Stripe + Gmail). A judgment call for the owner: daily off-PC copies instead
  (small change in `tools/jobs.ts`; each copy is about 100 KB today).
