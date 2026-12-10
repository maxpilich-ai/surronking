# Second pre-launch audit (2026-12-10)

Run on stage only, after the owner's 7 requested fixes. Nothing on live, Cloudflare or Stripe was
changed; nothing was published or pushed. Every fix below is committed on `main`, unreleased.

## What was checked

| Area | How | Result |
|---|---|---|
| Code checks | `npm run check-code` / `npm run check` | pass (all tests, typecheck, secret scan) |
| Handbook, every item again | reviewer, `01-handbook-recheck.md` | 106 done, 9 partly, 7 not done (all known or judgment) |
| Content and wording | reviewer, `03-content-recheck.md` | 2 real mistakes, fixed (97937d1, c535b65); rest judgment |
| Security, fresh eyes | reviewer, `05-security-review.md` | see below |
| Today's new code | reviewer, `new-code-review.md` | see below |
| Break it on purpose | `break-it.mjs`: 309 HTTP checks (methods, Host, paths, query, forms, webhook, order keys, team without login, headers) | 309 pass after fixes |
| Every page, 7 sizes, 3 browsers | sweep (first audit's `sweep.mjs`) | only known items: 200% text on a phone, team row height, no skip link |
| Checkout, Stripe test mode | first audit's `checkout-test.mjs` | 11 of 11 pass |
| Team area | `team-test.mjs` | see the end |
| Logins at once | 30 wrong logins in parallel | 4 tried, 26 refused (429): holds |
| Lighthouse (phone) | 5 key pages | Performance 99-100, Accessibility 100, Best practices 100; SEO 66-69 only for stage's own noindex |
| Restore test ended mid-run | `runJob` with 0.7-1.1 s limits | test server always stops; port 8082 free |
| All 7 emails read | `emails.txt` | OK |
| npm audit, DNS, folder rights | read-only | unchanged since audit 1 |

## Fixed (one commit and test each)

- edeb553 Contact form: 20 messages at once all went out; now still 5 an hour. Limiter no longer slows down with many addresses.
- ea2bee0 TRACE/TRACK/CONNECT answered 500 with a 15-line log entry each; now 405.
- 8e5e46a Astro's unused `/_image` endpoint resized photos on request (CPU burn); `/_image` and `/_server-islands` now 404. (The reviewer's "reads server files" step was tried on stage: refused with 403/404.)
- cff3a5a A job's last "OK:/FAILED:" line could be missing from its note.
- 78b49e7 An empty 0-byte database file let live start empty.
- 5919380 A failed clean-up of a half-made backup hid the real error.
- 97937d1, c535b65 Wording mistakes in my own fixes (order page warranty, Privacy Drive copy).

## Withdrawn

- 1cc28b5 reverts 9c4f130 (backup protection scripts; never installed). Both reviewers found that
  the hourly SYSTEM task changed rights on, and deleted, folders the site's account can still write.
  That account could swap one for a folder link (junction) to any folder, and SYSTEM would act on
  the target. The installer also always failed (PowerShell names ignore case: `$ownerSid` was
  overwritten). Safer design for the owner to decide on: a SYSTEM task that never changes or
  deletes anything in a folder the site's account can write. It only copies finished backups
  (skipping links, `robocopy /XJ`) into a separate folder that the site's account can't open at all,
  and keeps its own 14-day rule there.

## Checked and not a problem

- Restore test killed mid-run leaves port 8082 busy: no, `src/start.ts` stops on disconnect.
- Parallel logins get past the 5-try pause: no, 26 of 30 refused on stage.
- A job finishing at exactly 30 minutes counts as failed: true but harmless (left as is).

## Judgment calls (for the owner)

From the reviewers, not changed: full buyer emails on team pages; no skip link; styleguide gaps;
CopyBanner colours; links between bike pages; photo formats; monthly package updates; anyone who
knows a team email can pause its login for 15 minutes; no HSTS in the app (Cloudflare at go-live);
C:\SiteData open to every local account; unpaid orders never pruned; funnel counts can be inflated;
"replaced-..." folders from a restore are kept until deleted by hand (not on the Privacy page);
the prerendered sitemap/robots/llms files carry no security headers (static, like photos); and the
content reviewer's wording list (phone number line, Terms date, refund amount, US spellings, torque
217 vs 217.6, "firsthand", sign-offs, Cloudflare email forwarding on the Privacy page).

## Scripts

`break-it.mjs` (HTTP break tests), `team-test.mjs` (team area, throwaway account), `emails.txt`.

## Team area (`team-test.mjs`, stage)

15 of 15: session cookie HttpOnly, Secure, SameSite=Strict, no Domain; /team never cached; three
saves on one order at the same moment: one goes through, two get "someone changed this order"
(409), the order moves one step; after logout the old cookie no longer works; a made-up cookie is
refused. (First run used the Alaska test order, which may only be cancelled: correctly refused.)

Final `npm run check` on a fresh stage: passed (242 tests, browser walk at phone and computer width).

## Item 25: real test email (2026-12-10)

One sample order confirmation (subject "TEST: Your Surron King order SK-TEST000000") was sent
through the real gateway with `send-test-email.mjs` to the owner's iCloud address (owner's
choice; no Outlook account). The owner reports it landed in the iCloud **inbox**, not junk.
DMARC was `p=none` at the time. Outlook was not tested.
