# "Get notified when checkout opens" (2026-12-11)

## What the owner asked for

Checkout stays closed until the Minnesota sales tax permit. Buy keeps showing "Checkout opens
soon". Each bike page gets an email-only form, "Get notified when checkout opens", which saves to
the database and shows on the team pages. The Privacy page mentions it.

## What changed

- **Bike page** (`src/pages/bikes/[slug].astro`): a card under the four "honest" lines with one
  email field and "Notify me". It's its own form (`notify-form`, after the Buy form; the fields use
  `form="notify-form"`) because one HTML form can't sit inside another. It works without JavaScript.
  The result shows in the card (`?notify=saved|invalid|limited|failed#notify`).
- **Server** (`src/lib/notify.ts`, `src/pages/api/notify.ts`): checks the address, has a hidden
  bot trap (nothing is saved, but the bot is told "saved"), allows 10 sign-ups an hour per visitor,
  and saves one row per address and bike (asking again changes nothing). The site sends no email.
- **Database**: migration 9, table `notify_requests`. Rows are deleted after
  `retention.notifyMonths` (12), at start-up and once a day (`src/start.ts`).
- **Team**: `/team/notify` ("Notify list" in the menu) shows a count per bike, all addresses in
  one box to paste as Bcc, then each sign-up, newest first.
- **Privacy** (`policies.ts`, updated 2026-12-11): what we collect, why (one email when checkout
  opens) and how long (12 months). The wording on the page lives in `checkoutNotify`.
- **Checkout closed on live**: `checkoutOpen()` in `src/lib/checkout.ts`. On the live copy, Buy
  opens Stripe only once `salesTax.collect` is true, even if live Stripe keys are set before
  then. Until then Buy leads to "Checkout opens soon", which now links back to the form. Stage
  and dev keep testing Stripe with test keys.
- `npm run stage-seed` adds 4 test sign-ups. The browser walk (`npm run check`) signs up once at
  phone width.

## Checked

- `npm run check` on stage: 287 tests, secret scan, build scan, and the browser walk at phone and
  computer width (including the new sign-up step).
- `team-notify.mjs` (stage, temporary login, deleted after): the Notify list shows the counts and
  sign-ups; the Privacy page has the three new lines and "Last updated December 11, 2026"; the
  closed-checkout page says "Checkout opens soon", shows $3,320 (tax and shipping included) and
  links to `/bikes/hyper-bee-2026#notify`.
- Found and fixed while checking: the walk's "press Buy" selector picked the first submit button
  on the page, now "Notify me". It and the bike page's own fallback now pick the Buy bar's button.

## When the permit comes

Switch on `salesTax.collect` and put the prices back (see `pricing` in `policies.ts`). Then email
the Notify list once, with the addresses as Bcc, and delete the sign-ups when you no longer need
them (or let the 12 months run out).

## Go-live day changes (2026-12-11, evening)

The owner asked for the Buy button itself to become "Get notified when ordering opens", with a
CSV export, before going live with checkout closed.

- Wording is now "ordering opens" everywhere visitors see it: the form, the Privacy page and the
  "Ordering opens soon" page (`checkoutNotify` in `policies.ts`).
- Buy bar: `buyOpen()` in `src/lib/checkout.ts`. While checkout is closed (live before sales tax,
  or a copy without Stripe keys) the Buy button is replaced by "Get notified when ordering opens",
  a link to the form's box (`#notify`). Stage with test keys still shows Buy, so the checkout walk
  keeps working.
- CSV: `/team/notify.csv` (team login only, never cached), "Download as CSV" on the Notify list.
  Columns: signed-up time (UTC), email, bike. A cell starting with = + - @ gets a leading
  apostrophe, so a spreadsheet never runs it as a formula.
- Checked: `npm run check` (292 tests, walk at both widths). Then stage was started WITHOUT the
  Stripe test keys (`env -u SK_STRIPE_TEST_SECRET_KEY -u SK_STRIPE_TEST_WEBHOOK_SECRET npm run
  stage`) to see what live shows. `team-notify.mjs` found "Get notified when ordering opens" in the
  Buy bar at 390 and 1440 wide, and tapping it brings the form on screen. The CSV downloads
  (200, text/csv, attachment) and is refused without a login (303 to the login page). The Privacy
  lines are in place.
