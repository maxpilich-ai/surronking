# Module 11 step 2: the team pages (2026-12-09)

## The owner's decisions (2026-12-09)

1. Order steps: Paid, Sent to supplier, Shipped, Delivered; Cancelled any time before Shipped.
2. Shipped email approved, with the carrier line changed to "The carrier will contact you by
   phone or email to book your delivery time, so keep an eye on your phone and inbox."
   (`deliveryBooking.shippedText` in policies.ts). Delivered email approved as drafted. Both
   greet with the first name only ("Hi Riley", not "Hi Riley Brooks").
3. Keep contact-form messages in the database for 2 years (the Privacy page already says 2 years).
4. Funnel and failed/slow requests wait for step 3 (visit counting). No People page (no customer
   accounts).

## What was built

- Database version 5 (`src/lib/db.ts`): `orders.progress` (NULL = Paid, then sent_to_supplier,
  shipped, delivered, cancelled), tracking number and website, a time for each step; table
  `messages`. Stripe's `orders.status` is unchanged.
- `src/lib/fulfilment.ts`: allowed next steps (one at a time; an address outside the delivery area
  can only be Cancelled), tracking checks (https website only), the two emails, `saveStep` (only
  moves an order still at the expected step, so a double click or two tabs can't move it twice;
  every change in `action_log`), and the cancelling stage in the policy's numbers.
- `src/lib/messages.ts`: saves accepted contact messages (never bot ones) and deletes them after
  `retention.messageYears`; `src/start.ts` prunes at start and daily. If saving fails, the email
  still goes.
- `src/lib/team.ts`: lists, `maskEmail`, times in the owner's time zone (America/Chicago), health checks.
- Pages, all behind the step-1 login and checked again on the page: `/team` (Orders),
  `/team/orders/<id>`, `/team/messages`, `/team/mail`, `/team/health`; frame `src/layouts/Team.astro`,
  styles `src/styles/team.css`; two new tokens for the team pages only, `--color-ok` and
  `--color-check` (each always next to a word).
- Order page: choose the step, press Preview, see exactly what changes and the email the buyer
  gets, then "Save and send" (or "Change"). Cancelled needs "I have refunded this order in Stripe"
  ticked. Shipped and Delivered orders have "Send it again" for their email.
- `npm run stage-seed` (`tools/stage-seed.ts`): made-up orders, messages and emails, stage only
  (refuses unless SITE_COPY=stage and MAIL_MODE=log); a rerun removes only its own earlier data.

## Checks

- `tests/team.test.ts`: 24 tests (steps, emails, cancelling numbers, messages, health). `npm run
  check`: 165 tests pass, 0 type errors, no secrets.
- Stage (built in a separate folder while live kept running), with the seed data and a temporary
  login `screens-test@example.com` (password file deleted afterwards; the login itself deleted
  from stage after the owner's review). `team-shots.mjs` in headless Edge: every page at 390 and 1440; Paid -> Sent to
  supplier saved with no email; Shipped without tracking refused with field errors; with tracking,
  the preview showed the email and Save printed it in the stage log (MAIL to riley@example.com ...
  has shipped); Cancelled without the refund box refused; after logging out, /team/health goes to
  the login.

## Not yet

- Funnel, failed and slow requests: step 3. Backup: Health shows "Problem" until `npm run backup` exists.
