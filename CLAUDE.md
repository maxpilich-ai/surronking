# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Current state (read this first)

The one-file static site is being rebuilt as an Astro app, one plan step at a time. The "Owner's
rules" at the end (verbatim from `docs/handbook.md`, Appendix A) describe the finished target.

- **Done:** 1 Astro 7 server mode, standalone Node adapter, settings checks, `/healthz`. 2
  `products.ts`, `policies.ts`, `/` lists the bikes. 3 SQLite; `/healthz` is `ok` only if the
  database reads, else 503. 4 Stage copy (`npm run stage`, port 8081, own data, `MAIL_MODE=log`, red
  banner on stage and dev). 5 `npm run check`.
- **Module 8 is done** (owner, 2026-12-08), with the supplier's answers: 6 to 8 weeks from order to
  delivery; outside the lower 48 and DC we cancel and refund in full; cancel within 24 hours for the
  price minus $50, then until the shipping notice minus $300, after it no cancelling (numbers in
  `cancelling`); the buyer pays return shipping; main parts 12 months, wear parts 30 days; tracking
  by email when it ships (`notes/2026-12-08-master-audit/README.md`).
- **Module 9** (Google) is done (2026-12-09): titles, canonical, sitemap, robots.txt, structured data
  and share cards (`src/lib/seo.ts`); Google Search Console and Bing Webmaster Tools verified for
  surronking.com on the business Gmail (DNS TXT record `google-site-verification=...` at the root:
  never delete it). **At go-live:** submit `https://surronking.com/sitemap.xml` in both and request
  indexing (`notes/2026-12-08-seo/README.md`).
- **Module 10** (AI search) is done (2026-12-09): robots.txt names and allows the AI search,
  fetch and training crawlers (owner allows all); `/llms.txt` is built from the data files
  (`src/lib/seo.ts`). No Google Analytics (owner): visits are counted in Module 11. **At go-live:**
  Cloudflare's AI crawler settings and Bot Fight Mode, then a read-only crawler check
  (`notes/2026-12-09-ai-search/README.md`).
- **Module 11** (team area) is done (2026-12-09; check: `notes/2026-12-09-module-11-check/`, with the
  weekly funnel question to run once live has real visits; no People page, no customer accounts).
  Step 1 login (`src/lib/auth.ts`, accounts only via `npm run team-account`), step 2 team pages (`/team`, orders/messages/mail/health; order steps and buyer
  emails in `src/lib/fulfilment.ts`; stage test data `npm run stage-seed`;
  `notes/2026-12-09-team-pages/`), step 3 own visit counts (`src/lib/visits.ts`, daily totals
  only, names from fixed lists, never visitor text; `/team/funnel`; `npm run funnel`;
  `notes/2026-12-09-visit-counts/`).
- **Module 12 part A** (release routine) built 2026-12-09 (`notes/2026-12-09-release-routine/`):
  `npm run stage` builds into `dist-stage/` with live keys removed; `npm run check` adds a browser
  walk on stage; `npm run backup`, `restore`, `live-check`. **Part B (go-live day) waits:** the owner
  first wants a full pre-launch audit (checklist: `notes/2026-12-10-pre-launch-audit/`, not run yet;
  run it only when the owner says); don't start part B until they say.
- **Module 13** (keep it running), before go-live, in this order: 1 start by itself (built
  2026-12-10, `notes/2026-12-09-start-by-itself/`: clean stop in `src/start.ts`,
  `scripts/live-service.mjs`, `npm run live`, Windows task `surronking-live` installed by the owner
  with `scripts/windows/install-live-task.ps1`; PC-restart test passed 2026-12-10; since then the task runs as the
  ordinary account `surronking-site` (`scripts/windows/setup-site-user.ps1`, rights: normal; its
  keys are copied from the owner's variables by running that script again), 2
  nightly backups + monthly restore test + weekly off-PC copy, run by the live service
  (`tools/jobs.ts`, `notes/2026-12-10-nightly-backups/`; owner: keep pre-deploy backups forever,
  nightly 14 days; off-PC via Google Drive for desktop on the business account, syncing
  `OFFSITE_DIR=C:\SiteData\surronking\offsite-copy` (set up 2026-12-10; not inside the owner's profile,
  which the site account cannot write)), 3 no inline scripts + a strict
  content security policy (done 2026-12-10, `notes/2026-12-10-script-rule/`: scripts are files,
  never inlined (`astro.config.mjs`), header `script-src 'self'`; never add an inline script or
  `onclick=`), 4 Cloudflare cache rules (written 2026-12-10, `notes/2026-12-10-cloudflare-cache/`: 3 rules for go-live day, owner's yes; nothing changed yet), 5 Linux-ready report (done 2026-12-10, `notes/2026-12-10-linux-ready/`: move plan, systemd unit, rollback; nothing changed). The uptime
  monitor waits for go-live.
- **Live Stripe keys are not set, on purpose** (owner, 2026-12-08): they go in right before go-live,
  following "Before go-live" in `notes/2026-12-08-stripe-checkout/README.md`. Don't ask for them sooner.

## Product facts (`src/data/`)

- `products.ts` holds the bikes on sale: four 2026 models. The 2025 models were removed (the
  supplier doesn't sell them); never copy them back. `policies.ts` holds what applies to every order
  (tax and shipping included, made to order, 6 to 8 weeks from the order, lower 48 US states and DC
  only).
- Specs are the owner's official figures of 2026-12-05, checked against the supplier's spec sheets
  where they exist (`notes/2026-12-05-spec-sheets/`; the Ultra Bee and X2 have none yet). List
  only specs the owner has given. The buyer picks the colour on our bike page; it goes to Stripe with the order (step 6).
- After changing `products.ts`, run `node notes/2026-12-04-product-facts/extract.ts`. It reports
  differences from the old home page. A difference the owner chose is fine: record it there and say
  so in the commit. Earlier decisions: `notes/2026-12-04-product-facts/README.md`.
- **Content rules:** no crossed-out "MSRP" prices, no savings claims, no labels that cannot be
  proven, no hype. Comparisons must be true (tested). Never call us a Surron dealer or authorized
  seller, use Surron's logo, say "in stock" or where bikes ship from. Supplier rules: `policies.ts`.
- **Brand spelling is "Surron"** (owner, 2026-12-05). Use the `brand` constant, never a typed brand
  name. The 2026 Hyper Bee has no "X" in its name.
- The **Light Bee X2** is a different bike from the 2026 Light Bee X (added 2026-12-05; figures in
  `notes/2026-12-05-light-bee-x2/`). Hyper Bee colours: Yellow, Blue, Green (supplier's names).
- **Photos: only the supplier's** (permission 2026-12-05). They go in `public/photos/` and are
  listed per colour in `products.ts` (`photo`). A stand-in photo sets `shows` to the colour it
  really shows, and the page says so. Colours without a photo show grey placeholders. Every other photo on the old site came from Google without
  permission, and its videos' source is unconfirmed: never copy them into the new site
  (`tests/products.test.ts` fails if one is copied).
- `photos-new/` is the owner's git-ignored drop folder for supplier files. Copy chosen photos into
  `public/photos/` (and the `legacy-live` branch); shrink big ones with
  `notes/2026-12-05-supplier-photos/resize.mjs`.

## Where the live site comes from

- **Since go-live (2026-12-11) surronking.com and www are the NEW app**: Cloudflare DNS (proxied
  CNAMEs) → tunnel `surronking-pc` → `http://localhost:8080` (the live copy). Ordering is closed:
  no live Stripe keys, and `checkoutOpen()` keeps live closed until sales tax is collected; Buy
  is "Get notified when ordering opens". new.surronking.com keeps its Access login. Switch, checks
  and how to undo: `notes/2026-12-11-go-live/`.
- The OLD site is the **`legacy-live` branch** on GitHub Pages, no longer reached through
  surronking.com. Leave it as it is; never push it unless the owner asks.
- `main` holds the new app plus `legacy/`, a frozen copy of the old site as it was before the
  rebuild. `legacy-live` has moved on since (no 2025 bikes, no chatbot, no Compare section). Leave
  `legacy/` unchanged; read it for content and never copy its code. Pushing `main` doesn't change it.
- The old site keeps its other photos until the supplier's replace them. Never rewrite Git history.

## Commands

```
npm install          install the tools (first time, or after package.json changes)
npm run dev          development server, reloads on save: .env.dev → http://127.0.0.1:4321
npm run build        build the site into dist/ (the live copy's build)
npm start            run dist/, LIVE copy: .env.live → http://127.0.0.1:8080
npm run stage        build into dist-stage/ and run the STAGE copy: .env.stage → http://127.0.0.1:8081
                     (live keys removed from its environment; refuses if 8081 is in use; Ctrl+C stops)
npm run typecheck    TypeScript + Astro checks (astro check)
npm test             all tests in tests/ (Node's built-in test runner)
npm run secrets      secret scan: tools/secret-scan.ts
npm run check-code   typecheck + tests + secret scan (no stage needed; for quick runs while working)
npm run check        check-code + build scan + browser walk on stage (needs a fresh npm run stage).
                     Run before every commit. Screenshots in check-shots/ (git-ignored)
npm run backup -- <name>        back up live data into BACKUP_DIR (--stage: the stage copy)
npm run restore -- <folder> --stage|--live   put a backup back (copy must be stopped; owner's yes for live)
npm run backup -- --nightly / npm run offsite-copy / npm run restore-test   the live service's jobs
                     (run by hand too; restore-test uses a temp folder and port 8082, never a data folder)
npm run live-check   read-only checks of the running live copy, counts vs the last backup
                     (-- --outside after go-live: through https://surronking.com)
npm run live -- status|stop|start|restart [--stage]   the live service (scripts/live-service.mjs):
                     stop/restart are clean; stop/start/restart live only with the owner's yes
node scripts/cf.mjs check|dns|traffic   Cloudflare, read-only (key from CLOUDFLARE_* env vars)
npm run mail-check   Maton key, gateway, live mail_log (read-only); add -- --send for ONE real
                     test email (ask the owner first)
```

`start` runs the last `npm run build`. **Never `npm run build` while the live
copy runs** (or restart it straight after, with the owner's yes): the server loads page files on
first visit, and a new build replaces them, so unvisited pages answer 500. `npm run stage` is safe
while live runs (it never touches `dist/`). Stop stage with TaskStop, then kill leftovers whose command
line matches `tools[\\/]stage\.ts|--build dist-stage`. Release: `npm run stage`, `npm run check`, ask
the owner "Restart the live site now?", `npm run backup -- <name>`, stop live, `npm run build`, start
live, `npm run live-check`, commit, push main. Once the `surronking-live` task runs live, stop and
start it ONLY with `npm run live -- stop` / `start` (clean), never by killing node processes by
pattern; until then live is a hand-started `npm start` in a background task. One test file: `node --test
tests/products.test.ts`; by name: `node --test --test-name-pattern="default colour"
"tests/**/*.test.ts"`.

## Database

- `src/lib/db.ts` is the only file that touches SQLite: Node's built-in `node:sqlite` (nothing to
  install), class name `DatabaseSync` (`@types/node` 26.6 lacks the newer name `Database`).
- Migrations are the `migrations` list in `db.ts`, tracked with `PRAGMA user_version`, each in a
  transaction. **Never edit, remove or reorder a committed entry; add new ones at the end.** A
  database newer than the code is refused, never touched.
- `src/start.ts` creates or upgrades the database before the server starts; the site then shares one
  connection from `getDatabase()`. **The live copy never creates a new one by itself**: if its
  database is missing it refuses to start (`assertLiveDatabase`); bring data back with `npm run
  restore`, or for a brand-new shop only, `npm start -- --create-database`.
- WAL mode: `surronking.db-wal` and `-shm` sit next to it. **Never back up by copying the `.db` file
  alone**; `npm run backup` uses `backup()` from `node:sqlite` (`src/lib/backup.ts`). Backups go in
  `BACKUP_DIR` (`.env.live`, now `C:\SiteData\surronking\backups`). Pre-deploy backups are kept
  forever, nightly ones 14 days (`retention.nightlyBackupDays`, also on the Privacy page); a
  restore moves the replaced data to `replaced-...` there. **Backup vault** (built 2026-12-10,
  `notes/2026-12-10-backup-vault/`; installed by the owner 2026-12-10 with
  `scripts/windows/install-backup-vault.ps1` as administrator, `VAULT_DIR=C:\SiteVault` in
  `.env.live`; the installed script is the copy in `C:\SiteVault\tools`, so a change to
  `backup-vault.ps1` only takes effect when the owner runs the installer again): the hourly SYSTEM task
  `surronking-backup-vault` copies finished live backups into `VAULT_DIR` (default
  `C:\SiteVault`), which the site's account can't open; Health reads only its `status` folder. A
  first design (a SYSTEM task changing rights in BACKUP_DIR) was withdrawn because the site's
  account could redirect it with folder links. Never let a SYSTEM or administrator task change,
  delete or follow links in a folder the site's account can write. The live service process itself (`live-service.mjs`)
  only loads new code when the `surronking-live` task restarts; `npm run live -- restart`
  restarts the server only.

## Tests and the secret scan

- Tests are plain `.ts` files in `tests/`, run by `node --test`. Use `os.tmpdir()` for paths, never
  `C:\` paths, so they pass on Linux too.
- `tests/products.test.ts` enforces the content rules. Never weaken a test to make it pass: ask.
- The secret scan checks every file Git would publish plus the `.env.*` files, which may contain
  only `SITE_COPY`, `HOST`, `PORT`, `DATA_DIR`, `SITE_URL`, `MAIL_MODE`, `ALLOWED_HOSTS`,
  `BEHIND_CLOUDFLARE`, `BACKUP_DIR`, `OFFSITE_DIR` and `VAULT_DIR` (`ALLOWED_SETTINGS` in
  `tools/secrets.ts`). It also looks for the values of environment variables with secret-looking
  names, and prints place and kind, never the value. A test needing a fake key must glue it together
  at runtime (see `tests/secrets.test.ts`).

## Settings and secrets

- Each copy has its own git-ignored settings file (`.env.live`, `.env.stage`, `.env.dev`);
  `.env.example` is the committed template. These files hold **only non-secret settings**.
- `src/lib/config.ts` checks `SITE_COPY` (`live`/`stage`/`dev`), `HOST`, `PORT`, `DATA_DIR`,
  `SITE_URL`, `MAIL_MODE`. **`MAIL_MODE=send` is refused unless `SITE_COPY=live`.** `src/start.ts`
  (run directly by Node) checks them before importing `dist/server/entry.mjs`, exits with a clear
  message if anything is wrong, and refuses a `DATA_DIR` inside the project. Data folders live under
  `C:\SiteData\surronking\` (`live`, `stage`, `dev`).
- The built server reads `HOST`/`PORT` at runtime, so one build serves every copy;
  `astro.config.mjs` uses them only for `npm run dev`.
- Every page includes `src/components/CopyBanner.astro` at the top of `<body>`.
- **Behind the Cloudflare Tunnel** (Module 5): `src/middleware.ts` applies `src/lib/request-guard.ts`.
  It refuses names not in `ALLOWED_HOSTS` (421), sends `X-Robots-Tag: noindex` except on
  `surronking.com`/`www`, and sets `locals.visitorIp`/`locals.secure` from `CF-Connecting-IP`/
  `X-Forwarded-Proto` only when `BEHIND_CLOUDFLARE=1` (live only) and the request came from this PC.
  Read the Host header, never `context.url.hostname` (Astro sets it to "localhost"). Use
  `locals.visitorIp` for anything counted per visitor. Static files in `dist/client` skip middleware.
- **Checkout** (Module 8 step 6): Buy posts to `/api/checkout` (`src/lib/checkout.ts`), which saves an
  order (`orders` table, `src/lib/orders.ts`) with the price from `products.ts` and redirects to Stripe.
  `/api/stripe/webhook` checks the signature, marks it paid once, emails buyer and owner. `/order/<id>?key=`
  is the confirmation. Only `src/lib/stripe.ts` talks to Stripe. Live reads `SK_STRIPE_SECRET_KEY`/
  `SK_STRIPE_WEBHOOK_SECRET`; stage and dev read `SK_STRIPE_TEST_SECRET_KEY`/`SK_STRIPE_TEST_WEBHOOK_SECRET`
  and refuse live keys (`src/lib/stripe-keys.ts`). Without keys, Buy falls back to the temporary `/checkout`.
- **Mail** (Module 7): every email goes through `sendMail()` in `src/lib/mail.ts`. `MAIL_MODE=log`
  prints and sends nothing; `send` posts to the Maton gateway (`api.maton.ai`, key `SK_MATON_KEY`).
  From = the business name plus the mailbox Gmail reports (the business Gmail is never written in
  code); Reply-To defaults to `contact.email` (`policies.ts`). Each attempt goes in `mail_log`.
- **Contact form** (`/contact`, `src/lib/contact.ts`): plain HTML form posting to itself, works
  without JavaScript. Emails go to `OWNER_MAILBOX` (the business Gmail, looked up at send time), not
  hello@: Gmail hides mail forwarded back to the account that sent it. Hidden trap field `website`; 5 accepted messages an hour per `locals.visitorIp`
  (in memory). Astro's `checkOrigin` is **off** (it compares with `http://localhost:8080` behind the
  tunnel); `isCrossSiteSubmission` in the middleware refuses forged posts instead.
- **Design system** (Module 8, `notes/2026-12-07-design/`): light page, one accent (purple
  `#7a1fd6`), Inter via Astro's `fonts` config (downloaded at build, served from the site). All
  values live in `src/styles/tokens.css`; shared pieces in `base.css` (`.button-main` once per
  screen, `.button-second`, `.field`, `.stage`, `.card`). Never type a colour or pixel size into a
  page. New pages use `src/layouts/Base.astro` (`Page.astro` for text pages); questions and answers
  come from `src/lib/help.ts`, compare values from `compareRows` in `src/lib/specs.ts`; `Icon.astro` for icons, never emoji. `/styleguide`
  is stage/dev only (404 on live). Every bike photo stands on `.stage`, whose `--stage-fill` is the
  Ultra Bee's tan-to-white fade (owner's pick, 2026-12-08); photos must be cut out to sit on it
  (`notes/2026-12-07-photo-cutouts/`). Screenshots: `node notes/2026-12-07-design/shot.mjs <url> <dir>`.
  No cart: Buy goes straight to Stripe Checkout for one bike and colour.
- `tsconfig.json` sets `erasableSyntaxOnly`: no enums, namespaces or constructor parameter
  properties in anything `src/start.ts` imports.
- The adapter logs "Enabling sessions with filesystem storage". Sessions are unused; if ever used,
  their storage must point inside `DATA_DIR`.
- **Keys and passwords** (Stripe, Maton, Cloudflare, e.g. `SK_STRIPE_SECRET_KEY`,
  `SK_STRIPE_WEBHOOK_SECRET`, `CLOUDFLARE_API_KEY`) **never go in any file in the project**, not
  even a git-ignored one. They live only in the owner's Windows environment variables (later, the
  server's), copied for the live site into the `surronking-site` account's variables by
  `scripts/windows/setup-site-user.ps1` (never shown), read from `process.env`. If one is missing, name the variable; never ask for, print or
  write its value.

## The old site (`legacy/` and the `legacy-live` branch)

- View it with `python -m http.server 8000` from its folder. Its forms and checkout are live even
  locally: the contact form sends real email, BUY NOW opens real Stripe links.
- `index.html` is the whole store: `<head>` (consent-gated GA, JSON-LD), one big `<style>`, markup,
  then scripts. `blog.html` and `404.html` carry their own copied CSS.
- Inline `onclick=` attributes call global functions (`addToCart`, `selectColor`, `toggleFaq`,
  `openPolicy`, `toggleCart`, ...): keep them global.
- Overlays share `lockBody()`/`unlockBody()`, a counter: pair every open with exactly one close, or
  scrolling stays locked.
- Entry gate on every visit: `acceptEntryGate()` loads GA and starts music (Safari autoplay needs
  that one gesture).
- No backend. Stripe Payment Links (one fixed URL per model: the chosen colour is **not** sent),
  FormSubmit.co (recipient base64'd in `atob(...)`), Google Analytics `G-90J4TB8V42`, Google Fonts.
  `localStorage`: `surron_cart`, `sk_reviews` (stays in that visitor's browser),
  `surron_cookies`/`surron_terms`.
- **Product facts are duplicated; change all copies together:** card markup in `#bikes` (price,
  speedometer `data-speed`/`--needle-end`, swatches, BUY NOW, `addToCart('<name>', <price>, this)`),
  JSON-LD `Product` blocks, `stripeLinks` (keyed by the exact `addToCart` name),
  `bikeColors`/`bikeImages` (keyed by `data-bike`; colour names match the swatch tooltips), the
  review form's `<select id="rBike">`, `sitemap.xml` and `blog.html`. The legal text exists twice:
  the entry gate paragraph and `policyData.terms`.
- Dead code: `makeBikeSVG`, `bikeColorDefs`, `getSelectedColor`, `launchConfetti`,
  `originalContactHandler`, `currentBike`, the `img[data-src]` lazy loader. Unused files:
  `on-my-own.mp3`, `favicon.png`, `favicon-32.png`, `lightBeeX-4.png`.

## Owner's rules (from docs/handbook.md, Appendix A, verbatim)

```text
# surronking.com

## What this is
A small web store I host myself from my own PC, reached through a Cloudflare
Tunnel. I am learning as we build: explain in plain words and keep answers short.

## Stack
TypeScript on Node.js LTS. Astro in server mode. SQLite in DATA_DIR. Stripe
Checkout. Email through the Maton Gmail gateway. Cloudflare for DNS and tunnel.

## Commands
npm run dev         development server
npm run build       build the site
npm start           live copy, port 8080
npm run stage       stage copy, port 8081, test data, MAIL_MODE=log
npm run check       typecheck, tests, browser run, secret scan
npm run backup      copy the live data folder to the backup folder

## Rules that always apply
1. Secrets live only in environment variables. Never print one, never write one
   to a file, never commit one. Refer to a key by its variable name only.
2. Never test on live data. Use the stage copy.
3. Ask me first, and wait for my yes, before you: restart the live site, delete
   anything, send a real email, spend money, or remove something visitors can
   see.
4. Cloudflare: the key in CLOUDFLARE_API_KEY (used with CLOUDFLARE_EMAIL) has
   FULL access to my account. Reading is always fine. Before any call that
   creates, changes or deletes something there, show me exactly what will
   change and wait for my yes. Never delete a domain, and never touch billing,
   members or the domain's registration unless I ask for that in my own words.
5. One change at a time. After each: run the checks, show me proof, commit with
   a message a stranger would understand.
6. Look before you change. Read the file or run the command instead of
   guessing. Check the current official docs for Astro, Stripe, Cloudflare and
   Maton before using them: your memory of them may be out of date.
7. Every fact on the site (spec, price, colour, delivery time, policy) comes
   from src/data/products.ts or src/data/policies.ts. Never type a number or a
   promise into a page by hand.
8. No invented reviews, counters, countdowns or urgency. Every claim is true.
9. Design: only the tokens and components in the design system. One accent
   colour. No emoji as icons. Nothing that moves on its own. No pop-ups on
   arrival. Phone width first.
10. The app must run on Windows, Mac and Linux. OS-specific code only in
    scripts/.
11. Private logic stays on the server. The browser gets results only.
12. One stage server and one headless browser at a time. Stop what you start.
13. Investigations go in notes/[date]-[topic]/ with a README of what was
    checked, found and changed, plus the scripts used.

## Where things are
Code:     this folder (git)
Data:     the folder in DATA_DIR, outside this project. Never in git.
Backups:  the folder in BACKUP_DIR
Handbook: docs/handbook.md
```
