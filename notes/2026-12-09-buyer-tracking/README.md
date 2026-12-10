# The buyer's own tracking page, and the carrier in the Shipped email (2026-12-09)

## Why

The owner asked about automatic tracking updates: the supplier's carrier varies and its tracking
page is hard to read. Decision (owner, 2026-12-09): no automatic updates for now (coverage of
freight carriers is uncertain, the carrier calls the buyer to book delivery anyway, a service
costs money and would need a Privacy change); decide after the first real shipments. Build the
cheaper fix instead.

## Changed

- Database version 7: `orders.carrier`. The team's Shipped step asks for the carrier (required,
  letters, numbers, spaces and simple punctuation), next to the tracking number and website.
- Shipped email: a "Carrier: UPS" line above "Tracking number:". Older shipped orders without a
  carrier simply leave the line out.
- The buyer's private order page (`/order/<id>?key=`, the link in their confirmation): once paid,
  "Where your order is" shows Order paid, Ordered from our supplier, Shipped, Delivered with dates
  (Minnesota days) and "Next" on the coming step; when shipped, the carrier, the tracking number,
  a "Track it on UPS's website" button and the carrier-contact line; when delivered, the return
  rule and the warranty start date; when cancelled, the date. "What happens next" shows only
  before shipping. Still only with the right key (wrong key: 404).
- `npm run stage-seed` prints each test order's private link (stage test data only).

## Checks

- `tests/team.test.ts`: carrier required and checked, stored, and in the email above the tracking
  number. `npm run check` passes.
- Stage screenshots of the buyer page at every step, 390 and 1440 wide; the team's Shipped step
  with the Carrier box, and the printed email.
