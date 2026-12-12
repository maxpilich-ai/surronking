# Go-live: surronking.com on the new site, ordering closed (2026-12-11)

Module 12 part B, owner's go-live day. Checkout stays off (no live Stripe keys, and `checkoutOpen()`
keeps live closed until sales tax is collected). Buy is "Get notified when ordering opens"
(notes/2026-12-11-checkout-notify/).

## Steps

1. **Ordering closed on stage, then released** (commits 6a98a46, 9c15495; backup
   `pre-deploy-2026-12-11-2000-before-ordering-closed-golive`; live-check passed).
2. **robots.txt and sitemap.xml**: both already named https://surronking.com (13 pages in the
   sitemap; canonical links on surronking.com). Asked as new.surronking.com, pages carry noindex.
   No change.
3. **Cloudflare switch** (owner's yes to the exact list; `golive-apply.mjs`):
   - DNS saved first (read-only, `export-dns.mjs`) to
     `C:\SiteData\surronking\backups\dns-before-golive-2026-12-11` (BIND file + JSON).
   - Tunnel `surronking-pc` routes: new.surronking.com, **surronking.com, www.surronking.com** →
     http://localhost:8080, then 404. `warp-routing` unchanged (off).
   - DNS: www CNAME edited in place (GitHub → tunnel, proxied); 4 GitHub A records for the apex
     deleted; apex CNAME → `5f6f3340-….cfargotunnel.com`, proxied.
   - Always Use HTTPS: on.
   - Untouched: google-site-verification TXT, 3 MX, SPF, DKIM, DMARC, both `_acme-challenge`
     TXT, the `new` CNAME, the Access application, every other setting.
   - Read back (`read-access-tunnel.mjs`, `scripts/cf.mjs dns`): 12 records as planned; tunnel
     healthy with 4 connections; the only Access application is "surronking test site" on
     new.surronking.com.
   - **Undo:** delete the two CNAMEs, re-add the four A records (185.199.108-111.153) and the
     www CNAME to maxpilich-ai.github.io, all DNS only (grey), from the saved copy.
4. **Checks on the real domain**:
   - `npm run live-check -- --outside`: all passed.
   - curl: surronking.com and www give 200 from Cloudflare, no noindex, security headers on.
     http gives 301 to https. new.surronking.com gives 302 to the Access login. /team/notify.csv
     gives 303 to the login.
   - `real-domain.mjs` (read-only, never submits a form): iPhone SE and Pro Max sizes in WebKit,
     computer in Chromium. All 13 public pages 200, no login, no broken images; a colour tap shows
     its photo; the bottom button jumps to the sign-up box. Log: `real-domain-run.log`.
   - **Found:** Cloudflare Web Analytics is on for the zone with automatic install (created
     2026-12-06). Cloudflare inserts its beacon script into every page; our CSP (`script-src
     'self'`) blocks it, so nothing is collected, but the browser logs an error on every page and
     the Privacy page promises no outside analytics. Read with `read-rum.mjs`.
   - **Fixed (owner's yes):** Web Analytics switched off with `rum-disable.mjs` (the dashboard's
     "Disable": `enabled: false`, site kept, not deleted). The first PUT left out `lite`, and
     Cloudflare reset it from true to false. A second PUT put it back to true. Read back:
     auto_install true, enabled false, lite true. On the next `real-domain.mjs` run (a minute
     later) the beacon was gone and every check passed with no script errors
     (`real-domain-run.log`). Lesson: this PUT replaces the fields it is not given, so send
     every field.

## Still to do

- Owner: submit the sitemap and request indexing in Google Search Console and Bing.
- Waiting from earlier notes: the 3 cache rules (notes/2026-12-10-cloudflare-cache/), Cloudflare's
  AI crawler settings and Bot Fight Mode, then a read-only crawler check
  (notes/2026-12-09-ai-search/), and the uptime monitor (Module 13).
- legacy-live (GitHub Pages) is no longer reached through surronking.com. Leave the branch as it is.
