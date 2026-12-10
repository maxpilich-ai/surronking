# Module 11 step 3: our own visit counts and the Funnel (2026-12-09)

## The owner's decisions (2026-12-09)

- Plan approved as shown: daily totals only, no cookies, no outside service, no address or
  identifier of any visitor; kept 2 years.
- Counts go in the site's database (not a file per day).
- Privacy wording approved earlier (`notes/2026-12-09-team-login/README.md`), put in word for word,
  plus "Daily visit totals: 2 years." (`retention.visitYears`).

## What was built

- Database version 6: `daily_counts (day, kind, key, count)`. Days in Minnesota time. Only names from
  fixed lists go in `key` (pages from `publicPages`, sources, devices, buckets, events), so nothing a
  visitor sends is ever stored as text (tested).
- `src/lib/visits.ts`: page names (`pageKey`, unknown addresses all count as "other"), sources
  (Google, Bing, AI assistant by site or `utm_source`, Instagram, ..., Direct, Other site), device,
  the fixed event list, counting, the funnel and periods, pruning after 2 years (at start and daily).
- `src/middleware.ts`: every request counted, with failed (500 and up) and slow (over 4 s) by page.
- `src/components/VisitReport.astro` on public pages only (not team, order, checkout or 404 pages):
  one report per page view after 15 s or on leaving; a colour pick (`data-count="pick-colour"`)
  sends its name once. `POST /api/visit` always answers 204, takes small JSON only, 300 per visitor
  an hour (in memory), and a forged post from another site is refused by the middleware (403).
- Server events: press-buy and checkout-started (`startCheckout`), paid (webhook, once),
  contact-sent (contact page). view-bike comes from a real report on a bike page.
- `/team/funnel`: last 7 (or 28) days next to the period before, drop between steps, biggest drop,
  real visits next to all requests, sources, devices, pages, time open, scroll depth, other actions.
- Health: failed requests (problem), slow answers and browser script errors (check).
- `npm run funnel -- [live|stage|dev] [days]` (`scripts/funnel.mjs`): the same, read-only.
- `npm run stage-seed` now also writes 14 days of made-up totals (replacing stage's counts).

## Checks

- `tests/visits.test.ts` 16 tests; `npm run check`: 184 tests pass, 0 type errors, no secrets.
- Stage, headless Edge (`visit-run.mjs`): home -> bike page -> colour -> Buy -> landed on
  checkout.stripe.com (test). Counted once each: view /, view bike, view-bike, pick-colour,
  press-buy, checkout-started, 3 requests. The report script is on /privacy, not on /team pages.
- Two things a real visitor won't see: the source showed Direct because browsers drop the referrer
  going from https (Google) to plain-http stage; and the device showed computer because the test
  browser's phone setting didn't reach reports sent while leaving a page. Checked directly with
  posts: a Google referrer counted Google, `utm_source=chatgpt.com` counted AI assistant, an iPhone
  counted phone.

## Later decision (owner, 2026-12-09)

- The Privacy wording now also says "and whether a page had an error" (the script-error yes/no in
  the totals, for Health).
