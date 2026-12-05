# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Current state (read this first)

The project is being rebuilt from a one-file static site into an Astro app,
one plan step at a time. The "Owner's rules" section further down (copied
word for word from `docs/handbook.md`, Appendix A) describes the finished
target. Only some of it exists so far:

- **Done (step 1):** Astro 7 in server mode with the standalone Node adapter,
  settings checks, `/healthz`.
- **Done (step 2):** `src/data/products.ts` holds the bikes on sale (the three
  2026 models; the 2025 models were removed because the supplier does not
  sell them), and `/` lists
  them. `src/data/policies.ts` holds the facts that apply to every order
  (tax and shipping included, made to order, 4 to 8 weeks). The owner's
  decisions on the old site's contradictions are in
  `notes/2026-12-04-product-facts/README.md`. After changing
  `products.ts`, run `node notes/2026-12-04-product-facts/extract.ts`: it
  reports every difference from the old home page. A difference is fine when
  the owner chose it, so say so in the commit.
- **Owner's content rules from step 2:** no crossed-out "MSRP" prices, no
  savings claims, and no labels that cannot be proven (Best Seller, Popular,
  Best Value).
- **Brand spelling is "Surron"**, the manufacturer's own spelling (surron.com).
  Owner's choice of 2026-12-05, replacing the earlier "Sur-Ron". Use the
  `brand` constant in `products.ts`, never a typed brand name.
- **Specs are not yet verified.** The owner has asked the supplier for the
  official spec sheets. When they arrive, check every number in
  `products.ts` against them.
- **A new Light Bee X model is coming.** Do not add it until the owner gives
  its details.
- **Photos: only the supplier's.** The supplier gave permission to use her
  photos (2026-12-05). They go in `public/photos/` and are listed per colour
  in `products.ts` (`photo`). So far: the 2026 Light Bee X in White
  (`legacy/lbx-2026.webp`, which the owner confirmed is hers), Green and
  Purple. Black has no photo yet: it shows the White photo (`shows: 'White'`)
  and the page says "Photo shows White. Black photo coming soon." Every other
  photo on the old site was taken from Google without permission, and the
  source of its videos is unconfirmed: never copy them into the new site
  (`tests/products.test.ts` fails if one is copied). Colours without a photo
  show grey placeholders.
- `photos-new/` in the project folder is the owner's drop folder for photos
  from the supplier. It is not committed: copy the chosen files into
  `public/photos/` (and, for the old site, into `legacy-live`).
- **The live site keeps its old photos until the official ones arrive**
  (owner's decision, 2026-12-04). Do not change the `legacy-live` branch or
  `legacy/` for this. Never rewrite Git history.
- **Done (step 3):** SQLite database at `DATA_DIR/surronking.db`. `/healthz`
  answers `ok` only when the database can be read, and 503 otherwise.
- **Done (step 4):** a stage copy (`npm run stage`, port 8081, own data
  folder, `MAIL_MODE=log`). Stage and dev pages show a red banner naming the
  copy.
- **Done (step 5):** `npm run check` runs the type check, the tests and the
  secret scan.
- **Not yet:** the browser run in `npm run check` (the owner's rules list
  it; it comes once there are real pages to click through), and
  `npm run backup`. Do not pretend these exist.

### Database rules

- `src/lib/db.ts` is the only file that touches SQLite. It uses Node's
  built-in `node:sqlite` (Release candidate in Node 26), so there is nothing
  to install. It uses the class name `DatabaseSync`, because `@types/node`
  26.6 does not know the newer name `Database` (same class, no warning).
- Upgrades ("migrations") are the `migrations` list in `db.ts`, tracked with
  SQLite's `PRAGMA user_version`. **Never edit, remove or reorder a committed
  entry. Add a new one at the end.** Each runs in a transaction. A database
  at a newer version than the code is refused, never touched.
- `src/start.ts` creates or upgrades the database before the server starts.
  The site then opens one shared connection with `getDatabase()`.
- The database runs in WAL mode, so `surronking.db-wal` and `-shm` sit next to
  it. **Never back it up by copying the `.db` file alone.** `npm run backup`
  must use SQLite's backup function (`backup()` in `node:sqlite`).
- Test against the stage copy (`npm run stage`) or the dev data, never the
  live folder (owner's rule 2).

### Where the live site comes from

- **surronking.com is still the OLD site**, served by GitHub Pages from the
  **`legacy-live` branch**. Changes to the live site go on that branch.
- `main` holds the new app, plus `legacy/`, a reference copy of the old site.
  Pushing `main` does not change the live site.
- Leave `legacy/` unchanged. Read it for content (facts, texts, photos) and
  never copy its code.

### Commands

```
npm install          install the tools (first time, or after package.json changes)
npm run dev          development server, reloads on save: .env.dev → http://127.0.0.1:4321
npm run build        build the site into dist/
npm start            run the built site, LIVE copy:  .env.live  → http://127.0.0.1:8080
npm run stage        run the built site, STAGE copy: .env.stage → http://127.0.0.1:8081
npm run typecheck    TypeScript + Astro checks (astro check)
npm test             all tests in tests/ (Node's built-in test runner)
npm run secrets      secret scan: tools/secret-scan.ts
npm run check        typecheck + tests + secret scan. Run before every commit.
```

`start` and `stage` both run the last build, so run `npm run build` first.
Only one stage server at a time (owner's rule 12). Stop every server you
start.

**Running one test:** `node --test tests/products.test.ts` (one file), or
`node --test --test-name-pattern="default colour" "tests/**/*.test.ts"`
(by name).

### Tests and the secret scan

- Tests are plain `.ts` files in `tests/`, run by `node --test` with no extra
  tools installed. Use temp folders (`os.tmpdir()`) for paths, never `C:\`
  paths, so they pass on Linux too.
- `tests/products.test.ts` also enforces the owner's content rules (no
  "fastest", "best seller", "best value", "popular" or "MSRP" in names and
  summaries). Never weaken a test to make it pass. Ask the owner.
- The secret scan checks every file Git would publish, plus the `.env.*`
  files. These may only contain `SITE_COPY`, `HOST`, `PORT`, `DATA_DIR`,
  `SITE_URL` and `MAIL_MODE` (`ALLOWED_SETTINGS` in `tools/secrets.ts`). It
  also looks for the exact values of environment variables whose names look
  secret. It prints place and kind, never the value.
- Test code that needs a fake key must glue it together at runtime (see
  `tests/secrets.test.ts`), or the scan will flag the test itself.

### How settings work

- Each copy has its own settings file: `.env.live`, `.env.stage` and
  `.env.dev`. These are git-ignored and stay on this PC. `.env.example` is
  the committed template.
- `src/lib/config.ts` reads and checks `SITE_COPY` (`live`, `stage` or
  `dev`), `HOST`, `PORT`, `DATA_DIR`, `SITE_URL` and `MAIL_MODE`.
  **`MAIL_MODE=send` is refused unless `SITE_COPY=live`**, so stage and dev
  can never email real people. `src/start.ts` (run directly by Node, which strips the type
  labels) checks them before importing `dist/server/entry.mjs`. If anything
  is missing or wrong, it exits with a clear message. It also refuses a
  `DATA_DIR` inside the project.
- The built server reads `HOST` and `PORT` itself at runtime, so one build
  serves every copy. `astro.config.mjs` uses them only for `npm run dev`.
- Data folders live outside the project, under `C:\SiteData\surronking\`
  (`live`, `stage`, `dev`).
- Every page must include `src/components/CopyBanner.astro` at the top of
  `<body>`, so stage and dev can never be mistaken for live.
- `tsconfig.json` sets `erasableSyntaxOnly`. Do not use TypeScript syntax that
  Node cannot strip (enums, namespaces, constructor parameter properties) in
  anything `src/start.ts` imports.
- The Node adapter logs "Enabling sessions with filesystem storage". Sessions
  are unused. If they are ever used, their storage must point inside
  `DATA_DIR`, not the project.

### Settings vs secrets (owner's rule)

- `.env.live`, `.env.stage` and `.env.example` may hold **only non-secret
  settings**: `PORT`, `HOST`, `DATA_DIR`, `SITE_URL`, `MAIL_MODE` and similar.
- Keys and passwords (Stripe, Maton, Cloudflare, e.g. `SK_STRIPE_SECRET_KEY`,
  `SK_STRIPE_WEBHOOK_SECRET`, `CLOUDFLARE_API_KEY`) must **never go in any file
  in the project**, not even a git-ignored one. They live only in the owner's
  Windows environment variables (later, the Linux server's environment). The
  app reads them from `process.env` at startup.
- If a secret is missing, name the variable to set. Never ask for its value,
  print it, or write it anywhere.

## The old site (`legacy/`): reference only

To view it: `python -m http.server 8000` from inside `legacy/`. Its forms and
checkout are live even locally. The contact form sends a real email, and BUY
NOW opens real Stripe payment links. All paths below are inside `legacy/`.

- `index.html` (~5,800 lines) is the whole store in one file: `<head>` with
  consent-gated GA loader and JSON-LD product data, then one big `<style>`
  block (~lines 267–3212), then the markup, then two `<script>` blocks (a
  small isolated music player next to `<audio id="bgMusic">`, then the main
  script at the end of `<body>`).
- `blog.html` and `404.html` are self-contained pages with their own copied
  CSS. They share nothing with `index.html` at build time.
- Markup calls JS through inline `onclick=` attributes, so the functions they
  name (`addToCart`, `selectColor`, `toggleFaq`, `openPolicy`, `toggleCart`,
  `toggleChatbot`, ...) must stay global.
- Overlays (cart, mobile menu, policy modal, email popup) share
  `lockBody()` / `unlockBody()`, which keep a counter of open overlays. Every
  open must be paired with exactly one close, or page scrolling stays locked.
- Entry gate: shown on every visit. `acceptEntryGate()` is the single user
  gesture that both loads Google Analytics (`window.loadAnalytics`) and starts
  music (`window.startBgMusic`, needed for Safari autoplay rules).
- No backend. External services only:
  - Stripe Payment Links: one fixed URL per model, so the chosen colour is
    **not** sent to Stripe.
  - FormSubmit.co: the contact form and newsletter POST to it. The recipient
    address is base64'd in the `atob(...)` calls.
  - Google Analytics `G-90J4TB8V42`.
  - Google Fonts.
- Browser storage (`localStorage`): `surron_cart` (cart, max one bike),
  `sk_reviews` (reviews, which stay in that visitor's browser only),
  `surron_cookies` / `surron_terms`.
- The chatbot is keyword matching (`chatResponses` / `getAIResponse`), not an
  AI service.

### Product facts are duplicated. Change all copies together

A price, spec, colour or model change must be made in every one of these, or
the site contradicts itself:

1. The product card markup in `#bikes` (price, "YOU SAVE", speedometer
   `data-speed` / `--needle-end`, colour swatches, BUY NOW link, the
   `addToCart('<name>', <price>, this)` arguments).
2. JSON-LD `Product` blocks in `<head>`.
3. `stripeLinks` (keyed by exact product name, which must match the
   `addToCart` name).
4. `bikeColors` and `bikeImages` (keyed by `data-bike` id; the colour names
   must match the swatch tooltip text exactly).
5. `bikeKB` and `chatResponses` in the chatbot (currently only know the 2025
   models).
6. The `<select id="rBike">` in the review form.
7. `sitemap.xml` (videos) and the `blog.html` articles.

The legal text also exists twice: the entry gate's inline paragraph and
`policyData.terms`.

### Known dead code and unused files

`makeBikeSVG`, `bikeColorDefs`, `getSelectedColor`, `launchConfetti`,
`originalContactHandler` and `currentBike` are unused, and so is the
`img[data-src]` lazy loader (no element has `data-src`). The files
`on-my-own.mp3`, `favicon.png`, `favicon-32.png` and `lightBeeX-4.png` are
not referenced by any page.

---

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
