# Fixes from the live audit of 2026-12-11 (owner: "Fix all 8")

Findings: notes/2026-12-11-live-audit/README.md.

## Site changes (stage first, full check passed)

- **3 Google's product data.** While Buy is closed, each bike's Offer says `OutOfStock` instead of
  `BackOrder` (`productData(p, origin, canOrder)` in `src/lib/seo.ts`, `canOrder` = `buyOpen`).
  The report suggested leaving the Offer out, but Google's product-snippet guide says a Product
  needs `offers`, `review` or `aggregateRating` ("You must include one of the following
  properties"), so without it every bike would be an error in Search Console. Google describes
  OutOfStock as "The item is currently out of stock", the only listed value that is true while
  ordering is closed; BackOrder, PreOrder and PreSale all mean it can be ordered now. Merchant
  listings need a page "where a shopper can purchase a product", so the bikes aren't eligible
  until ordering opens either way. When Buy opens, BackOrder comes back by itself.
- **6 Old site addresses.** 17 photos from Google, videos and music: `410 Gone` (`OLD_SITE_GONE`).
  13 copies of the supplier's photos: 301 to the bike's page. `favicon.png` and `favicon-32.png`:
  301 to `/favicon.ico`. All case-insensitive. Checked on stage with curl.
- **7 Compare photos.** Every photo now also has a 400-wide copy (`thumb`, made with
  `thumbs.mjs`, 20 to 39 KB); Compare's pictures (about 160 wide) choose among 400, 800 and full
  width, so a phone gets the 400 file instead of 800 (65 to 130 KB).

Released 2026-12-11 20:58 (backup `pre-deploy-2026-12-11-2058-before-audit-fixes`); live check
inside and outside passed; on surronking.com the bikes say OutOfStock, old files answer 410 or 301,
Compare offers the 400-wide copies.

## Cloudflare (owner's yes, 2026-12-11; `cf-apply.mjs`, dry run first, read back with `cf-read.mjs`)

| # | Setting | Before | After |
| --- | --- | --- | --- |
| 4 | Email Address Obfuscation | on | off |
| 8 | Minimum TLS version | 1.0 | 1.2 |
| 2 | Redirect rule (phase `http_request_dynamic_redirect`) | none | `http.host eq "www.surronking.com"` → `concat("https://surronking.com", path)`, 301, query kept |
| 7 | Cache rules (phase `http_request_cache_settings`) | none | the 3 rules of notes/2026-12-10-cloudflare-cache/, except rule 3 also sets browsers to 1 day (`browser_ttl override_origin 86400`): our server sends `max-age=0` for photos and the zone raised it to 4 h |
| 5 | HSTS (`security_header`) | off | on, max-age 15552000 (6 months), no subdomains, no preload, nosniff; applied only after the www check returned 301 |

Checked afterwards on the real domain: www and http://www go to https://surronking.com in one 301,
path and query kept; `Strict-Transport-Security: max-age=15552000`; TLS 1.1 refused, 1.2 and 1.3
work; a photo `max-age=86400` and `HIT` the second time; pages, /team/login and /healthz `DYNAMIC`
(never cached); the email address and mailto link show with JavaScript off; new.surronking.com
still 302 to the Access login; `npm run live-check -- --outside` passed; browser sweep at 10 sizes
in Chromium and WebKit clean (only the hidden 1×1 colour inputs and the expected 404).

To undo: email_obfuscation `on`, min_tls_version `1.0`, delete the redirect ruleset, PUT an empty
cache rules list, security_header `enabled: false` (browsers that saw HSTS keep using https for
up to 6 months, which is harmless here: the site is https only).

## Fix 1: uptime monitor

Owner sets up Better Stack (free: 3-minute checks; UptimeRobot's free plan can't wait for repeated
failures) on `https://surronking.com/healthz`, "URL becomes unavailable", e-mail, confirmation
period 3 minutes. Steps were given in the chat.
