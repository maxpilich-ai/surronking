# Sales tax at checkout: prepared, switched OFF (2026-12-10)

Owner, 2026-12-10: "Prepare sales tax at checkout but leave it OFF: remove 'tax included' wording
everywhere, and set up Stripe automatic tax so it can be switched on with one setting once I have
a Minnesota sales tax permit. Until then, checkout charges no tax."

## What changed

- `policies.ts`: `pricing.includesTax` is now `false`. Every price note, the Terms, help answers,
  search descriptions, `llms.txt`, Stripe's line description and the order emails now say
  "Shipping included" or "Prices include shipping", with no tax claim. The Terms now say "You pay
  the total shown at checkout" (updated date 2026-12-10).
- `policies.ts`: new `salesTax` with `collect: false`. While it is false, nothing about tax goes to
  Stripe and a payment that contains tax is refused (not marked paid).
- When `collect` is `true`:
  - Checkout asks Stripe for `automatic_tax: { enabled: true }`, with the price as `tax_behavior:
    'exclusive'` (tax added on top) and tax code `txcd_99999999` (General - Tangible Goods; Stripe
    lists no more specific code for bikes).
  - Stripe works out tax from the delivery address. Where we have no registration it charges $0.
  - Prices say "Shipping included, sales tax added at checkout", and the Terms and the "How do I
    order?" answer say tax is added at checkout.
- The payment check (`handleStripeEvent`) now needs the bike price to match exactly
  (`amount_subtotal`) and the total to be price + tax. Tax is allowed only while `collect` is on.
- Database version 8: `orders.tax_cents` (0 for every order so far). The buyer's email, the order
  page and the team order page show "price plus $X sales tax" when there was tax. The team page's
  refund figures are of what was paid, tax included.

## Checked

- 8 new tests (`tests/checkout.test.ts`, "sales tax"): off sends no tax request, on sends the 3
  tax fields, a taxed payment is refused while off, price + tax is accepted while on (tax kept,
  shown and refunded), a wrong price or total is refused, and $0 tax while on works like today.
- `stripe-test-session.ts`: one Checkout Session each way in Stripe **test mode**, closed at
  once. Stripe accepted both. With tax on, Stripe answered `automatic_tax.enabled: true`, status
  `requires_location_inputs` (it waits for the buyer's address).
- `npm run check` on stage: 271 tests, browser walk passed. Stage pages show "Shipping included".

## To switch it on (go-live or later, once the Minnesota permit arrives)

1. Stripe Dashboard → Tax (Settings): check the origin (head office) address, and add the
   Minnesota registration with the permit's details. Stripe Tax has a per-transaction fee: see
   Stripe's pricing page first (spending money: the owner decides).
2. Do the same in test mode, then on stage set `collect: true`, make a test order to a Minnesota
   address, and check the tax shows in Stripe, the email and the team page.
3. Release. Prices then say "sales tax added at checkout".

Not done: the old site (`legacy-live`) still says what it said; it is not changed until the owner
says the project is finished.
