# Stripe checkout: test run on stage (2026-12-08)

Module 8, step 6. Checked that the checkout works end to end with Stripe's
**sandbox** (test mode), on the stage copy only.

## Set-up

- Stage reads `SK_STRIPE_TEST_SECRET_KEY` (a restricted `rk_test_` key, Checkout Sessions: Write) and
  `SK_STRIPE_TEST_WEBHOOK_SECRET` (from `stripe listen --print-secret`), set by the owner in Windows.
  No values were shown or written anywhere.
- Stripe CLI 1.56.1, installed with `winget install --id Stripe.StripeCli --exact` (publisher
  Stripe, Inc.; the download comes from github.com/stripe/stripe-cli). Stripe's readme writes the id
  `Stripe.StripeCLI`; winget's exact match needs `Stripe.StripeCli`.
- Events forwarded with
  `stripe listen --events checkout.session.completed,checkout.session.async_payment_succeeded,checkout.session.async_payment_failed,checkout.session.expired --forward-to localhost:8081/api/stripe/webhook`,
  output piped through `sed` to hide the signing secret it prints on start.
- **Same account check:** a checkout made by the site with the key was found by the CLI
  (`stripe checkout sessions retrieve`), which is logged in to "surron king · sandbox".

## Script

`buy.mjs` drives headless Edge: our bike page → pick colour → Buy → Stripe's page → fill in → Pay.
Stripe's form lives in a frame from js.stripe.com (`elements-inner-habanero-…`), including the
"Card" choice and the Pay button, so the script connects to that frame separately.

```
node notes/2026-12-08-stripe-checkout/buy.mjs pay <out-folder> [card]
node notes/2026-12-08-stripe-checkout/buy.mjs abandon <out-folder>
node notes/2026-12-08-stripe-checkout/buy.mjs inspect <out-folder>
```

## Results

| Test | Card | What happened |
| --- | --- | --- |
| Pays | 4242 4242 4242 4242 | Back on `/order/SK-3KGXSZQD3R`, "Thank you for your order". Order `paid`, address MN, `outside_area` 0. Two emails printed (buyer, owner), both in `mail_log` (mode log). |
| Declined | 4000 0000 0000 0002 | Stripe: "Your card was declined. Try another payment method or card." Stays on Stripe; order stays `started`. |
| No money | 4000 0000 0000 9995 | Stripe: "Your card has insufficient funds. Try a different card." Same as above. |
| Abandoned | none | Stripe's back arrow returns to the bike page. Order stays `started` until Stripe closes the checkout (24 h); closed early with `stripe checkout sessions expire`, the webhook marked it `expired`. |
| Sent twice | none | `stripe events resend` of the paid event: answered 200 "already handled", no second order, no second emails. |
| Limit | none | After 10 checkouts in an hour from one address, Buy returns to the bike page with "Too many checkouts were started from here in the last hour…". |

Stripe's page showed "2026 Surron Hyper Bee, Green", $3,100.00 and our line "Tax and shipping included.
Made to order, delivered in 4 to 8 weeks. Lower 48 US states and Washington DC only." (Since
2026-12-08 the line says 6 to 8 weeks: it is built from `policies.ts`.)

The other `started` rows on stage are the script's trial runs and the two declines; Stripe closes
those checkouts after 24 hours (only seen if a forwarder is running then).

## Seen on Stripe's page (Stripe Dashboard settings, the owner's choice)

- Ways to pay offered: Card, Apple Pay, Link, Klarna, Amazon Pay, Affirm, Cash App Pay, Bank.
  These come from the account's payment method settings, not from our code. Bank payments are
  "delayed": the order is marked paid only when Stripe says the money arrived
  (`async_payment_succeeded`).
- The page uses Stripe's default black and yellow, not our purple (Dashboard → Branding).

## Before go-live (owner's decision, 2026-12-08)

The live copy has **no Stripe keys yet**, on purpose: they are set right before go-live, not
earlier. Until then Buy on the live copy falls back to the temporary `/checkout` page. At go-live:

1. In the Stripe Dashboard (live mode, not the sandbox), create a restricted key with
   Checkout Sessions: Write. The owner sets it as `SK_STRIPE_SECRET_KEY` (Windows, User).
2. Add a webhook endpoint `https://surronking.com/api/stripe/webhook` for the events
   `checkout.session.completed`, `checkout.session.async_payment_succeeded`,
   `checkout.session.async_payment_failed`, `checkout.session.expired`. The owner sets its
   signing secret as `SK_STRIPE_WEBHOOK_SECRET`.
3. Decide the ways to pay and the branding (above) in live mode too.
3b. The live site runs as the Windows account `surronking-site` (2026-12-10): copy the two new
   keys to it by running `scripts/windows/setup-site-user.ps1` in an administrator window
   (owner; it asks that account's password, copies the keys without showing them, and restarts).
4. Restart the live copy (owner's yes) and check its start line no longer says checkout is closed.
