# Audit item 1: the handbook, line by line (2026-12-10, 02:00 to 03:00 CST)

`docs/handbook.md` (2074 lines) was read from start to finish. Every instruction, "Check it worked"
box, rule, security-list line, Appendix A rule and Appendix C line is below, with a status and
proof. Base checklist: `notes/2026-12-10-pre-launch-audit/README.md` ("the checklist" below).

**Read-only.** No server, browser, build, backup or restore was started. No request went to 8080,
8081, Cloudflare, Stripe or Maton. Commands run for this file:

| Command | Result |
| --- | --- |
| `npm run check-code` | 0 type errors (150 files); tests 212, pass 212, fail 0; secret scan: 210 files, 3 settings files, "No secrets found." |
| `node notes/2026-12-05-full-audit/history-scan.ts` (key part only; its address list was not read out) | "Checked 1296 text file versions across all branches. No key or password shapes in any version." |
| `git status -sb`, `git rev-list --count origin/main..main` | clean apart from this results folder; `main` 0 commits ahead of GitHub (pushed 02:20) |
| `git rev-list --count origin/legacy-live..legacy-live` | 25 commits not pushed (on purpose: no publishing until the owner says) |
| diff of handbook lines 1975-2028 with the "Owner's rules" block in `CLAUDE.md` | identical |
| read `C:\SiteData\surronking\live\service\start-log.txt`, `status.json`, `logs\server-2026-12-10.txt` | live running since 02:21:12 (pid 14688) as `surronking-site`, "rights: normal (medium integrity, not administrator)"; no `jobs.json` yet |
| scan of those three files (counts only, scratchpad script) | key shapes 0, values of secret variables 0, "password:" 0, card-number shapes 0 |
| list of `C:\SiteData\surronking\backups` and `offsite-copy` | 4 `pre-deploy-`, 3 `stage-`, 1 `replaced-`; no `nightly-` yet; off-PC: 1 folder (`pre-deploy-2026-12-10-0114-...`) |
| `Get-PSDrive` | only drive C: holds data and backups (G: is Google Drive's virtual drive) |

Statuses: **done**, **not done**, **skipped (owner)** = skipped on purpose by an owner decision,
**go-live** = waits for go-live, **owner** = only the owner can check, **lead** = needs a lead
check (live, Cloudflare, Stripe, browser or device), with what to check.

---

## Start here: the five rules

| Item | Status | Proof | Note |
| --- | --- | --- | --- |
| 1 Project in a folder on the PC with full history | done | `C:\Projects\surronking`, `git log`: 158 commits | |
| 2 Secrets never in project, chat or git | done | secret scan clean; history scan clean (1296 versions) | "never in chat": owner |
| 3 Test on a copy, never live | done | `npm run stage` (`tools/stage.ts`), stage data `C:\SiteData\surronking\stage`; test "stage ignores the live names and refuses a live key" | |
| 4 One change at a time, commit | done | `git log`: one change per commit, e.g. 8ce3062 | |
| 5 Measure, then decide | done | `/team/funnel`, `src/lib/visits.ts`, `notes/2026-12-09-visit-counts/` | real numbers only after go-live |
| Save the handbook in `docs/` (handbook.md and the PDF) | done | `docs/handbook.md`, `docs/The_Builders_Handbook_-_for_Max.pdf` | git-ignored on purpose (public repo) |

## Your site today (review of 2026-12-01) and "Fix these seven first"

All items were given a status in `notes/2026-12-06-handbook-check/README.md` §1. The new site
replaces the old one at go-live, so they are judged on the new site here.

| Item | Status | Proof | Note |
| --- | --- | --- | --- |
| 1 Take the door off (gate, loading screen, music) | done (new site) | `notes/2026-12-08-master-audit/README.md` "Passed"; `notes/2026-12-07-design/README.md` step 7 checklist | old site on GitHub Pages still has them until go-live |
| 2 Page agrees with itself; one products file | done | `src/data/products.ts`, `policies.ts`; tests in `tests/products.test.ts`; master audit "Facts" | |
| 3 Show the bike; a page per bike | done | `src/pages/bikes/[slug].astro`; test "every public page in src/pages has a title and description, and every bike its own page" | |
| 4 Calm design, one accent, no floating buttons | done | `src/styles/tokens.css`; design note step 7 | |
| 5 Model and colour into checkout; order record; email | done (code, stage) | tests "Stripe gets the price from products.ts, the bike, colour ..." and "a paid checkout marks the order paid ... sends two emails" | live keys: go-live |
| 6 Real policy pages and hello@ | done | the four `src/pages/<name>.astro` files; Email Routing (`notes/2026-12-07-email/`) | |
| 7 Pictures on a diet, videos off | done (partly) | home 760 KB on a phone (design note); no video or audio in `public/` | see Module 08 step 5 (no AVIF, no 400/1600 sizes) |
| Business questions: the "Surron" name, claims, Stripe rules for taking payment 6-8 weeks ahead, lithium battery shipping, damage/customs | owner | handbook-check note §1 "Business questions" | not in the checklist (see "Missing" at the end) |

## Module 01: Claude Code

| Item | Status | Proof | Note |
| --- | --- | --- | --- |
| Install Git, Node LTS, Claude Code; `C:\Projects` home | done | project in `C:\Projects`; `node -v` v26.14.0 | Node 26 chosen (handbook-check note §2.7) |
| Box: `claude --version` prints a version | done | `notes/2026-12-05-full-audit/README.md` Module 1 table: 2.1.337 | |
| Box: `claude doctor` reports no problems | owner | full-audit note: "Yours to run" | never recorded as run |
| Box: started inside a folder under `C:\Projects`, told what is in it | done | full-audit note Module 1 table | |
| Box: tried plan mode, `Esc`, `/clear` | owner | full-audit note: "Yours to confirm" | |
| Box: new terminal, `claude --resume` brings conversation back | owner | full-audit note: owner used `claude -c` | `--resume` itself not recorded |

## Module 02: the project on the PC

| Item | Status | Proof | Note |
| --- | --- | --- | --- |
| Clone into `C:\Projects\surronking` | done | `git log` back to f1f02d2 "initial" | |
| Data apart from code (`C:\SiteData\surronking\live` and `stage`) | done | `src/lib/config.ts` refuses a `DATA_DIR` inside the project; test "refuses the project folder itself and anything inside it" | |
| Backups on another drive (`D:\Backups`) | skipped (owner) | `BACKUP_DIR=C:\SiteData\surronking\backups` (release-routine note: "owner's decisions ... for now"); `Get-PSDrive`: only C: | same disk as live data; the off-PC copy is the second place. Not in the checklist |
| `.gitignore`: node_modules, build output, .env, logs, data/backup | done | `.gitignore` | also `*.db`, key files, `docs/`, `photos-new/` |
| Search every file and the whole history for keys | done | history scan today: 0 shapes in 1296 versions; `npm run secrets`: none | |
| Box: files in place, `git log --oneline` shows history | done | 158 commits | |
| Box: `CLAUDE.md` contains the Appendix starter rules | done | diff of handbook 1975-2028 with CLAUDE.md "Owner's rules": identical | |
| `CLAUDE.md` short, under about 200 lines | not done | `wc -l CLAUDE.md`: 301 | advice, not a box; low priority |
| Box: `git status` clean | done | `git status -sb`: only this untracked results folder | |
| Box: no passwords or keys in files or history | done | as above | |
| Box: both handbook files in `docs/` | done | `ls docs` | |
| Push to GitHub (spare copy) | done | `origin/main..main` = 0 | `legacy-live` held back on purpose |

## Module 03: the stack and first server

| Item | Status | Proof | Note |
| --- | --- | --- | --- |
| Stack: TypeScript, Node, Astro server mode, SQLite, Stripe Checkout, Cloudflare | done | `package.json`, `astro.config.mjs`, `src/lib/db.ts` (`node:sqlite`) | |
| Every setting from env vars (PORT, DATA_DIR, SITE_URL, MAIL_MODE), no machine paths in code | done | `src/lib/config.ts`; tests "names every missing setting", "refuses a bad port, a relative data folder ..."; `notes/2026-12-10-linux-ready/` §1-2 | |
| One products file feeds every page | done | rule 7; master audit "Facts" | |
| Old site moved to `legacy/` untouched | done | `git log -1 -- legacy`: 28e0f5a (2026-12-04, its creation) | |
| `/healthz` answers ok | done | `src/pages/healthz.ts`; release-routine note (`live-check` all ok) | |
| Scripts dev, build, start, typecheck | done | `package.json` scripts | |
| Box: `npm run build` and `npm start` without errors | done | start log 02:21:12 "server started"; `status.json` running | not rebuilt today (would break live) |
| Box: localhost:8080 lists the bikes (six in handbook) | done (four, owner) | CLAUDE.md "four 2026 models"; release-routine `live-check` "16 key pages 200" | lead: `npm run live-check` again if wanted |
| Box: bikes from one file, every conflict settled | done | `notes/2026-12-04-product-facts/README.md`; `node notes/2026-12-04-product-facts/extract.ts` | not re-run today |
| Box: old site untouched in `legacy/` and still live at surronking.com | done | `legacy/` unchanged since 2026-12-04; Cloudflare DNS grey records to GitHub (`notes/2026-12-09-ai-search/` "Found") | lead: open https://surronking.com once (GitHub Pages) |
| Box: owner can explain a port and `DATA_DIR` | owner | full-audit note: "Yours to confirm" | |

## Module 04: Cloudflare and the key

| Item | Status | Proof | Note |
| --- | --- | --- | --- |
| Account, two-step login, zone on Free plan, records grey | done | `notes/2026-12-06-cloudflare-dns/README.md` | |
| DNSSEC off at Porkbun before switch; nameservers changed | done | same note, step 3 | |
| Key in `CLOUDFLARE_API_KEY`, `CLOUDFLARE_EMAIL`, `CLOUDFLARE_ACCOUNT_ID` (user env vars, no file) | done | same note, step 5; secret scan clean | |
| `scripts/cf.mjs` with `dns` and `traffic` (requests, 4xx/5xx, top 10 crawlers) | done | `scripts/cf.mjs` (`crawlerName`, line 101) | plus `check` |
| Key used only for reading; ask before changes | done | every change in notes lists the owner's yes (tunnel, email, DNSSEC, TXT notes) | |
| Box: Cloudflare shows surronking.com Active | done | cloudflare-dns note, `cf.mjs check` | lead: `node scripts/cf.mjs check` (read-only) for today's state |
| Box: surronking.com opens with padlock as before | done | cloudflare-dns note "After the switch" | |
| Box: test email to the domain still arrives | skipped (owner) | cloudflare-dns note: "skipped: the owner uses no @surronking.com address" | done later in Module 07 |
| Box: Claude checked key, listed DNS, key never shown | done | cloudflare-dns note | |
| Box: `CLAUDE.md` has the Cloudflare rule | done | CLAUDE.md Owner's rules, rule 4 | |
| Box: two-step login on Cloudflare | done | cloudflare-dns note: `cf.mjs check` "two-step login is on" | |

## Module 05: the tunnel

| Item | Status | Proof | Note |
| --- | --- | --- | --- |
| Tunnel `surronking-pc`, `cloudflared` as a service | done | `notes/2026-12-06-tunnel/README.md` step 3 | |
| Route `new.surronking.com` -> `http://localhost:8080` | done | tunnel note step 4 | |
| Lock 1: Cloudflare Access on `new.` (owner's email only) | done | tunnel note step 2 | |
| Lock 2: `X-Robots-Tag: noindex` except surronking.com/www | done | test "3. sends noindex on every name except surronking.com and www.surronking.com" | |
| Real visitor address from `CF-Connecting-IP` only from the tunnel | done | test "2. uses CF-Connecting-IP only when BEHIND_CLOUDFLARE is on and ..." | |
| `ALLOWED_HOSTS`, others refused | done | test "1. answers only for the names in ALLOWED_HOSTS" (421) | |
| Secure when forwarded proto is https | done | test "4. treats a request as secure ..." | |
| Keep the PC awake; Windows Update active hours | done | tunnel note step 5 (`powercfg`: never sleep/hibernate; active hours 10:00-01:00) | lead/owner: re-read `powercfg` if wanted |
| Box: tunnel Healthy | done | tunnel note; start-by-itself note "Second PC restart" (4 connections) | lead: `cf.mjs check` |
| Box: `new.` opens on phone over mobile data with padlock | done (owner) | tunnel note step 5 | |
| Box: stop server -> Cloudflare error; start -> back | done (owner) | tunnel note step 5 (502 then back) | |
| Box: not logged in -> asks for a code | done | tunnel note (302 to Access) | lead: one outside request without a cookie still gets 302 |
| Box: surronking.com still old site from GitHub Pages | done | tunnel note step 4 (`Server: GitHub.com`) | lead: re-check today |

## Module 06: domain at Cloudflare

| Item | Status | Proof | Note |
| --- | --- | --- | --- |
| "Before you start" list (Active, Email Routing, card, DNSSEC off, no contact change, mailbox) | done | `notes/2026-12-06-domain-transfer/README.md` "Before" | Email Routing came after the move; nobody used @surronking.com then |
| Steps 1-6 (unlock, code, transfer, pay, contacts, approve) | done (owner) | same note "Steps" | |
| Box: listed under Domain Registration, new expiry | done | same note: expires 2028-02-21 | |
| Box: public record shows Cloudflare | done | same note: RDAP "registrar Cloudflare, Inc." | |
| Box: site opens and a test email arrives | done | site 200 (same note); email: `notes/2026-12-07-email/` Part 1 test | |
| Box: auto-renew on | done | same note: `auto_renew: true` | |
| Box: two-step login on | done | Module 04 proof | |
| Box: DNSSEC back on | lead | same note: PATCH answered `pending`; no later note confirms `active` | check `cf.mjs` or RDAP `secureDNS.delegationSigned: true` |

## Module 07: email

| Item | Status | Proof | Note |
| --- | --- | --- | --- |
| Business Gmail with two-step login | owner | email note Part 1 says it was made with two-step | the owner confirms two-step is still on |
| Email Routing: hello@ -> business Gmail | done | email note Part 1 A-D | orders@/support@ not wanted (owner) |
| Maton account, Gmail connection Active, `SK_MATON_KEY` | done | email note step 4; start log "SK_MATON_KEY set" | |
| One `sendMail()`; log mode prints | done | `src/lib/mail.ts`; test "prints MAIL to, subject, first 300 characters, sends nothing, records it" (name shortened) | |
| Reply-To hello@; contact mail Reply-To the visitor | done | tests "posts a base64url { raw } message with the key, From the mailbox, Reply-To hello@" and "... Reply-To the visitor" | |
| Try twice, record the failure in `mail_log` | done | tests "retries once after 3 seconds ..." and "does not retry other errors, and stops after two tries ..." | |
| Refuse anything not one valid address | done | test "accepts exactly one plain address" | |
| Contact form on own server; limit 5/hour; trap field; clear messages | done | `src/lib/contact.ts`; email note stage table | review and newsletter forms: skipped (owner, "later") |
| Personal email and phone removed | done | email note checklist; master audit "Wording rules"; build scan finds any Gmail address | old site fixed only on unpublished `legacy-live` |
| Links in emails never do something final when opened | done | `src/pages/order/[id].astro` has no write; order links only show the order | not in the checklist (minor) |
| `scripts/mail-check.mjs` (key set, gateway, 7-day counts, `--send`) | done | email note step 7 | |
| Move to a paid mailbox at our own domain "when orders are real" | not done | no note | advice; owner's choice later. Not in the checklist |
| Box: mail to hello@ from another account arrives | done (owner) | email note Part 1 test | lead/owner: re-test after go-live DNS changes (checklist §6) |
| Box: stage prints, nothing reaches an inbox | done | email note stage table; `MAIL_MODE=send` refused unless live (test "only the live copy may send real email") | |
| Box: live sends real email, seconds, not spam, reply to hello@ | done (owner) | email note "Finished": 4.2 s, inbox | |
| Box: personal email and phone gone from page code | done | email note checklist | |

## Module 08: the store

| Item | Status | Proof | Note |
| --- | --- | --- | --- |
| Step 1: gate, loading screen, music, effects, emoji, floating buttons, scripted chat, extra sections removed | done | master audit "Passed"; design note | |
| Step 2: tokens in one file; one accent; Inter; spacing scale; two button kinds; one main per screen | done | `src/styles/tokens.css`, `base.css`; CLAUDE.md design system | dark background in handbook; light page chosen (design note) |
| `/styleguide`, not linked or indexed | done | master audit: "/styleguide 404 on live"; robots.txt `Disallow: /styleguide` (`src/lib/seo.ts:185`) | |
| Contrast WCAG AA; respect "reduce motion" | done (reduce motion); lead (contrast) | `src/styles/tokens.css:77` `prefers-reduced-motion`; contrast ratios in design note | checklist §4 has contrast, not reduce motion |
| Step 3: home and bike page blueprints, phone first | done | design note step 7 checklist | header "Cart" link dropped (no cart, owner) |
| Comparison, 4 policy pages, contact, about, order confirmation | done | `src/pages/` list | |
| About page names who runs the store | skipped (owner) | commit 8ce3062; test "the owner's personal name is only in the legal text, never on About or Help (owner, 2026-12-10)" | also Module 09 "a real person" |
| Step 4: say what it is; claims true; hard parts exact; one reply-time voice; no fake reviews; numbers from data | done | `policies.ts:108` "We reply within one business day."; content tests in `tests/products.test.ts`; master audit proofreading | |
| Collect real reviews by email after delivery | not done | no code or note | later (owner: reviews "later"); not in the checklist |
| Step 5: 5+ photos per bike (side, 3/4, details, with a person) | not done | `public/photos/`: one photo per colour | supplier's set only (CLAUDE.md); no owner decision recorded; not in the checklist |
| Step 5: sizes and modern format (WebP/AVIF at 400, 800, 1600) | done (partly) | WebP 1200 + 800 copies; test "every 1200-wide photo has its 800-wide phone copy" | no AVIF, no 400/1600; largest served photo 265 KB |
| Step 5: width and height on every image; lazy below the fold | done | `src/components/BikePhoto.astro` (width, height, loading, srcset) | |
| Step 5: no video on our server | done | no video or audio file in `public/` | |
| Step 6: server makes the Checkout Session; price from products file | done | tests "a price sent by the browser is ignored", "only a bike and colour from products.ts are accepted" | |
| Verify webhook signature; same webhook twice = one order | done | tests "refuses an event without a valid signature ..." and "the same event twice: one order paid, one set of emails" | |
| Test paid, declined, abandoned | done (stage) | master audit "Checkout (Stripe sandbox)" | |
| Test keys on stage, live keys on live, env vars only | done (test) / go-live (live) | `src/lib/stripe-keys.ts`; tests "live reads the live names ...", "stage ignores the live names and refuses a live key" | |
| Step 7: review loop at 390 and 1440 | done | design note step 7; master audit sweep | |
| Box: first phone screen: bike, what we sell, one button, nothing pops up | done | design note step 7 checklist | lead: phone check (checklist §3) |
| Box: no music, moving background, emoji icons, nothing over a button | done | same | |
| Box: own address per bike; photo changes with colour | done | master audit "Photos" (26 colour checks) | |
| Box: no two sentences disagree; numbers from data | done | master audit "Facts"; ai-search step 3 "No two pages disagreed" | |
| Box: `/shipping`, `/returns`, `/privacy`, `/terms` open | done | design note step 7 (200) | |
| Box: stage test purchase: right model and colour, both emails printed | done | `notes/2026-12-08-stripe-checkout/`; browser walk in `npm run check` (release-routine note) | |
| Box: home under 1 MB on a phone | done | design note: 760 KB; master audit "Weight" | measured 2026-12-08; lead: re-measure (checklist §8) |
| Box: a stranger says in 5 s what it sells | owner | design note: "the owner's to do" | |

## Module 09: Google

| Item | Status | Proof | Note |
| --- | --- | --- | --- |
| One page per bike, short lowercase addresses | done | `/bikes/<slug>`; seo note step 1 | |
| Title under ~60, store name last; unique descriptions | done | tests "every title is 60 characters or fewer ...", "every description is 70 to 160 characters and unique" | |
| One h1 per page | done | seo note "Checked on stage" (crawl.mjs) | |
| Canonical from `SITE_URL` | done | seo note steps 2-5 | |
| Share cards 1200x630 per bike | done | `public/share/<slug>.jpg`; seo note | |
| `sitemap.xml` from data with true dates; `robots.txt` points to it, closes /team, /api, /order | done | tests "the sitemap lists every public page ..." and "robots.txt points to the sitemap ..."; `src/lib/seo.ts:185` | |
| Product data per bike, Organization data on home, FAQ data only where visible | done | test "each bike: name, price and currency from products.ts, back order (never in stock) ..."; seo note | `BackOrder` and 42-56 days: owner, 2026-12-09 |
| Real 404 | done | seo note; master audit (own 404 page) | |
| Search Console (Domain, DNS TXT) and Bing verified | done | seo note step 6 (TXT added with the owner's yes; both verified 2026-12-09) | |
| Submit sitemap, URL inspection, request indexing | go-live | seo note "Left for go-live" | |
| Guides with sourced facts; signed by a real person | skipped (owner) | seo note: "only with facts from sources read and the owner's say"; About has no personal name (owner) | not in the checklist |
| Weekly Search Console look (prompt) | go-live | seo note "Weekly look once Search Console has data" | |
| Box: own title and description per bike | done | tests above | |
| Box: sitemap lists every public page; robots points to it | done | tests above | |
| Box: Rich Results Test reads product data without errors | done (owner, pasted code) / go-live (by URL) | seo note "Rich Results Test result" (valid, 0 errors) | |
| Box: Search Console and Bing verified | done | seo note step 6 | |
| Box: `/nothing-here` answers 404 | done | seo note; master audit | |
| Test name stays locked (common mistake) | done | Module 05 locks | lead: re-check Access on `new.` |

## Module 10: AI search

| Item | Status | Proof | Note |
| --- | --- | --- | --- |
| Crawler names from official docs | done | ai-search note step 1 (sources listed) | |
| robots.txt allows search, agent and (owner) training crawlers; private areas closed | done | test "robots.txt names every search, fetch and training crawler in the one group ..." | |
| Cloudflare AI crawler policies Allow; Bot Fight Mode checked | go-live | ai-search note "At go-live"; CLAUDE.md Module 10 | |
| Bing Webmaster Tools | done | seo note step 6 | |
| Facts as text; direct answers; same fact everywhere | done | ai-search note step 3 (plain-text read) | |
| "Prices checked on" date | skipped (owner) | ai-search note owner's answer 4 | |
| `llms.txt` from data | done | test "llms.txt: the store, every bike with its price and link, ..." | |
| Count visits from assistants (referrer sites, `utm_source`) | done | test "sources are names only: search engines, AI assistants (by site or utm_source), direct, other" | |
| "How did you hear about us?" question | skipped (owner) | ai-search note last line | not in the checklist |
| Crawlers by name and answer code from Cloudflare (`scripts/crawler-check.mjs`) | go-live | ai-search note: script to be written at go-live; `cf.mjs traffic` has top 10 crawlers | script does not exist yet |
| Box: robots.txt names and allows AI search and agent crawlers | done | test above | |
| Box: `/llms.txt` opens and lists key pages | done | test above; ai-search note step 2 | |
| Box: crawler check shows none refused | go-live | needs real traffic on surronking.com | |
| Box: "read it like an assistant" answers everything from our text | done | ai-search note step 3 + owner's answers | |
| Box: visit counts have a line for assistants | done | `src/lib/visits.ts` sources; `/team/funnel` | |

## Module 11: accounts, team area, counts

| Item | Status | Proof | Note |
| --- | --- | --- | --- |
| Team accounts only, made by a command; password never shown | done | `tools/team-account.ts`; team-login note | |
| Passwords: salted slow hash, minimum length | done | tests "only a salted scrypt hash is stored ...", 12-character minimum (team-login note) | scrypt N=2^17 |
| Proving the email (6-digit code) | skipped (owner) | team-login note: no sign-up, no email codes | no customer accounts |
| Session: random token, HttpOnly, Secure, SameSite, hash stored, logout deletes | done | tests "the server keeps only a hash of the cookie key ...", "the cookie is HttpOnly, Secure, SameSite=Strict ..." | |
| Limits per visitor and per account, by real address | done | tests "the pause counts per account ...", "... per visitor ..." | 5 tries, not 6 (team-login decision) |
| "Wrong email or password" for both | done | test "an unknown email gets the same answer as a wrong password ..." | |
| Forgotten password by email code | skipped (owner) | team-login note decision 2: reset with `npm run team-account` on the PC | |
| Roles checked on the server every request | done | tests "every spelling of a team address is checked ...", "the middleware guards team addresses before any page runs ..." | team role only |
| Unfinished sign-ups reminder/removal | skipped (owner) | no sign-up | |
| Action log of team actions | done | `action_log` table (`src/lib/db.ts:98`); team-pages note | |
| Team portal: Orders (status, tracking, email to buyer) | done | team-pages note; `tests/team.test.ts` | |
| Team portal: People page | skipped (owner) | module-11-check note "Not built, on purpose" | |
| Team portal: Funnel, Messages, Mail log, Health (incl. last backup, last restart) | done | `src/pages/team/*`; `src/lib/team.ts:107` "Site started", backup lines 159-204 | |
| Emails partly hidden until clicked | done | `src/pages/team/index.astro:38-39` (`maskEmail` in `<details>`) | not in the checklist (minor) |
| Own visit counts: fixed event list, no addresses, real visits only if the report arrives | done | `src/lib/visits.ts`; test "pages count under known names; anything else is \"other\"" | counts in the database, not a file per day (owner) |
| Privacy policy says what is counted | done | team-login note decision 4; test "says we never sell data and set no cookies" | |
| `npm run funnel` | done | `scripts/funnel.mjs` | |
| Weekly question | go-live | module-11-check note | needs a week of real visits |
| Test forms with double taps, empty fields, back button, slow connection | done (partly) | test "an empty form sent twice quickly is never a wrong try"; "one click, one email" | back button and slow connection: checklist §3-4 (lead) |
| Box: not logged in -> login page; typed addresses don't get around it | done | module-11-check note item 1 | |
| Box: six wrong passwords lock tries and say so | done (5, owner) | module-11-check item 2; test "5 wrong passwords pause ..." | |
| Box: stage test order on Orders; status change prints email | done | module-11-check item 3 | |
| Box: Funnel shows real visitors apart from all requests | done | module-11-check item 4 | |
| Box: every accounts rule has a passing test, seen | done | `tests/auth.test.ts`: all pass today (212/212) | |

## Module 12: ship safely

| Item | Status | Proof | Note |
| --- | --- | --- | --- |
| Two copies; stage with live keys removed | done | test "stage ignores the live names and refuses a live key"; release-routine note (names removed) | |
| `npm run stage` own folder, refuses busy 8081 | done | `tools/stage.ts`; release-routine note | |
| `npm run check`: types, tests, browser walk at 390/1440, scan of browser files | done | `package.json` "check"; release-routine note | full run not done today (needs stage) |
| `npm run backup` to `pre-deploy-...`, verified | done | `tools/backup.ts`; `backups\pre-deploy-2026-12-10-0221-about-no-name` | |
| Go live: build, clean stop, start | done | start log 02:21:04 "stopped as asked", 02:21:12 "started" | |
| `npm run live-check` (pages, form refusal, counts) | done (local) / go-live (`--outside`) | release-routine note | |
| Commit and note | done | 8ce3062 at 02:20, pushed | |
| Box: one command builds stage; one runs every check | done | `npm run stage`, `npm run check` | |
| Box: deliberate mistake makes checks fail | done | release-routine note "Deliberate mistake"; script-rule note | |
| Box: backup from before the last release; owner knows how to copy it back | done / owner | `pre-deploy-2026-12-10-0221-about-no-name` matches release 02:21; `npm run restore` practised on stage (release-routine note) | owner confirms they know it |
| Go-live day steps 1-10 | go-live | checklist §12 | owner said: not before the audit |
| Write down the exact old DNS records first in `notes/<date>-go-live/README.md` | go-live | handbook go-live prompt | **not in the checklist** |
| Box: https://surronking.com shows new site; http and www end up there; GitHub Pages off | go-live | | |
| Repository private after Pages is off | go-live (owner) | handbook step 10 | public now; master audit finding 10 |

## Module 13: keep it running

| Item | Status | Proof | Note |
| --- | --- | --- | --- |
| Tunnel starts by itself (service) | done | start-by-itself note: `cloudflared` Automatic, Running | lead: `Get-Service cloudflared` |
| Server start-up task, normal user, not "highest privileges" | done | task `surronking-live` as `surronking-site`; start log 01:50:35 and 01:56:13 "rights: normal (medium integrity, not administrator)" | |
| Start log line each start | done | `C:\SiteData\surronking\live\service\start-log.txt` | |
| Starts again if it stops | done | start-by-itself note "Server ended hard" row | stage test |
| Clean stop for releases | done | start log "server stopped as asked (code 0 ...)" | |
| Site user has only the project and data folders | done (partly) | start-by-itself note: `surronking-site` only in Users, deny-write rule on `C:\Projects` | data folders are writable by all Authenticated Users (nightly-backups note); **not in the checklist** |
| Box: after a PC restart, no login, site opens from phone | done (owner) | start-by-itself note "Second PC restart, now as surronking-site" | first 40 s after boot: error 1033 (expected) |
| Box: server not running as administrator | done | start log 02:21 run is in the service started 01:56:13 as `surronking-site`, "rights: normal" | |
| Nightly backup 3 AM, keep 14 days, never delete pre-deploy | done (code) / not done (first live run) | test "deletes nightly backups older than 14 days and never a pre-deploy backup"; no `nightly-` folder and no `jobs.json` at 02:27 | first live run due 03:00 tonight |
| Off-PC copy weekly to a private cloud folder | done (one copy) | `offsite-copy\pre-deploy-2026-12-10-0114-...`; `.env.live` `OFFSITE_DIR` (nightly-backups note) | owner: visible on drive.google.com, shared with nobody |
| Keys in a password manager | owner | nothing recorded | **not in the checklist**; needed to rebuild after a dead PC |
| Monthly restore test | done (stage, by hand) / not done (live) | nightly-backups note: `restore-test -- --stage` passed; live job due after tonight's backup | into a temp folder, not stage (on purpose) |
| Box: backup from last night exists and restore test passed | not done | no `nightly-` folder, no `jobs.json` | re-check after 03:00 (Health page or `jobs.json`) |
| Box: one copy outside the home | done / owner | off-PC folder holds one backup | owner confirms it uploaded (Drive runs only while owner is signed in) |
| Box: outside monitor emails when down, tested 5 minutes | go-live | CLAUDE.md "The uptime monitor waits for go-live" | |
| Box: Linux audit lists nothing Windows-only in the app | done | `notes/2026-12-10-linux-ready/README.md` §1 | |
| Know when something is wrong: Health page, `cf.mjs traffic` | done | `/team/health`; `scripts/cf.mjs` | |
| Cloudflare caches photos, CSS, scripts; never team, order, api | go-live | `notes/2026-12-10-cloudflare-cache/` (written, nothing changed) | checklist lacks a check that team/order/api answers are NOT cached |
| Treat the PC as a server (one heavy job, start log first) | owner | | checklist §8 last line |
| Linux move plan (systemd, same tunnel, rollback) | done | linux-ready note | |

## Module 13 security list

| Item | Status | Proof | Note |
| --- | --- | --- | --- |
| Two-step login: Cloudflare | done | cloudflare-dns note (`cf.mjs check`) | |
| Two-step login: GitHub, Stripe, Google, Maton | owner | not recorded | each account's security page |
| Every secret in an env var; none in project, git, chat | done | secret scan; history scan; start log names keys only | chat: owner |
| HTTPS only | go-live | "Always Use HTTPS" is go-live step 4; Access on `new.` is HTTPS already | |
| Server refuses unknown host names | done | test "1. answers only for the names in ALLOWED_HOSTS"; master audit "unknown Host 421" | |
| Visitor input checked on the server; never trust price, role, identity | done | tests "a price sent by the browser is ignored", team guard tests, contact tests | |
| Passwords hashed, protected cookies, limits | done | `tests/auth.test.ts` (Module 11) | |
| Content security policy; no script in pages | done | test "scripts: files from this site only, nothing written into a page (Module 13)"; `notes/2026-12-10-script-rule/` | |
| Private logic on the server | done | `tools/build-scan.ts`; test "finds server modules, environment access, key names, ..." | |
| Logs without passwords, keys, card details | done (files) / lead (database logs) | scan of start log and server log today: 0 hits; test "the key never appears in printed lines, results or the mail log" | `mail_log`/`action_log` in the live database not read (rule 2) |
| Monthly package updates and tests | lead | packages installed 2026-12-04 to 12-10 (`git log -- package.json`); tests pass today | `npm audit` / `npm outdated` never recorded |
| `/security-review` before releases touching logins, payments, forms | not done | no note records one (grep "security-review" in notes: only the checklist) | Modules 8 and 11 added checkout and login |

## Appendix A: the CLAUDE.md rules

| Rule | Status | Proof | Note |
| --- | --- | --- | --- |
| Text is in CLAUDE.md word for word | done | diff: identical | |
| 1 Secrets only in env vars | done | secret and history scans; start log prints names only | |
| 2 Never test on live data | done | stage, temp folders (restore test), `live-check` read-only | |
| 3 Ask before restart, delete, real email, money, removing visible things | done | owner's yes recorded in notes (email send, live restarts, Cloudflare) | |
| 4 Cloudflare: read freely, show and wait before changes | done | tunnel, email, DNSSEC and TXT notes each record the owner's yes | |
| 5 One change, checks, proof, commit | done | commit history; notes with check output | |
| 6 Look first; check official docs | done | notes cite docs read (Maton, Google, crawler docs, Microsoft task docs) | |
| 7 Every fact from `products.ts`/`policies.ts` | done | master audit "Facts"; `tests/products.test.ts` | |
| 8 No invented reviews, counters, urgency | done | test "... no ratings" (structured data); content tests | |
| 9 Design rules | done | design note; master audit | |
| 10 Windows, Mac, Linux; OS code only in `scripts/` | done | linux-ready note §1 | |
| 11 Private logic on the server | done | build scan | |
| 12 One stage server and one headless browser; stop what you start | done | release-routine and start-by-itself notes | not checked live today |
| 13 Investigations in `notes/<date>-<topic>/` | done | 34 dated note folders | |
| Commands listed (dev, build, start, stage, check, backup) | done | `package.json` | |

## Appendix C: the master checklist

| Line | Status | Proof | Note |
| --- | --- | --- | --- |
| 01 Claude Code in the folder; plan mode, Esc, /clear, `--resume` | owner | Module 01 above | |
| 02 Project in `C:\Projects\surronking`, history, clean status, CLAUDE.md | done | Module 02 above | |
| 03 Answers at localhost:8080; all bikes from one file | done | Module 03 above (four bikes, owner) | |
| 04 Active on Cloudflare; DNS listed with a key never shown | done | Module 04 above | |
| 05 `new.` shows the site, behind a login, Healthy tunnel | done | Module 05 above | lead: re-check today |
| 06 Registered at Cloudflare, auto-renew and two-step on | done | Module 06 above | DNSSEC: lead |
| 07 hello@ reaches the owner; live sends, stage prints | done | Module 07 above | |
| 08 Calm, bike first, agrees with itself, test order carries model and colour | done | Module 08 above | 5-second stranger test: owner |
| 09 Each bike a page; sitemap submitted; Search Console and Bing verified | done / go-live (sitemap) | Module 09 above | |
| 10 AI crawlers let in, `llms.txt`, assistant visits counted | done / go-live (Cloudflare side) | Module 10 above | |
| 11 `/team`: orders, people, funnel, health; only the team | done (no People, owner) | Module 11 above | |
| 12 Stage, checks, backup, live, check; surronking.com from the PC | done (routine) / go-live | Module 12 above | |
| 13 Starts by itself, backups restore, outside monitor, Linux plan | done (start, plan) / not done (live nightly + restore test, first run tonight) / go-live (monitor) | Module 13 above | |

---

## Asked by the handbook, missing from the checklist

1. Write down the exact old DNS records in `notes/<date>-go-live/README.md` before the switch (handbook go-live prompt). The "way back" depends on it.
2. Go-live Stripe step 3b: copy the new live Stripe keys into the `surronking-site` account by running `scripts/windows/setup-site-user.ps1` (in `notes/2026-12-08-stripe-checkout/README.md`, not in checklist §5 or §12 step 1). Without it the live service will not see the keys.
3. Keys kept in a password manager (Module 13 backups table).
4. Backups on another drive (Module 02/13): today the backups are on the same disk C: as the live data; the off-PC copy is the only second place. Owner chose this "for now".
5. Check that Cloudflare does NOT cache `/team`, `/order`, `/api` (Module 13 "Speed"); the checklist only checks that photos and `/_astro/` are cached.
6. The site account has write access only where it needs it (Module 13 "give that user only the project and data folders").
7. "Respect reduce motion" (Module 08 prompt 2).
8. Business questions from "Your site today": Stripe's rules for taking payment 6 to 8 weeks before delivery, lithium battery shipping rules, who is responsible for damage/customs, the risk of the "Surron" name. Checklist §10 only says "ask a professional" in general.
9. Module 08 step 5: five or more photos per bike, AVIF and 400/1600 sizes. Not done, and no owner decision recorded.
10. Small: emails partly hidden on team pages; email links that never act when opened; "How did you hear about us?" (skipped, owner); paid mailbox at our own domain later; collecting real reviews after delivery (later); `CLAUDE.md` under ~200 lines.

## Possible problems found (unsure where marked)

- `CLAUDE.md` line 148-149 says backups "are never deleted (owner: keep all for now; an off-PC copy comes in Module 13)". That is out of date: nightly backups are deleted after 14 days and the off-PC copy exists (CLAUDE.md line 49-50 says so). Wording only.
- `public/photos/` holds files no page uses: `ultra-bee-2026-carbon-black.png` (914 KB), `ultra-bee-2026-desert-brown.png` (928 KB) and two `-cutout.webp` files; `public/share.jpg` is unused too (seo note). They are served to anyone who asks but linked from nowhere (the style guide uses a `.png` sample on stage/dev only). Unsure whether they are kept on purpose.
- The rollback on go-live day ("put the GitHub records back") brings back the PUBLISHED old site, which is not `legacy-live` (25 commits unpushed) and still has the claims and contact details fixed there (full-audit M4-M17). Worth knowing before go-live.
- DNSSEC was left "pending" on 2026-12-06 and no later note says it became active (unsure; a lead check settles it).
- First live nightly backup, off-PC copy as `surronking-site` and restore test have not run yet (due after 03:00 tonight). If the `surronking-site` account cannot write to `BACKUP_DIR` or `OFFSITE_DIR`, it will show tonight (Health page / `jobs.json`).
