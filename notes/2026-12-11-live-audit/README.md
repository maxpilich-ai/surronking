# Live audit of https://surronking.com (2026-12-11, evening, right after go-live)

Owner's request: the biggest possible audit, read-only, report only. Nothing was changed on live
or in Cloudflare. One browser at a time. The browser's own visit reports were answered locally,
but page views during the audit still count in the site's daily totals for 2026-12-11.

## What was run (scripts in this folder, output in logs/)

| Part | Script | Result |
| --- | --- | --- |
| 1 Pages × sizes × browsers | `sweep.mjs sizes` | 420 loads (14 pages × 10 sizes 320 to 1920 × Chromium, WebKit, Firefox): no overflow, no broken or missing image, no cut-off text, no layout shift, the photo never blank on colour taps, the bottom button works. Remaining "findings" are the hidden 1×1 colour radio inputs (the label is the target), the expected 404 on /no-such-page, and Firefox's warning about our own measuring script. |
| 1 Slow 4G and 3G | `sweep.mjs throttled` | Chromium (browser throttling) and WebKit (delayed responses), 390 wide: no errors, no layout shift (CLS 0), photos never blank. 3G in Chromium: main photo (LCP) 7.4 to 8.4 s on the home and bike pages; slow 4G: at most 2.2 s. **Firefox could not be slowed reliably**: Playwright has no Firefox throttling, and passing responses through a delay garbled them (also with compression headers dropped). So Firefox was tested at normal speed only. |
| 2 Links, buttons, redirects | `links.mjs` | 58 targets and 44 anchors. All fine apart from the Cloudflare email-protection links and the www redirect (below). `/api/checkout` and `/api/notify` give 404 on GET (POST-only, expected). |
| 3 Old site addresses | `old-urls.log` | Every file `legacy-live` ever published was checked. Pages are fine (`/index.html` to `/`, `/blog` and `/blog.html` to `/compare`, 301). 34 old images, videos and music files give 404. |
| 4 Waitlist form, STAGE only | `stage-waitlist.mjs` | 28 of 28: saves; duplicates (case, spaces) kept once; 12 bad addresses refused, none saved; trap field; unknown bike; over 2 KB; JSON; cross-site (both header kinds); 10 an hour then "limited"; made-up `?notify=` shows nothing. |
| 5 Honest wording | `wording.mjs` | No "buy/pay now" anywhere; the remaining "pay"/"buy" words are in policies about what happens after an order. Structured data: each bike's Offer says `BackOrder` (see below). No reviews, ratings or urgency. |
| 6 SEO | `seo-security.mjs` | 13 pages: unique titles ≤ 60, descriptions 91 to 158, canonical on surronking.com, one h1, share image; sitemap 13 addresses, all 200; robots.txt fine; no noindex on surronking.com; 404 and /checkout noindex; new.surronking.com noindex (checked through the live copy with its Host name). |
| 7 Security | `seo-security.mjs`, curl, openssl | CSP, X-Frame-Options DENY, nosniff, Referrer-Policy; no cookies for visitors; every /team address (any spelling) goes to the login, /api/team gives 401, the CSV too; cross-site form posts refused (403); 20 private paths (.env, .git, src, db, notes...) give 404; no keys in 22 public files; new.surronking.com asks for the Access code on every path; certificate valid to 2027-03-06, TLS 1.3. No HSTS header. |
| 8 Speed | `speed.mjs` (Lighthouse 13) | Phone and computer, 5 pages: 100/100/100/100 everywhere (phone LCP 0.9 to 1.7 s, computer 0.3 to 0.4 s, CLS 0, TBT 0). Hints: photos cached 4 h; images larger than needed on /compare. |
| 9 Backups, service, tunnel | read-only | Task `surronking-live` running as surronking-site and started by itself after the PC came on (19:46); nightly backup caught up at start; vault status 19:55, 13 copies, no errors; tunnel healthy, 4 connections; `cloudflared` running, automatic. Off-PC weekly copy last ran 2026-12-10 03:01. |
| Owner's extra | PowerShell, read-only | High performance plan, never sleeps or hibernates when plugged in (no battery). Windows Update active hours 10:00 to 01:00; NoAutoRebootWithLoggedOnUsers = 1; recent update restarts at 01:19, 05:41 and 06:18; none pending. The 01:43 shutdown on 2026-12-11 was the owner's. |
| Email address | `email-shown.mjs` | With JavaScript: the address and mailto link are right. Without JavaScript (and in text Google reads): "[email protected]", and the link goes to a Cloudflare address that answers 404. |

## Findings, worst first (nothing fixed; each fix waits for the owner's yes)

1. **The site is down whenever the PC is off, and nothing tells you.** The uptime monitor (Module
   13) isn't set up yet. Fix: keep the PC on, and set up the monitor next.
2. **www.surronking.com doesn't redirect.** It serves the same pages, with canonical links to
   surronking.com. Fix: one Cloudflare redirect rule, www → https://surronking.com (301, keeping
   path and query).
3. **Google's product data says "BackOrder"** (can be ordered now, delivered later) while ordering
   is closed. Fix: while `salesTax.collect` is off, leave the Offer out of the structured data,
   switching back with ordering, the same rule as checkout. The page still shows the price.
4. **Cloudflare Email Address Obfuscation** hides hello@surronking.com without JavaScript, breaks
   the link there, and shows "[email protected]" to search engines. Fix: switch it off in
   Cloudflare (Scrape Shield). The address is public anyway.
5. **No HSTS.** Fix: turn on HSTS in Cloudflare (6 months, no preload), after the www redirect is in place.
6. **34 old image, video and music addresses give 404.** Fix: 410 Gone for the photos and videos
   from Google and the music; 301 for the supplier's old photo names, to the matching bike page.
7. **Photos are cached only 4 hours; /compare sends larger images than phones need.** Fix: the 3
   cache rules already written (notes/2026-12-10-cloudflare-cache/); phone copies on /compare.
8. **Cloudflare still accepts TLS 1.0.** Fix: minimum TLS 1.2.

Also noted: the DNS copy from go-live sits in BACKUP_DIR (`dns-before-golive-2026-12-11`). The
backup tools ignore it, because it has no backup.json.
