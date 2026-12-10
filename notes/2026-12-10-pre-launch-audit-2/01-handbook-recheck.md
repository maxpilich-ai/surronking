# Audit 2, item 1: the handbook re-checked against the code (2026-12-10, afternoon)

`docs/handbook.md` (2074 lines) was read again from start to finish. Each item below was checked
against the code at HEAD `937fa87` (branch `main`), not copied from the first audit
(`notes/2026-12-10-pre-launch-audit-results/01-handbook.md`, written at 03:50, before 8 new commits).

**Read-only.** No server, browser, build, backup, restore or network request. No file was changed
except this one. No key value was printed.

## Commands run

| Command | Result |
| --- | --- |
| `node --test "tests/**/*.test.ts"` | tests 239, pass 239, fail 0 (first audit: 212) |
| `npm run typecheck` | 157 files, 0 errors, 0 warnings, 2 hints |
| `npm run secrets` | 229 files, 3 settings files, "No secrets found." |
| `node notes/2026-12-04-product-facts/extract.ts` | "OK: ... products.ts matches it ... apart from the owner's recorded changes" |
| diff of handbook lines 1975-2028 with the CLAUDE.md "Owner's rules" block | identical |
| `git log`, `git status -sb` | `main` is **8 commits ahead of `origin/main`** (not pushed); working tree clean |
| `ls -l dist/server/entry.mjs` | live build made 14:24:08; all 8 new commits are 14:25 to 14:45 |
| `grep` in `dist/` for "counts from delivery", "private Google Drive folder", "Disk space", "Backup protection" | none found: **the 8 new commits are not in the live build** (they are in `dist-stage/`, built 14:48) |
| read `C:\SiteData\surronking\live\service\jobs.json`, `status.json`, `start-log.txt` | nightly backup, off-PC copy and restore test all **OK at 03:00-03:02**; service process started 01:56:13 as `surronking-site`, "rights: normal"; server restarted 14:24 |
| `ls` of `backups\` and `offsite-copy\` | `nightly-2026-12-10-0300` in both; 5 pre-deploy; **no `protection.json`** (backup protection not installed yet) |

Statuses: **done**; **partly** = done in part, the rest not done and not decided; **not done**;
**skipped** = skipped on purpose by a recorded owner decision; **go-live** = waits for go-live day;
**owner** = only the owner can do or confirm it.

---

## The table

| Module | Item (short) | Status | Proof | Changed since first audit? |
| --- | --- | --- | --- | --- |
| Start | 1 Project in a folder with history | done | `C:\Projects\surronking`, `git log` | no |
| Start | 2 Secrets never in project or git | done | `npm run secrets` clean today; history scan in audit 1 | no ("never in chat": owner) |
| Start | 3 Test on a copy | done | `tools/stage.ts`, `tools/stage-env.ts:15` removes `SK_*`, `CLOUDFLARE_*`, Maton names | no |
| Start | 4 One change at a time | done | 8 new commits, one change each | no |
| Start | 5 Measure, then decide | done | `src/lib/visits.ts`, `/team/funnel` | no |
| Start | Handbook .md and PDF in `docs/` | done | `ls docs` | no |
| Site today | KEEP: honesty, Stripe page, product data, share cards, canonical, alt text, lazy images | done | `src/layouts/Base.astro:46-52`; `src/lib/seo.ts:129-153`; `BikePhoto.astro:17` | no |
| Site today | KEEP: **skip link** | **not done** | no "skip" link in `src/layouts/` or `src/components/` (grep); audit-1 sweep README also notes "no skip to content link" | yes: missed by audit 1 |
| Site today | Fix 1 gate, loading screen, music gone | done | none of these exist in `src/` | no |
| Site today | Fix 2 one products file | done | `extract.ts` OK; `tests/products.test.ts` passes | no |
| Site today | Fix 3 bike first, page per bike | done | `src/pages/bikes/[slug].astro`; `index.astro:61-71` hero | no |
| Site today | Fix 4 calm design, one accent | done | `src/styles/tokens.css` | no |
| Site today | Fix 5 model and colour into checkout, order, email | done (stage) | `src/lib/checkout.ts:55-67` metadata + line item name; tests pass | no |
| Site today | Fix 6 policy pages and hello@ | done | `src/pages/{shipping,returns,privacy,terms}.astro` | no |
| Site today | Fix 7 pictures on a diet | partly | WebP 1200 + 800 only (`BikePhoto.astro:15`); no AVIF, no 400/1600 | no |
| Site today | Business questions (name, claims, Stripe rules, battery shipping) | owner | handbook-check note §1 | no |
| 01 | Git, Node, Claude Code installed; `C:\Projects` | done | project path; Node 26 | no |
| 01 | Box: `claude --version` | done | full-audit note | no |
| 01 | Box: `claude doctor`, plan mode/Esc/clear, `--resume` | owner | not recorded | no |
| 02 | Data outside the project | done | `src/lib/config.ts` refuses `DATA_DIR` inside the project (config tests pass) | no |
| 02 | Backups on another drive | skipped | owner "for now"; only drive C: (audit 1) | no |
| 02 | `.gitignore` (node_modules, build, .env, logs, data/backups) | done | `.gitignore` | no |
| 02 | Box: `CLAUDE.md` has the starter rules | done | diff identical | no |
| 02 | `CLAUDE.md` under ~200 lines | not done | `wc -l`: 303 | yes: grew from 301 |
| 02 | Box: `git status` clean | done | clean | no |
| 02 | Box: no keys in files or history | done | secret scan today | no |
| 02 | Push to GitHub (spare copy) | **partly** | `main...origin/main [ahead 8]` | **yes: was 0 ahead** |
| 03 | Stack: TS, Node, Astro server, SQLite, Stripe Checkout | done | `package.json`, `src/lib/db.ts` | no |
| 03 | Settings from environment | done | `src/lib/config.ts`; config tests | no |
| 03 | Old site untouched in `legacy/` | done | `git log -1 -- legacy`: 28e0f5a, 2026-12-04 | no |
| 03 | `/healthz` answers ok (503 if DB fails) | done | `src/pages/healthz.ts` | no |
| 03 | Box: build and start without errors | done | live build 14:24, start log "server started" 14:24:09 | yes: newer restart |
| 03 | Box: bikes listed from one file (four, owner) | done | `products.ts`; extract OK | no |
| 03 | Box: owner can explain port and `DATA_DIR` | owner | | no |
| 04 | Zone on Cloudflare, key in env vars, `cf.mjs dns`/`traffic` | done | `scripts/cf.mjs`; `notes/2026-12-06-cloudflare-dns/` | no (not re-run: no network) |
| 04 | Box: test email after switch | skipped | owner used no domain address then; done in Module 07 | no |
| 04 | Box: Cloudflare rule in CLAUDE.md; two-step on | done | rule 4; audit-1 `10-email-dns-accounts.md:124` | no |
| 05 | Tunnel, route `new.`, Access lock | done | `notes/2026-12-06-tunnel/` | no (not re-checked: no network) |
| 05 | Host allow-list, real IP only via tunnel, noindex, secure flag | done | `src/lib/request-guard.ts:72-84`, `src/middleware.ts:22-36`; tests "1." to "4." pass | no |
| 05 | Keep the PC awake | done | tunnel note step 5 | no |
| 05 | Boxes: Healthy, phone, stop/start, code asked, old site on main name | done (owner) | tunnel note | no |
| 06 | Transfer done, auto-renew, new expiry | done | `notes/2026-12-06-domain-transfer/` | no |
| 06 | Box: DNSSEC back on | done | audit-1 README line 64: "DNSSEC: active and validated" (`dns-check.mjs`) | **yes: audit 1 said "lead"** |
| 07 | Email Routing hello@ to business Gmail | done | `notes/2026-12-07-email/` | no |
| 07 | One `sendMail`, 30 s timeout, retry once only for timeout/429/5xx | done | `src/lib/mail.ts:20,129`; mail tests | no |
| 07 | Log mode prints "MAIL to", subject, first 300 characters | done | `mail.ts:173-174` | no |
| 07 | Refuse non-single address; `mail_log` | done | `mail.ts:120-121,152` | no |
| 07 | Reply-To hello@ by default | done | `mail.ts:168` | no |
| 07 | Contact form on own server, 5/hour, trap field | done | `src/lib/contact.ts`; contact tests | no |
| 07 | Review and newsletter forms | skipped | owner "later" | no |
| 07 | Personal email and phone removed | done | build scan, content tests | no |
| 07 | `mail-check.mjs`: key set, gateway, 7-day counts, `--send` with seconds and spam | done | `scripts/mail-check.mjs:7-11,70,108-124` | no |
| 07 | Links in emails never act on open | done | `src/pages/order/[id].astro` only reads | no |
| 07 | Paid mailbox at own domain "when orders are real" | not done | no note | no (advice) |
| 07 | Boxes: hello@ arrives; stage prints; live sends | done (owner for live) | email note "Finished" | no |
| 08 | Step 1 removals | done | none in `src/` | no |
| 08 | Tokens in one file; one accent; Inter | done | `tokens.css`; `base.css` | no |
| 08 | "No colour or size anywhere else" | partly | `src/components/CopyBanner.astro:9` types `#b00020`, `14px` (stage/dev only); 1-2 px hairlines in `base.css`, `[slug].astro:180-182` | yes: not noted by audit 1 |
| 08 | Components (Button, Card, Header, Footer, Spec row, Notice, Icon) and `/styleguide` | partly | buttons, card, fields, icons on `/styleguide`; no Spec row or Notice shown there; `/styleguide` 404 on live (`styleguide.astro:13`) | yes: audit 1 said done |
| 08 | Reduce motion; WCAG AA | done | `tokens.css:77`; Lighthouse accessibility 100 (audit-1 README) | yes: contrast now has proof |
| 08 | Home and bike page blueprints | done | `index.astro` hero, facts, bikes, how ordering works, questions; `[slug].astro` key numbers, specs, questions, sticky Buy bar (`:205`) | no |
| 08 | Comparison, 4 policies, contact, about, order page | done | `src/pages/` | no |
| 08 | About names who runs the store | skipped | owner 2026-12-10; legal test | no |
| 08 | Words: reply-time voice, true claims, no fake reviews | done | `policies.ts`; content tests | no |
| 08 | Collect real reviews after delivery | not done | no code | no (owner "later") |
| 08 | 5+ photos per bike | not done | one per colour in `public/photos/` | no |
| 08 | AVIF and 400/800/1600 | partly | WebP 800 + 1200 only | no |
| 08 | Width, height, lazy below the fold | done | `BikePhoto.astro:17-18` | no |
| 08 | No video on our server | done | none in `public/` | no |
| 08 | Checkout: server price, metadata, order "started" | done | `checkout.ts:46-67,102` | no |
| 08 | Webhook signature, once only, two emails | done | `checkout.ts:225-244`; tests | no |
| 08 | Owner notice to hello@ | done (differently) | goes to `OWNER_MAILBOX` (`checkout.ts:160`), on purpose (CLAUDE.md contact note) | no |
| 08 | Paid / declined / abandoned tested | done (stage) | audit-1 README "Checkout (Stripe test mode)" | no |
| 08 | Test keys on stage, live keys on live | done / go-live | `src/lib/stripe-keys.ts`; start log 14:24: Stripe keys "missing" on live (on purpose) | no |
| 08 | Boxes: first screen, no motion, own address, agrees, policies, test purchase | done | as above | no |
| 08 | Box: home under 1 MB | done | audit-1 sweep: home photos 499 KB | yes: newer number |
| 08 | Box: stranger says what it sells in 5 s | owner | | no |
| 09 | Page per bike, titles ≤60, unique descriptions, one h1, canonical | done | seo tests pass | no |
| 09 | Links: each bike links to comparison, policies, related bikes | partly | `/compare` and footer policies yes; no direct links to other bikes on a bike page (`[slug].astro:136`) | yes: not checked by audit 1 |
| 09 | Sitemap with true dates; robots closes /team, /api, /order | done | `sitemap.xml.ts` (git dates); `seo.ts:206` | no |
| 09 | Product data (price, BackOrder, delivery time, return policy), Organization, FAQ only on /help | done | `seo.ts:85-163`; `help.astro:9` | no |
| 09 | Real 404 | done | `404.astro:5` | no |
| 09 | Search Console and Bing verified | done | seo note step 6 | no |
| 09 | Submit sitemap, request indexing, weekly look | go-live | seo note | no |
| 09 | Guides, signed by a real person | skipped | owner | no |
| 09 | Box: Rich Results Test | done (pasted code) / go-live (URL) | seo note | no |
| 10 | robots.txt names search, person, training crawlers | done | `seo.ts:215-226` | no |
| 10 | `llms.txt` with bikes, compare, shipping, returns, help | done | `seo.ts:237-258` | no |
| 10 | Assistant visits counted (sites + utm_source) | done | `visits.ts:80` | no |
| 10 | "Prices checked on", "How did you hear" | skipped | ai-search note | no |
| 10 | Cloudflare AI crawler settings, Bot Fight Mode, `crawler-check.mjs`, box "none refused" | go-live | `scripts/crawler-check.mjs` does not exist | no |
| 10 | Box: read like an assistant | done | ai-search note step 3 | no |
| 11 | Team accounts by command; scrypt; 12-char minimum | done | `auth.ts:15,45`; auth tests | no |
| 11 | Session hash, HttpOnly/Secure/SameSite, logout deletes | done | `auth.ts:209-230`; tests | no |
| 11 | Limits per visitor and account; same answer for unknown email | done | `auth.ts:160-202`; audit-1 README "12 wrong passwords at once: 4 checked, 8 paused" | yes: parallel case now tested |
| 11 | Password reset ends all sessions | done | `auth.ts:131-132` | no |
| 11 | Roles checked on the server every request | done | `middleware.ts:49-61` | no |
| 11 | Email codes, sign-up reminders | skipped | no sign-up (owner) | no |
| 11 | Action log | done | `logAction` in `auth.ts`, `fulfilment.ts:210`, `orders/[id].astro:65` | no |
| 11 | Orders page: status, tracking, buyer email | done | `src/lib/fulfilment.ts`; team tests | yes: delivered email reworded (937fa87, not live yet) |
| 11 | People page | skipped | module-11-check note | no |
| 11 | Funnel this week vs last, drop % | done | `funnel.astro:23-61`; `visits.ts:25-31` | no |
| 11 | Messages, Mail log pages | done | `src/pages/team/` | no |
| 11 | Health: failed, slow >4 s, browser errors, failed emails, last backup, last restart | done | `team.ts:129-251`; `visits.ts:34` `SLOW_MS = 4000` | yes: disk space and backup protection lines added (not live yet) |
| 11 | Emails partly hidden until clicked | **partly** | masked only on `/team` orders list (`index.astro:39`); full addresses on `/team/messages` (`messages.astro:25`) and `/team/mail` (`mail.astro:28`) | **yes: audit 1 said done** |
| 11 | Own counts: fixed events, no address, report after 15 s or leave, device, source | done | `visits.ts:19,80,109`; `VisitReport.astro` | no |
| 11 | Privacy policy says what is counted | done | legal tests | no |
| 11 | `scripts/funnel.mjs` | done | file, default 14 days | no |
| 11 | Weekly question | go-live | needs real visits | no |
| 11 | Forms tested with double taps, empty, back, slow | done | auth test "empty form sent twice"; audit-1 sweep: slow network, Back after paying | yes: now fully covered |
| 11 | Boxes: login wall, lock, test order, funnel, tests seen | done (5 tries, owner) | tests pass | no |
| 12 | Stage with live keys removed, own folder, refuses busy 8081 | done | `stage-env.ts:15`; `stage.ts:19-20` | no |
| 12 | Check: types, tests, browser walk 390/1440 incl. test card, scan | done | `package.json` "check"; `scripts/browser-check.mjs:1-14` | no |
| 12 | Backup verified (size, files, DB opens, counts) | done | `src/lib/backup.ts:59-120` | yes: half-made folder now removed (966d8ea) |
| 12 | `live-check`: pages, form refusal, counts | done (local) / go-live (`--outside`) | `tools/live-check.ts:1-12` | no |
| 12 | Release routine followed for the latest changes | **not done (yet)** | 8 commits after the 14:24 build are not live and not pushed; stage built 14:48 | **yes: new** |
| 12 | Boxes: one command each; deliberate mistake fails; backup before last release | done | `pre-deploy-2026-12-10-1424-...` matches the 14:24 restart | yes: newer backup |
| 12 | Old DNS records written down before the switch | done (in audit) / go-live (copy into go-live note) | `11-go-live.md:6` "The DNS records today" | **yes: audit 1 said missing** |
| 12 | Go-live steps 1-10; repo private | go-live | `11-go-live.md` | no |
| 13 | Tunnel service; start task as normal user at boot, restart on failure | done | `install-live-task.ps1:46,55,76` (`BootTrigger`, `LeastPrivilege`, `RestartOnFailure`) | no |
| 13 | Start log; clean stop; restart command | done | `start-log.txt`; `npm run live -- restart` | no |
| 13 | Latest service fixes running (stuck job ends after 30 min, full disk safe, missing DB refused) | **not done (yet)** | service process 12264 started 01:56; fixes committed 14:31-14:35; `start.ts` change needs the next start | **yes: new** |
| 13 | Box: restart test, not administrator | done | start log 01:56:13 "rights: normal" | no |
| 13 | Nightly 3 AM backup, keep 14 days, pre-deploy kept | done | `backups\nightly-2026-12-10-0300`; `jobs.json` nightly ok 09:00Z | **yes: audit 1 said not done (first run pending)** |
| 13 | Weekly off-PC copy | done | `offsite-copy\nightly-2026-12-10-0300`; `jobs.json` ok | yes: now from the service account |
| 13 | Monthly restore test | done | `jobs.json` restoreTest ok 09:02Z (temp folder, not stage: on purpose) | **yes: audit 1 said not done** |
| 13 | Box: last night's backup exists and restore test passed | done | as above | **yes: audit 1 said not done** |
| 13 | Box: a copy outside the home | done / owner | off-PC folder; owner confirms Drive uploaded it | no |
| 13 | Site user limited to its own folders | partly / owner | `scripts/windows/protect-backups.ps1` written (9c4f130); not installed: no `protection.json` | yes: script now exists |
| 13 | Keys in a password manager | owner | nothing recorded | no |
| 13 | Box: outside monitor | go-live | `11-go-live.md` step 11 | no |
| 13 | Cloudflare caching rules | go-live | `notes/2026-12-10-cloudflare-cache/` | no |
| 13 | Box: Linux audit, nothing Windows-only in the app | done | `notes/2026-12-10-linux-ready/` | no |
| 13 sec | Two-step: Cloudflare, Google (when made) | done | `10-email-dns-accounts.md:124,170` | no |
| 13 sec | Two-step: GitHub, Stripe, Maton | owner | `10-email-dns-accounts.md:175` | no |
| 13 sec | HTTPS only | go-live | "Always Use HTTPS" go-live step; no HSTS header (`request-guard.ts:96-101`) | no |
| 13 sec | Unknown hosts refused; input checked; passwords hashed | done | as above | no |
| 13 sec | CSP, no inline script | done | `request-guard.ts:96-98`; script-rule test | no |
| 13 sec | Private logic on server | done | build scan in `npm run check` | no |
| 13 sec | Logs without keys, passwords, card data | done | key names only in start log | no |
| 13 sec | Monthly package update and tests | partly | `npm audit` recorded today (`05-security-static.md:135`); no monthly routine | **yes: audit 1 said never recorded** |
| 13 sec | Security review before releases touching login, payment, forms | done (once) | `05-security-static.md` (manual review of logins, webhook, forms); new commits touch none of these | **yes: audit 1 said not done** |
| App A | Rules text identical; rules 1-13 followed | done | diff identical; notes and tests | no |
| App C | 01 | owner | | no |
| App C | 02 | done (push: partly) | 8 commits not pushed | yes |
| App C | 03, 04, 05, 06, 07, 08 | done | as above | 06: yes (DNSSEC) |
| App C | 09, 10 | done / go-live | as above | no |
| App C | 11 | done (no People, owner) | as above | no |
| App C | 12 | done (routine) / go-live | latest commits not released | yes |
| App C | 13 | done (start, backups, restore, plan) / go-live (monitor) | `jobs.json` | **yes: audit 1 said not done** |

**Counts** (143 rows, Appendix C left out because it repeats the modules; a mixed status such as
"done / go-live" counts under its first word): done 106, partly 9, not done 7 (2 of them "not done
yet": the latest release and the service restart), skipped 8, go-live 7, owner 6.

## Missed or wrong in the first audit

1. **Skip link** ("Your site today", KEEP list): not checked. It is missing.
2. **Emails partly hidden** (Module 11): audit 1 said done; only the orders list masks them.
   Messages and Mail log show full addresses, and no owner decision says that is fine.
3. **Style guide components** (Module 08 prompt 2): audit 1 said done; Spec row and Notice are not
   on `/styleguide`.
4. **No typed colours or sizes** (Module 08 prompt 2): `CopyBanner.astro` types colours and pixel
   sizes (stage/dev only, so not seen on live). Not noted.
5. **Related-bike links** (Module 09): not checked; bike pages don't link to other bikes directly.
6. **DNSSEC** (Module 06): audit 1 said "lead"; the same audit's README found it active.
7. **`npm audit`** and **security review** (Module 13): audit 1 said never recorded / not done;
   `05-security-static.md` did both the same night.
8. **Old DNS records written down** (Module 12): audit 1 said missing; `11-go-live.md` has them.
9. **Nightly backup, off-PC copy, restore test** (Module 13): audit 1 said not done (first run
   pending); all three passed at 03:00-03:02.
10. **Push to GitHub**: audit 1 said 0 ahead; now 8 commits not pushed.
11. **Latest changes not live**: new since audit 1. The live build is from 14:24; the 8 commits
    after it (Privacy wording, delivered email, Health lines, backup fixes) are on stage only. The
    live service process (from 01:56) still runs the old `live-service.mjs`, so the stuck-job and
    full-disk fixes are not active until the `surronking-live` task restarts.

## Gaps (not done, not marked go-live or owner-only), most important first

1. **Release the 8 new commits and push `main`.** Privacy page wording and the delivered email are
   customer-facing and are not live. The service fixes need a restart of the `surronking-live` task,
   not just `npm run live -- restart`. Needs the owner's yes.
2. **Backup protection not installed** (`protect-backups.ps1`, administrator window, owner). Until
   then the site's account can delete every backup (audit-1 security finding 1).
3. **Emails shown in full on `/team/messages` and `/team/mail`**: mask them like the orders list, or
   record the owner's decision.
4. **No skip link**: a "keep" item from the old site; small accessibility fix.
5. **Photos**: one per colour, WebP 800/1200 only. The handbook asks for 5+ per bike, AVIF and
   400/1600 sizes. No owner decision recorded (depends on the supplier).
6. **No monthly package-update routine** (only one `npm audit` so far).
7. **Bike pages don't link to the other bikes** (only via `/compare` and the header).
8. **`/styleguide` lacks Spec row and Notice**; `CopyBanner` types its own colours.
9. **Small**: `CLAUDE.md` 303 lines (handbook: ~200) and line 150 still says backups "are never
   deleted" (nightly ones are, after 14 days); paid mailbox at own domain later; real reviews after
   delivery later; unused files in `public/` (`ultra-bee-2026-*.png`, `*-cutout.webp`, `share.jpg`).
