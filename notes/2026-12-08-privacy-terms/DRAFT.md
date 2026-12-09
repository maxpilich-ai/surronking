# Privacy and terms: drafts for the owner (2026-12-08)

Not on the site yet. Once the owner approves the wording, it goes into `policies.ts` and the pages
`/privacy` and `/terms` read it from there. Items in **[brackets]** are the owner's to decide.
This is plain-words drafting, not legal advice: a lawyer's read before launch is worth it.

## What was checked (so the privacy text is true)

- **Cookies:** the new site sets none (no `Set-Cookie` on `/`, `/contact`, a bike page,
  `/compare`; checked on the live copy, 2026-12-08). No analytics, no ads, no tracking scripts.
- **Contact form** (`src/lib/contact.ts`, `src/lib/mail.ts`): name, email and message are emailed
  to the business Gmail through Maton (a service that lets the site send through Gmail). The site
  keeps a log row per email (`mail_log`): time, subject ("Contact form: <name>"), whether it was
  sent. The message itself is not stored on the site; it stays in Gmail.
- **IP address:** used in memory to allow 5 messages an hour per visitor, never written to disk.
  Cloudflare carries all traffic and sees it.
- **Orders** (step 6, not built yet): Stripe Checkout collects the buyer's details and payment.
  Card numbers go to Stripe only. To deliver, the order's name, address, phone and email go to the
  supplier and the carrier.

## Draft: Privacy

**What we collect**
- If you write to us: your name, email address and message.
- If you order: your name, email, phone number and delivery address. You pay on Stripe's checkout;
  your card details go to Stripe, never to us.

**How we use it**
Only to answer you, and to process and deliver your order.

**Who sees it**
- Stripe, to take payment.
- Google (Gmail), where our email is kept, and Maton, which sends our site's email through Gmail.
- Our supplier and the delivery carrier, to deliver your bike.
- Cloudflare, which carries the site's traffic and keeps it secure.

We never sell or rent your information.

**Cookies**
Our site sets no cookies and uses no analytics or advertising trackers.

**How long we keep it**
[OWNER: for example, order records as long as tax law requires; messages as long as needed to
answer them.]

**Your choices**
Email hello@surronking.com to ask what we hold about you, or to have it corrected or deleted.

## Draft: Terms

- **Who we are.** Surron King is an independent seller, not a Surron dealer. [OWNER: legal name
  and state of the business, if different from "Surron King".]
- **Prices.** In US dollars, tax and shipping included. You pay the price shown at checkout.
- **Your order.** Confirmed once payment goes through. Every bike is made to order: we order it
  from our supplier after you buy. If we can't fulfil an order, we cancel it and refund you in full.
- **Delivery.** 4 to 8 weeks. Lower 48 US states and Washington DC only; orders from elsewhere are
  cancelled and refunded. (Shipping page.)
- **Returns, damage, warranty, cancelling.** As on the Returns and warranty page.
- **Riding.** [OWNER: any rider-age, licence or off-road wording you want, e.g. "Check your state's
  rules before riding on public roads." Only if true and wanted.]
- **Law.** [OWNER: which state's law applies.]
- **Changes.** We may update these terms; the version on the site when you order applies to your
  order.

## Questions for the owner

1. How long to keep order records and messages?
2. Is the business registered under another legal name, and in which state? Which state's law
   should the terms name?
3. Any riding or rider-age wording you want in the terms?
4. Is "we cancel and refund in full if we can't fulfil an order" right with your supplier?

## Owner's answers and what was built (2026-12-08)

a. Order records 7 years (taxes), customer messages 2 years. b. No LLC: Max Pilich, trading as
Surron King, Minnesota; Minnesota law. c. A short riding section: off-road use, local laws,
protective gear, the rider is responsible. d. If the supplier can't fill an order: contact the
customer, offer a different bike, else cancel and refund in full.

Built: the wording is in `policies.ts` (`business`, `retention`, `privacy`, `terms`);
`/privacy` and `/terms` show it through `LegalPage.astro`; footer links added;
`tests/legal.test.ts` locks the four answers. The owner approved the wording shown in the chat.
Screenshots came from the dev server (`npm run dev`), not a build, because the live copy was
running.

To keep "messages: 2 years" true: Gmail messages are deleted by the owner; the site's own email
log (`mail_log`, its subjects carry the sender's name) gets automatic 2-year removal (next commit).

**Done (owner's yes, 2026-12-08):** `pruneMailLog()` in `db.ts` deletes `mail_log` rows older than
`retention.messageYears` (2). `src/start.ts` runs it when the site starts (the start line reports
how many were removed) and then once a day. It refuses a missing, zero or fractional number of
years rather than emptying the log. Tested in `tests/db.test.ts` (an entry exactly 2 years old
stays; one second older goes).
