# Pre-launch audit: results (2026-12-10, 02:25 to 03:40 CST)

Run on the owner's request ("Run the full pre-launch audit now"), with
`notes/2026-12-10-pre-launch-audit/README.md` as the base checklist. Rules kept: live was not
touched (read-only checks only: `live-check` style GETs, log and folder reads), no Cloudflare or
Stripe setting changed (Cloudflare: the read-only `cf.mjs check|dns`; Stripe: test mode only),
nothing published or pushed. One stage server and one browser at a time.

## Files

| # | File | What |
|---|---|---|
| 1 | `01-handbook.md` | every handbook item: status and proof (248 lines) |
| 2 | `sweep.mjs` | every page in Chromium, Firefox, WebKit at 7 sizes; keyboard, no JavaScript, text 200%, slow network |
| 3 | `03-content.md` | every fact across pages, emails, structured data, llms.txt, sitemap |
| 4 | `checkout-test.mjs`, `emails.ts` | Stripe test-mode scenarios; every email printed |
| 5 | `05-security-static.md`, `login-race.mjs` | security review and stage tests |
| 6 | `06-backend-static.md` | database, times, errors, service, backups, Health/Funnel |
| 9 | `09-legal.md` | Privacy/Terms against what the code really does |
| 10, 13 | `10-email-dns-accounts.md`, `dns-check.mjs` | SPF/DKIM/DMARC, DNS snapshot, accounts and two-step login |
| 11 | `11-go-live.md` | go-live plan with a way back per step, dry run |
| 12 | `12-disaster.md` | rebuild on a new PC from GitHub + backup: rehearsed |

## Fixed (each on stage, with a test, its own commit; not released, not pushed)

| Commit | Fix |
|---|---|
| f4178b6 | Old site addresses `/index.html`, `/blog.html`, `/blog` moved to `/` and `/compare` (301) instead of "not found" |
| b5e5e9f | Live service: a lock left over from before a restart (power cut) can no longer keep the site down |
| b1cf0de | Bike page: a made-up `?checkout=toString` link no longer shows "[object Undefined]" |
| ba7944f | Our own 500 page (was empty, without security headers); unknown bikes/orders show our 404 page; every `/order/` answer no-store + no-referrer |
| fa0d8ac | Temporary `/checkout` refuses oversized forms (a 50 MB post was read in full) |
| 3fc03ab | Health page notices when nightly backups stop (was OK however old) |
| a68b6a1 | Header menu wraps at large text instead of making every page scroll sideways |

## Tests run (second pass after the fixes: see the end of this file)

- Final pass (after all fixes, fresh stage build): `npm run check` passed: 0 type errors, 223
  tests, no secrets, build scan clean, browser walk with a Stripe test payment at phone and computer
  width. Then the full sweep again (28 pages x 7 sizes x Chromium 159, Firefox, WebKit 27.2):
  no layout breaks, overlaps, cut-off text, console errors, broken images or dead links. Without
  JavaScript every page works, the contact form checks fields and Buy reaches Stripe. Slow network
  (400 kbit/s): text within 1.6 s everywhere; the home page's photos take ~7 s (499 KB).
- Left from the sweep (judgment, not fixed): at 200% text on a phone, the bike photo/colour area,
  one home-page fact box and a line on the order page are wider than the screen (laptop at 200% is
  fine); team summary rows 22 px; no "skip to content" link (first Tab stop is the shop name).
  The first sweep's WebKit keyboard warnings were timing in the test (gone with a 250 ms wait).
- Lighthouse (stage, phone and computer) on home, two bikes, compare, contact, help: performance
  99-100, accessibility 100, best practices 100, layout shift 0, LCP 2.0-2.1 s on a simulated slow
  phone (0.3-0.9 s on the others). SEO 66-69 only because stage sends `noindex` on purpose.
- Checkout (Stripe test mode, `checkout-test.mjs`): paid with 4242; declined card stays on Stripe
  with "declined"; 3-D Secure approved (paid) and refused (not paid); Back after paying (no second
  order, still paid); leaving Stripe (order stays started, then "expired" by the webhook); Alaska
  address (paid, flagged outside the area, owner email "CHECK: outside delivery area", buyer told
  "we'll cancel and refund in full"); double click on Buy (one Stripe page); the same webhook event
  sent again (no second email, nothing changed). Price always $3,100 from `products.ts`.
- The rate limit worked: after 10 checkouts in an hour from one visitor, Buy says "busy".
- Security on stage: team pages under every spelling (`/TEAM`, `//team`, `/%74eam`, `/team%2F...`)
  go to the login; unknown host 421; forged form 403; webhook without signature 400; order with a
  wrong key 404; 12 wrong passwords at once: 4 checked, 8 paused, the next paused at once.
- Disaster: clone from GitHub + newest backup to a running site in about 1 minute (`12-disaster.md`).
- Tonight's jobs, the first as `surronking-site`: nightly backup 03:00, off-PC copy 03:01
  (`nightly-2026-12-10-0300` in the Drive folder), restore test 03:02: all OK (`jobs.json`).
- DNSSEC: active and validated (DS and DNSKEY, AD flag) - the handbook note still said "pending".

## Needs the owner's decision (nothing changed)

Legal and privacy (`09-legal.md`):
1. Privacy page vs backups: release backups are kept forever and the Google Drive copies are never
   deleted, but the page says messages are kept 2 years and doesn't mention backups or Google Drive.
   Either say so on the page (wording in `09-legal.md`) or give backups an end date.
2. "Corrected or deleted on request": there is no delete tool, orders must stay 7 years, and backups
   keep copies. Suggested softer wording in `09-legal.md`.
3. Copies of every order and message also sit in the business Gmail: deleting them after 2 years is
   by hand (a reminder).
4. Nothing deletes orders after 7 years (harmless until 2033; a reminder or code later).
5. Professional read suggested: "tax included" with no sales tax collected; what happens if delivery
   runs past 8 weeks (US mail-order rules usually mean a full-refund option); warranty wording;
   cancel fees; no postal address; no Terms link at Buy.
6. Team cancel helper shows only the $50/$300 amounts, not the full-refund cases (supplier can't
   deliver, outside the area).

Back end (`06-backend-static.md`), recommended fixes that change how the live service behaves:
7. A job that hangs is never stopped (needs a time limit).
8. Any file-write error in the service (e.g. disk full) stops the site (needs a catch-all).
9. If the data folder goes missing, live starts quietly on a new empty database (refuse instead?).
10. A failed backup leaves a half folder behind; an interrupted restore test may leave a temp copy.

Security (`05-security-static.md`):
11. The site's account can change or delete every backup and the Drive folder (all of
    `C:\SiteData` is writable by any signed-in account). If the site were ever taken over, backups
    could be destroyed too, and Drive would sync the deletion. Option: backups written by a
    separate task/account, or Drive's own version history as the safety net.
12. Login tries cost ~128 MB of memory each: a Cloudflare rate-limiting rule on `/team/login` at
    go-live would stop floods.
13. No HSTS yet (Cloudflare can add it at go-live); the CSP has no `default-src` (tightening it is
    a design change, test first).
14. `npm audit`: 5 moderate, all build-time only (svgo); do NOT run `npm audit fix --force` (it would
    downgrade Astro). TypeScript 7 is out (major update, later).
15. The Git author on all commits pushed to GitHub is the owner's personal email address.

Content and emails (`03-content.md`):
16. "Delivered" email: "the warranty runs from today" (wrong if marked late), no 7-day damage
    reminder, no sign-off; "shipped" email has no sign-off.
17. "See Returns and warranty for the full rule" in the paid email and order page has no link.
18. Returns page lead says "12-month limited warranty" without "on the main parts".
19. Light Bee X summary "Light, quick and easy to handle" can't be proven (rule 8).
20. Torque wording and precision differ between bikes (supplier figures needed); X2 battery in kWh,
    others in V/Ah; Ultra Bee motor figure not "peak".
21. US store with British spellings ("colour", "tyres").
22. Unused files still served: `public/share.jpg`, two Ultra Bee PNGs (~0.9 MB each), two
    `-cutout.webp` (deleting needs a yes).

Checkout:
23. Ways to pay shown in test mode: Card, Apple Pay, Link, Klarna, Affirm, Cash App Pay, Amazon
    Pay, Bank (US bank account, which pays days later). Choose which to keep in Stripe's live
    settings; the site already handles "pays later" (async events) but it was not tested with Bank.

Email (`10-email-dns-accounts.md`):
24. Add a DMARC record for surronking.com (`_dmarc` TXT, exact text in the file): a Cloudflare
    change. Site emails come from the business Gmail, so they pass Gmail's checks today.
25. One real test email to a non-Gmail address (Outlook/iCloud) to see inbox vs spam.

Go-live (`11-go-live.md`):
26. The way back would show the old site as it is on GitHub now (25 `legacy-live` commits never
    pushed): accept, or push `legacy-live` the day before.

Small:
27. Team pages: summary rows are 22 px tall on a phone (24 px is the usual minimum).
28. No `favicon.ico` and no iPhone home-screen icon (the SVG icon works in browsers).

## Accounts and two-step login (`10-email-dns-accounts.md`, section C)

On: Cloudflare (read from the API), the business Google account (set 2026-12-07).
Owner to check: Stripe, GitHub, Maton, Bing (via Google), Claude; Porkbun (old registrar, now
unused: close it or protect it). Windows accounts have passwords only; team login has a lockout,
no two-step.

## Only on a real iPhone or tablet

- Safari on iPhone: home, a bike page (colour pick, photo swap), Buy to Stripe with Apple Pay shown,
  the contact form, the keyboard not covering fields, landscape.
- The team pages in Safari (WebKit refuses the secure login cookie over plain http on stage; live is
  https): log in on `new.surronking.com` (the live copy) and only look at Orders, Health and
  Funnel; change nothing there (there are no real orders yet).
- An iPad in both orientations; text size set larger in iOS settings.
- After go-live: real mobile data speed (time to first byte through the tunnel).
