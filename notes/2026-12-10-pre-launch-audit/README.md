# Pre-launch audit: the full checklist (written 2026-12-10, not run yet)

The owner's request (2026-12-09): before go-live day (Module 12 part B), audit everything. This
is the list only. Nothing here has been run for this audit; earlier notes are named so the
results can be compared.

**How to run it:** in order, section by section. Write each result in
`notes/<date>-pre-launch-audit-results/README.md`: tick, or what was found plus a screenshot or
command output. A problem found becomes its own small fix (checks, proof, commit), then its line
is checked again. Rule 2: everything that can be tested on stage is tested on stage.

Marks: **(owner)** the owner does it or must say yes first (handbook rule 3: real email, money,
Cloudflare changes, live restarts, deleting). **(after)** can only be checked once surronking.com
points at the new site. **(device)** needs a real phone or tablet.

---

## 1. Every "Check it worked" box in the handbook

Where the owner later decided differently, the line says so; check against the decision.

### Module 01: Claude Code
- [ ] `claude --version` prints a version number.
- [ ] `claude doctor` reports no problems.
- [ ] Claude started inside a folder under `C:\Projects` tells you what is in that folder.
- [ ] Plan mode, `Esc` and `/clear` each tried at least once. (owner)
- [ ] A new terminal, `claude --resume` in the same folder, gets the conversation back. (owner)

### Module 02: the project on the PC
- [ ] The files are in `C:\Projects\surronking` and `git log --oneline` shows history.
- [ ] `CLAUDE.md` exists and contains the starter rules from Appendix A (verbatim at its end).
- [ ] `git status` says "nothing to commit, working tree clean".
- [ ] No passwords or keys in the files or in the Git history (`npm run secrets`, plus a history search).
- [ ] Both handbook files are in `docs/`: `handbook.md` and the PDF.

### Module 03: the stack and first server
- [ ] `npm run build` and the live start finish without errors.
- [ ] `http://localhost:8080` lists the bikes on sale (handbook says six; owner: the four 2026
      models, 2026-12-05). `/healthz` answers `ok`.
- [ ] The bikes come from one file (`src/data/products.ts`), and every conflict listed in
      `notes/2026-12-04-product-facts/` is settled.
- [ ] The old site is untouched in `legacy/` and still live at surronking.com.
- [ ] The owner can say in their own words what a port is and what `DATA_DIR` is for. (owner)

### Module 04: Cloudflare and the key
- [ ] Cloudflare shows surronking.com as **Active** (`node scripts/cf.mjs check`).
- [ ] surronking.com still opens with the padlock, exactly as before.
- [ ] A test email to `hello@surronking.com` arrives. (owner)
- [ ] Claude checked the key and listed the DNS records, and the key never appeared on screen.
- [ ] `CLAUDE.md` has the rule about asking before any change at Cloudflare.
- [ ] Two-step login is on for Cloudflare (`cf.mjs check`). (owner)

### Module 05: the tunnel
- [ ] The tunnel shows **Healthy** in Cloudflare.
- [ ] `https://new.surronking.com` opens on a phone over mobile data, with a padlock. (device)
- [ ] Stop the live server: the page shows a Cloudflare error; start it: it is back. (owner: live restart)
- [ ] From a browser not logged in, `new.surronking.com` asks for a code first.
- [ ] surronking.com itself still shows the old site from GitHub Pages (until go-live).

### Module 06: the domain at Cloudflare
- [ ] Cloudflare lists surronking.com under Domain Registration, with the new expiry date.
- [ ] The public record (WHOIS/RDAP) shows Cloudflare as the registrar.
- [ ] The site opens and a test email to the domain address arrives. (owner)
- [ ] Auto-renew on, two-step login on, DNSSEC back on. (owner)

### Module 07: email
- [ ] An email to `hello@surronking.com` from another account arrives in the business Gmail. (owner)
- [ ] Stage "sends" by printing: the email shows in its log and reaches no inbox.
- [ ] Live sends a real email: arrives in seconds, not in spam, a reply goes to `hello@surronking.com`. (owner: `npm run mail-check -- --send`)
- [ ] The owner's personal email and phone number are nowhere in the page code (and the
      wrong Gmail address the old site used is gone).

### Module 08: the store
- [ ] The first phone screen shows a bike, says what is sold, and has one button. Nothing pops up.
- [ ] No music, no moving background, no emoji icons, nothing floating over a button.
- [ ] Each bike has its own address; its photo changes with the colour (placeholder or stand-in note where the supplier has no photo).
- [ ] No two sentences disagree. Every number comes from `products.ts` / `policies.ts`
      (`node notes/2026-12-04-product-facts/extract.ts`, `tests/products.test.ts`).
- [ ] `/shipping`, `/returns`, `/privacy` and `/terms` open.
- [ ] A test purchase on stage creates an order with the right model and colour and prints both emails.
- [ ] The home page weighs under 1 MB on a phone.
- [ ] Someone who has never seen the site says in five seconds what it sells. (owner: ask a person)

### Module 09: Google
- [ ] Every bike page has its own title and description.
- [ ] `/sitemap.xml` lists every public page; `/robots.txt` points to it.
- [ ] Google's Rich Results Test reads a bike page's product data without errors. (after: by URL)
- [ ] Search Console and Bing Webmaster Tools show the domain verified.
- [ ] A made-up address like `/nothing-here` answers 404.

### Module 10: AI search
- [ ] `/robots.txt` names the AI search and agent crawlers and allows them.
- [ ] `/llms.txt` opens and lists the key pages.
- [ ] The crawler check shows no AI search crawler refused (Cloudflare AI crawler settings and Bot Fight Mode). (after)
- [ ] The "read it like an assistant" test answers every question from our own text.
- [ ] The visit counts have a line for visits from assistants (`/team/funnel`).

### Module 11: team area
- [ ] `/team` sends anyone not logged in as team to the login page; typing a team address directly
      (`/team/orders/...`, `/team/health`, upper case, double slashes) does not get around it.
- [ ] Six wrong passwords in a row lock further tries for a while, and say so.
- [ ] A stage test order appears on Orders; changing its step prints the customer email.
- [ ] The Funnel page shows real visitors separately from all requests.
- [ ] Every accounts rule has a passing test that was seen.
- [ ] (Owner's decisions: no People page, no customer accounts.)

### Module 12: ship safely
- [ ] One command builds and starts stage (`npm run stage`); one command runs every check (`npm run check`).
- [ ] A deliberate mistake makes the checks fail before anything goes live.
- [ ] A backup folder exists from before the last release, and the owner knows how to put it back (`npm run restore`).
- [ ] (after) `https://surronking.com` shows the new site; `http://` and `www` both end up there; GitHub Pages is off.

### Module 13: keep it running
- [ ] After a PC restart, without logging in, the site opens from a phone. (owner: restart; device)
- [ ] The server is not running as administrator (start log: "rights: normal (medium integrity, not administrator)").
- [ ] A backup from last night exists and the restore test passed (Health page; `DATA_DIR\service\jobs.json`).
- [ ] One copy of the data is outside the home (Google Drive off-PC copy, Health "Off-PC copy" ok). (owner: install Drive)
- [ ] An outside monitor emails when the site is down, tested by stopping the server for five minutes. (after; owner)
- [ ] The Linux audit lists nothing Windows-only inside the app (`notes/2026-12-10-linux-ready/`).

### Module 13 security list
- [ ] Two-step login on Cloudflare, GitHub, Stripe, Google and Maton. (owner: each account's security page)
- [ ] Every secret in an environment variable; none in the project, in Git, or in a chat.
- [ ] HTTPS only; the server refuses host names it does not know (421).
- [ ] Everything a visitor sends is checked on the server; prices, roles and identity never come from the browser.
- [ ] Passwords hashed, sessions in protected cookies, limits on tries.
- [ ] A content security policy and no script written in pages (`notes/2026-12-10-script-rule/`).
- [ ] Private logic stays on the server (`npm run check`'s build scan).
- [ ] Logs never contain passwords, keys or full card details (read a day of `logs/server-*.txt`, `mail_log`, `action_log`).
- [ ] Packages updated this month and tests pass; `/security-review` run before this release (it touches logins, payments, forms).

### Appendix C: master checklist (one line per module)
- [ ] 01 Claude Code in the project folder; plan mode, `Esc`, `/clear`, `claude --resume`.
- [ ] 02 Project in `C:\Projects\surronking`, history, clean `git status`, `CLAUDE.md`.
- [ ] 03 New project answers at `localhost:8080`; all bikes from one products file.
- [ ] 04 Active on Cloudflare; Claude lists DNS with a key the owner never showed.
- [ ] 05 `new.surronking.com` shows the site from the PC, behind a login, over a Healthy tunnel.
- [ ] 06 Domain registered at Cloudflare, auto-renew and two-step login on.
- [ ] 07 Mail to `hello@` arrives; live sends real email, stage prints it.
- [ ] 08 Calm store, bike first, agrees with itself, test order carries model and colour.
- [ ] 09 Each bike has a page; sitemap submitted (after); Search Console and Bing verified.
- [ ] 10 AI crawlers let in, `llms.txt`, assistant visits counted.
- [ ] 11 `/team` shows orders, funnel and health (no People page, owner), and only the team can open it.
- [ ] 12 Releases go stage, checks, backup, live, check; surronking.com served from the PC (after).
- [ ] 13 Starts by itself, backups restore, outside monitor (after), Linux plan known.

---

## 2. Every page

For **each** address below: opens with the right answer code; title and description right; the
words and numbers match `products.ts`/`policies.ts`; every link and button goes somewhere real;
no browser errors; no `noindex` on surronking.com (after); `X-Robots-Tag: noindex` on stage and
`new.`; looks right at the four sizes in section 3.

Public pages:
- [ ] `/` home: the four bikes, prices, one main button, no pop-up.
- [ ] `/bikes/<slug>` for **each** of the four bikes: every colour (photo, placeholder or stand-in
      note), specs, price, delivery time, Buy with the chosen colour, questions, structured data.
- [ ] `/compare`: values from `compareRows`, every bike, links to each bike.
- [ ] `/help`: every question from `help.ts`; answers agree with the policy pages.
- [ ] `/about`
- [ ] `/contact`: form (see section 6), email address, link to Help.
- [ ] `/shipping`, `/returns`, `/privacy`, `/terms` (section 9).
- [ ] `/checkout` (the fallback when Stripe keys are missing): wording; never reached once live keys are set.
- [ ] `/order/<id>?key=...`: a real stage order: progress, tracking, carrier; wrong key or wrong id answers 404; `no-store`, no referrer.
- [ ] `/404` and any made-up address: our own 404 page, code 404.
- [ ] Error page: what a visitor sees if the server has a problem (500), and that it says nothing technical.

Files and machine answers:
- [ ] `/robots.txt`, `/sitemap.xml`, `/llms.txt`: content right, built from the data files.
- [ ] `/healthz`: `ok`; 503 if the database cannot be read (stage test).
- [ ] `/favicon.svg`, `/share.jpg` and `/share/...` share cards; every `/photos/...` file listed in `products.ts` exists (and the 800-wide phone copies).
- [ ] `/styleguide`: 404 on live, works on stage.

Team pages (stage, team account):
- [ ] `/team/login` (wrong password message, lockout, `no-store`), `/team/logout`.
- [ ] `/team` overview, `/team/orders/<id>` (each step change and its email), `/team/messages`,
      `/team/mail`, `/team/health` (every line, incl. the backup lines), `/team/funnel`.

Endpoints (never pages):
- [ ] `/api/checkout`: refuses a made-up bike or colour; price only from `products.ts`; refuses cross-site posts.
- [ ] `/api/stripe/webhook`: refuses a wrong signature; marks paid once (send the same event twice).
- [ ] `/api/visit`: accepts only the fixed names; never stores visitor text; 204 `no-store`.

---

## 3. Phones, tablets, laptops, big screens; Chrome, Safari, Edge, Firefox

What to do on **each** row: home → a bike → change colour → Buy (stage: test card) → confirmation;
Help; Compare; a policy page; contact form (stage); team login (stage). Look for: text cut off,
sideways scrolling, overlapping, tiny tap targets, photos stretched, fonts not Inter, the stage
banner showing on stage only.

| Size | Width to test | Browsers |
| --- | --- | --- |
| Small phone | 360 and 375 | Chrome (Android) (device), Safari (iPhone) (device), Firefox (Android) |
| Large phone | 390 to 430 | Safari (iPhone) (device), Chrome (Android) (device) |
| Tablet | 768 and 820 upright, 1024 and 1180 sideways | Safari (iPad) (device), Chrome (Android tablet) |
| Laptop | 1280, 1366, 1440 | Chrome, Edge, Firefox (Windows); Safari, Chrome (Mac, if one is at hand) |
| Big screen | 1920 and 2560 | Chrome, Edge, Firefox |

- [ ] Each cell of the table above, with screenshots in the results folder.
- [ ] Phone turned sideways on a bike page.
- [ ] Browser zoom 200% on a laptop: nothing cut off.
- [ ] Phone system text size at its largest: still readable.
- [ ] Safari on iPhone: Stripe Checkout opens, Apple Pay shows if it is switched on, Back returns to the bike page.
- [ ] Firefox with strict tracking protection: visit counts still sent (or knowingly not), checkout works.
- [ ] A slow connection (browser's "Slow 4G"): home page usable in a few seconds; photos load.

---

## 4. Bugs: what usually breaks

- [ ] Back and Forward buttons after Buy, after the contact form, after logout.
- [ ] Double click on Buy and on Send: one order, one message.
- [ ] Two tabs: Buy two different colours; both orders right.
- [ ] Very long name or message, odd characters (accents, emoji, `<script>`), a pasted email with spaces: shown as plain text, never run.
- [ ] JavaScript switched off: the site reads, Buy and the contact form still work.
- [ ] Only the keyboard (Tab, Enter): every link, button and field reachable, focus visible.
- [ ] A screen reader's headings list (NVDA or VoiceOver) makes sense; every photo has alt text.
- [ ] Colour contrast (browser's accessibility check) on buttons, muted text, the stage banner.
- [ ] Dark mode in the operating system: page stays readable (the site is light on purpose).
- [ ] Addresses with upper case, a trailing slash, `?utm_source=...`: right page, visit counted.
- [ ] Server restart during a Stripe checkout (stage): the webhook still marks the order paid.
- [ ] Stripe's webhook arriving before the buyer returns, and after: the confirmation page is right both ways.
- [ ] Printing an order confirmation page: readable.
- [ ] Old links from the old site (`/blog.html`, `/index.html`, `#bikes`): a sensible page, not an error. (Decide redirects.)

---

## 5. Checkout (stage, Stripe test mode, then live)

Stage (Stripe CLI forwarding; test cards from Stripe's docs):
- [ ] Each bike, two colours each: Stripe shows the right name, colour, price (tax and shipping included).
- [ ] Card `4242 4242 4242 4242`: paid, order page "We have your order and your payment", buyer and owner emails printed.
- [ ] A declined card: stays on Stripe with a message; no paid order.
- [ ] A card that asks for extra verification (3-D Secure): works after approving, fails after refusing.
- [ ] Leave Stripe with Back: back on the bike page; the order stays "started", later "expired".
- [ ] An address outside the lower 48 and DC: Stripe refuses or the owner email says "CHECK: outside delivery area".
- [ ] Amount in Stripe = `products.ts` price; nothing from the browser can change it.
- [ ] Team: the order through every step (sent to supplier, shipped with carrier and tracking, delivered; cancelled), each email printed, buyer's order page updated.
- [ ] Refund by hand in Stripe's test dashboard; team page and policies say the same thing.

Live (go-live day; "Before go-live" in `notes/2026-12-08-stripe-checkout/README.md`):
- [ ] (owner) Live restricted key and webhook (four events) set as `SK_STRIPE_SECRET_KEY` / `SK_STRIPE_WEBHOOK_SECRET`.
- [ ] (owner) Ways to pay and Stripe branding in live mode; business name and support details on Stripe's page and receipts.
- [ ] (owner) Live restart; the start line no longer says checkout is closed.
- [ ] (owner, spends money) Decide whether to make one real purchase and refund it (Stripe keeps its fee).
- [ ] Stripe's own emails (receipts) on or off, as the owner wants, and not saying anything our emails contradict.

---

## 6. Emails

Every email the site sends (stage prints them; read each one in full):
- [ ] Buyer: "Your surronking order ..." (paid): model, colour, price, delivery time, what happens next, how to reach us.
- [ ] Owner: "New order ..." (and the "CHECK: outside delivery area" version).
- [ ] Buyer: "... has shipped" with carrier and tracking.
- [ ] Buyer: "... was delivered".
- [ ] Owner: "Contact form: <name>", with Reply-To the visitor's address.
- [ ] Every email: From name right, Reply-To `hello@surronking.com` (contact: the visitor), no business Gmail in our code, links point at surronking.com, readable on a phone.
- [ ] `mail_log` (Team → Mail) has a row for each, and a failed send shows as failed.

Live (owner's yes for each real email):
- [ ] `npm run mail-check` (read-only) ok.
- [ ] One real test email: arrives in seconds, not in spam (Gmail and one other provider, e.g. Outlook), reply goes to `hello@`.
- [ ] The contact form on live (after): message arrives in the business Gmail, not hidden.
- [ ] `hello@surronking.com` forwarding (Cloudflare Email Routing) still works after the DNS changes of go-live.

---

## 7. Security

- [ ] `npm run check` passes (types, tests, secret scan, build scan, browser walk).
- [ ] `/security-review` on the changes since the last review. (owner asks)
- [ ] `npm audit` and `npm outdated`: nothing serious left; updates done on stage first.
- [ ] Headers on a page, a team page and an order page: `Content-Security-Policy` (with `script-src 'self'`), `X-Frame-Options: DENY`, `X-Content-Type-Options`, `Referrer-Policy`; order page `no-referrer`; private pages `no-store`. (after: also `Strict-Transport-Security` from Cloudflare if switched on, owner's choice)
- [ ] A made-up Host name answers 421; a forged form post from another site is refused.
- [ ] Team session cookie: `HttpOnly`, `Secure` (through the tunnel), `SameSite`; logout ends it; it expires.
- [ ] Login lockout per address and per visitor; the message gives nothing away about which emails exist.
- [ ] Order pages need the key; ids cannot be guessed; another order's key does not work.
- [ ] The PC: nothing listens to the internet (live on 127.0.0.1 only; Windows firewall on); Windows updates on; the owner's Windows account has a password.
- [ ] Team accounts: only the owner's (and anyone the owner names); strong passwords; the stage check account is deleted after each walk.
- [ ] Cloudflare Access stays on `new.surronking.com`; only the owner's email allowed.
- [ ] GitHub: the repository's visibility (the handbook makes it private after go-live), no secrets in its history, two-step login. (owner)
- [ ] Backups folder and Google Drive folder: shared with nobody.

---

## 8. Speed

- [ ] Home page under 1 MB on a phone (browser Network tab, "Disable cache").
- [ ] Each bike page: photos are the 800-wide copies on phones; no photo over ~300 KB.
- [ ] PageSpeed Insights (mobile and desktop) on the home page and a bike page: note the scores and the top advice. (after: real address)
- [ ] Time to first byte through the tunnel from a phone on mobile data: well under a second. (device)
- [ ] Font from our own site, no requests to other sites except Stripe at checkout.
- [ ] Cloudflare cache rules added (go-live; `notes/2026-12-10-cloudflare-cache/`); second visit shows `cf-cache-status: HIT` for photos and `/_astro/`. (after)
- [ ] The PC while browsing quickly: processor and memory fine; nothing else heavy running.

---

## 9. SEO and AI search

- [ ] Every public page: one `<h1>`, unique title and description, canonical pointing at `https://surronking.com/...`.
- [ ] No `noindex` on surronking.com pages (after); `noindex` on stage and `new.` only.
- [ ] Sitemap: every public page, no team, order, checkout or styleguide page; right dates.
- [ ] Structured data on home and bike pages: Rich Results Test by URL, no errors. (after)
- [ ] Share card preview (in a messaging app or a share-preview checker) for home and a bike. (after)
- [ ] Search Console and Bing: submit `https://surronking.com/sitemap.xml`; URL inspection and indexing request for home and each bike page. (after; owner)
- [ ] Old site's addresses in Google: what they will show after the switch (redirects or 404s, decided in section 4).
- [ ] Cloudflare AI crawler settings and Bot Fight Mode match "allow all" (owner), then the read-only crawler check (`notes/2026-12-09-ai-search/`). (after; owner)
- [ ] `/llms.txt` and `/robots.txt` from the live address. (after)

---

## 10. Legal pages and content rules

- [ ] `/shipping`: 6 to 8 weeks from order; lower 48 and DC only; outside that cancel and full refund; tracking by email when it ships (`policies.ts`, supplier answers of 2026-12-08).
- [ ] `/returns`: cancel within 24 hours for the price minus $50, then until the shipping notice minus $300, after that no cancelling; buyer pays return shipping; warranty main parts 12 months, wear parts 30 days.
- [ ] `/privacy`: says exactly what is collected (orders, contact messages, daily visit totals with no cookies or identifiers, team login), who processes it (Stripe, the email gateway, Google for the mailbox, Cloudflare), how long it is kept (2 years for messages and mail log; backups 14 days nightly, release backups forever), how to ask for deletion. True today; "no analytics or trackers" still true.
- [ ] `/terms`: matches the other pages; no promise the site cannot keep.
- [ ] Business name and contact details shown where buyers expect them (footer, Stripe page, emails). (owner decides what is published)
- [ ] Content rules (`tests/products.test.ts` plus a read-through): no "MSRP" or crossed-out prices, no savings claims, no "in stock", no "dealer" or "authorized seller", no Surron logo, no hype, brand spelled "Surron", Hyper Bee without "X", only supplier photos.
- [ ] Every comparison on `/compare` is true and sourced.
- [ ] Anything the owner is unsure about legally (consumer law in the buyer's state, sales tax wording): ask a professional; the site only says what the owner has confirmed. (owner)

---

## 11. Backups and keeping it running

- [ ] `npm run live-check`: everything ok; counts at least those of the newest backup.
- [ ] Health page: every line ok or understood (Backup, Nightly backup, Off-PC copy, Restore test, Mail, Stripe, Browser errors).
- [ ] Newest nightly backup is from last night; `nightly-` folders older than 14 days are gone; every `pre-deploy-` folder is still there.
- [ ] Restore test passed in the last 35 days (or run `npm run restore-test` by hand).
- [ ] Off-PC copy in the Google Drive folder, and visible on drive.google.com from another device. (owner)
- [ ] Practise a restore on stage (`npm run restore -- <folder> --stage`) and read the counts.
- [ ] PC restart test: the start log shows the service and server starting without a login; the site opens from a phone. (owner)
- [ ] Windows Update restart hours set so it does not restart in the middle of the day; after its restart the site comes back by itself. (owner)
- [ ] Power: sleep and hibernate off (checked 2026-12-09); what happens after a power cut (BIOS "power on after power loss", optional UPS). (owner)
- [ ] Disk space: plenty free on the data and backup drive.
- [ ] `cloudflared` service Automatic and Running.

---

## 12. Go-live day (handbook Module 12 part B; only when the owner says)

The day before:
- [ ] Sections 1 to 11 done; every problem fixed or knowingly accepted by the owner.
- [ ] The release routine run once more: `npm run stage`, `npm run check`, backup, live restart (owner), `npm run live-check`.
- [ ] PC restart test passed (Module 13).

On the day, in this order (each Cloudflare step shown first, owner's yes):
- [ ] 1. Stripe live keys and webhook (section 5), live restart (owner).
- [ ] 2. DNS records for `surronking.com` and `www` on "Auto" time-to-live.
- [ ] 3. Delete the four GitHub records for `surronking.com` and the `www` record; add tunnel routes `surronking.com` and `www.surronking.com` → `http://localhost:8080`.
- [ ] 4. "Always Use HTTPS" on.
- [ ] 5. `www` redirects to `https://surronking.com` (one official address).
- [ ] 6. Cache rules (`notes/2026-12-10-cloudflare-cache/`), AI crawler settings and Bot Fight Mode (`notes/2026-12-09-ai-search/`).
- [ ] 7. From outside, a phone on mobile data: home, a bike page, a contact test, the policy pages; `npm run live-check -- --outside`. (device)
- [ ] 8. Search Console and Bing: submit the sitemap, request indexing for home and each bike.
- [ ] 9. Locks: Access login stays on `new.surronking.com`; the real name has none; email to `hello@` still arrives.
- [ ] 10. Outside uptime monitor on `https://surronking.com/healthz`, emailing the owner; tested by stopping the server five minutes (owner).
- [ ] 11. Watch for a day: Health page, mail log, `node scripts/cf.mjs traffic` error counts, start log.
- [ ] 12. Only then retire the old hosting: remove the custom domain in GitHub Pages and turn Pages off; then the repository's visibility as the owner decides. The `legacy-live` branch stays (history is never rewritten).

The way back (two minutes, while GitHub Pages is still on): remove the two tunnel routes and put
the GitHub records back.

After go-live:
- [ ] Update `CLAUDE.md` ("surronking.com is still the OLD site" no longer true) and the notes.
- [ ] First week: the weekly funnel question (`notes/2026-12-09-module-11-check/`), Search Console's first data.
- [ ] After the first shipments: decide on automatic tracking (`notes/2026-12-09-buyer-tracking/`).
