# 11. Go-live day: the plan, a way back for every step, and a dry run (2026-12-10)

Written for the day the owner says "go". Nothing here was done: no Cloudflare, Stripe or live change.
Every Cloudflare step is shown to the owner first and waits for a yes (rule 4).

## The DNS records today (the way back restores these)

From `node scripts/cf.mjs dns` (read-only), 2026-12-10. Full table: `10-email-dns-accounts.md`, section B.

| Type | Name | Content | Proxy |
|---|---|---|---|
| A | surronking.com | 185.199.108.153 | DNS only |
| A | surronking.com | 185.199.109.153 | DNS only |
| A | surronking.com | 185.199.110.153 | DNS only |
| A | surronking.com | 185.199.111.153 | DNS only |
| CNAME | www | the GitHub Pages user site (`<user>.github.io`) | DNS only |
| CNAME | new | the tunnel `5f6f3340-...cfargotunnel.com` | proxied |
| MX x3, TXT (SPF, DKIM `cf2024-1`, Google verification, 2 x `_acme-challenge`) | | mail and verification | never touched on go-live day |

On the day, run `node scripts/cf.mjs dns` again first and compare with this table: if anything
changed since, stop and find out why.

## Already ready on the PC (checked 2026-12-10)

- `.env.live` already has `SITE_URL=https://surronking.com`, `ALLOWED_HOSTS` with `surronking.com`
  and `www.surronking.com`, `BEHIND_CLOUDFLARE=1`, `MAIL_MODE=send`: no settings change on the day.
- `npm run live-check` already asks as `surronking.com`: all checks pass (2026-12-10 02:21).
- The tunnel `surronking-pc` is healthy and runs as a Windows service; the site's task runs as
  `surronking-site` and survives a restart (tested twice).

## The plan

| # | Step | Who | Check it worked | The way back |
|---|---|---|---|---|
| 0 | Day before: fixes released, `npm run stage` + `npm run check`, backup, `npm run live-check`; the owner has read this plan | Claude, owner's yes for the restart | all green | nothing changed yet |
| 1 | Backup: `npm run backup -- go-live` | Claude | "OK: ... backed up and checked" | none needed |
| 2 | Stripe live: the owner makes the restricted live key and the webhook (`https://surronking.com/api/stripe/webhook`, four events), puts both in their Windows variables, runs `setup-site-user.ps1` to copy them to `surronking-site` (Stripe note, step 3b) | owner | start log: `SK_STRIPE_SECRET_KEY set`, `SK_STRIPE_WEBHOOK_SECRET set` | delete the two variables, run the script again, restart: Buy falls back to the temporary `/checkout` |
| 3 | Restart live (`npm run live -- restart`) and `npm run live-check` | Claude, owner's yes | all checks pass | `npm run live -- restart` again with the old variables |
| 4 | Tunnel: add `surronking.com` and `www.surronking.com` → `http://localhost:8080` to the tunnel's routes. The API call replaces the whole route list: it must still hold `new.surronking.com` and end with the 404 rule. Show the full list to the owner | Claude, owner's yes | read back: 3 host routes + 404 | put back the one-route list (read back first and keep it in the notes) |
| 5 | DNS: delete the 4 A records and the `www` CNAME; add CNAME `surronking.com` and `www` → the tunnel, proxied | Claude, owner's yes | `cf.mjs dns`: 2 new proxied CNAMEs, mail records unchanged; `https://surronking.com/healthz` says `ok` with no `Server: GitHub.com` | delete the 2 CNAMEs, add back the 5 records exactly as in the table above (GitHub Pages is still on until step 12, so the old site answers again within minutes) |
| 6 | "Always Use HTTPS" on; `www` → `https://surronking.com` redirect (one rule) | Claude, owner's yes | `http://` and `www` both end at `https://surronking.com/` (301) | switch both off |
| 7 | Cache rules (`notes/2026-12-10-cloudflare-cache/`), AI crawler settings and Bot Fight Mode (`notes/2026-12-09-ai-search/`) | Claude, owner's yes | photos `cf-cache-status: HIT` on a second visit; `/team`, `/order`, `/api` never cached | remove the rules, switch the settings back |
| 8 | From outside: phone on mobile data, home, a bike, policies, one contact message; `npm run live-check -- --outside` | owner + Claude | all pass; the message arrives in the business Gmail | step 5's way back if broken |
| 9 | Search Console and Bing: submit `https://surronking.com/sitemap.xml`, request indexing of home and the four bikes | owner | "Success" | nothing to undo |
| 10 | Locks: Access still on `new.surronking.com`, none on the real name; email to `hello@` still arrives | Claude (read-only), owner sends one email | as stated | - |
| 11 | Uptime monitor on `https://surronking.com/healthz`, alert after 2 failed checks (the 1033 after a restart lasts ~45 s), emailing the business Gmail; test by stopping live 5 minutes | owner, owner's yes for the stop | the alert email comes | delete the monitor |
| 12 | Watch for a day (Health page, mail log, `cf.mjs traffic`, start log). Only then retire GitHub Pages (custom domain off, Pages off) | owner | - | until this step, step 5's way back works in minutes; after it, turning Pages back on takes ~10 minutes plus a new GitHub certificate |
| 13 | `CLAUDE.md` and notes: "surronking.com is still the OLD site" no longer true | Claude | committed | - |

What the way back shows: the old site as it is on GitHub Pages now. The `legacy-live` branch has
25 local commits that were never pushed (on purpose: "never publish until finished"), so the old
site on GitHub is older than that branch: the way back would show its old claims and contacts again.
Decision for the owner: accept that for the few minutes a way back would last, or push `legacy-live`
the day before go-live (a publish: owner's yes).

## Dry run (2026-12-10, nothing changed)

Practised what can be practised without touching live, Cloudflare or Stripe:

- Steps 0 and 1: the release routine ran end to end today (About page release 02:21: backup, clean
  stop, build, start, live check: all passed; site down about 10 s).
- Step 3: `npm run live -- status` and the start log show which keys are set (names only).
- Step 5's way back: the five old records are written above; the DNS snapshot is reproducible with
  the read-only `cf.mjs dns`.
- Host names: the app answers `surronking.com` and `www.surronking.com` (allowed) and refuses others
  with 421 (stage test with a made-up name: 421).
- Disaster version of the whole thing (new PC from GitHub + backup): `12-disaster.md`, rehearsed.

Not practised (needs a real change): the tunnel route list, the DNS switch, Cloudflare rules,
Stripe live keys, the uptime monitor. These are why each step has a way back and a read-back.

## Added by the second audit (2026-12-10, `notes/2026-12-10-pre-launch-audit-2/`)

Nothing here has been done yet. Today's fixes were released 2026-12-10 16:00 (the
`surronking-live` task itself still needs a restart by the owner, as administrator).

- **Stripe live payment methods:** in the live Dashboard (Settings → Payments → Payment methods,
  "Default Config"), the same as the sandbox: Cards, Apple Pay, Google Pay, Amazon Pay, Cash App Pay
  on; Link, Klarna, Affirm, US bank account off. Check with one real checkout page (no payment).
- **DMARC:** the owner adds it themselves (2026-12-10), starting with `v=DMARC1; p=none`.
- **Owner said yes (2026-12-10), do on go-live day:**
  - Item 12: Cloudflare rate-limit rule for `/team/login` (Security → WAF → Rate limiting rules):
    POST to path `/team/login`, about 10 requests a minute from one IP → Block. The periods and
    block times allowed depend on the Cloudflare plan: check the current docs on the day. Show the rule to the owner before creating it. Way back: delete the rule.
  - Item 13: SSL/TLS → Edge Certificates: "Always Use HTTPS" on, then HSTS with max-age 1 month,
    no subdomains, no preload. Check https://surronking.com and www open, then raise max-age
    later. Tightening the content security policy beyond scripts comes after launch. Way back:
    turn both off (browsers remember HSTS for its max-age, hence the short start).
- **Backup vault** (built 2026-12-10, `notes/2026-12-10-backup-vault/`): before go-live the owner runs
  `scripts\windows\install-backup-vault.ps1` as administrator, then `VAULT_DIR=C:\SiteVault` goes in
  `.env.live` and the live server restarts. Health must show "Backup vault: ok".
