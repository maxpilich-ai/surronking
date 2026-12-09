# Master audit of the new site (2026-12-08)

Asked by the owner before moving on from Module 8. Everything ran on the **stage copy** (port 8081,
Stripe sandbox, emails printed) except read-only checks of the live copy (headers, routes) and of
new.surronking.com from outside. Build: commit 35c3bba.

## Scripts (this folder)

| Script | What it does |
| --- | --- |
| `sweep.mjs` | Every page at 390x844 and 1440x900: screenshots at the top, 1/3, 2/3 and the end; automatic checks (wider than the screen, failed photos, tap targets under 24 px, text under 12 px, cut-off text, h1 count, missing alt, duplicate ids, broken anchors, browser errors, failed downloads); saves every link and the visible text. Never writes an order link's key. |
| `sheets.mjs` | The sweep's screenshots as one sheet per page and width. |
| `links.mjs` | Every link found by the sweep, fetched once. |
| `photos.mjs` | Every colour photo: file, 800px copy, size, where the bike sits in the frame. |
| `colour-switch.mjs` | Clicks every colour on every bike page; the visible photo must be that colour's. |
| `fallback.mjs` | The temporary checkout page (a copy without Stripe keys). |

Also used: `notes/2026-12-08-stripe-checkout/buy.mjs` (now takes `BIKE`, `COLOUR`, `STATE`,
`CITY`, `ZIP`, and `SAVE_ORDER_URL` to keep the confirmation link without printing it),
`notes/2026-12-07-design/weight.mjs`, `notes/2026-12-07-photo-cutouts/audit.mjs` and `preview.mjs`.
A separate agent proofread the visible text of every page and both order emails against
`products.ts`, `policies.ts` and `help.ts`.

## Passed

- **Pages:** all 15 (home, 4 bikes, compare, shipping, returns, help, about, contact, privacy, terms,
  order confirmation, 404) answer; nothing wider than the screen, no failed photos, no browser
  errors, one h1 each, every image has alt text, no duplicate ids, no broken anchors.
- **Links:** 14 different links, 0 broken. The only link leaving the site is the mail address.
- **Photos:** all 13 colours have a cut-out photo with a clean see-through background and an 800px
  copy; each shows its own colour; on every bike page, at both widths, picking a colour shows exactly
  that colour's photo (26 checks); default colours right. Light Bee X, X2 and Ultra Bee are framed
  identically in every colour (bike 872 to 878 px wide, centred at 600, tyres at 647 to 650).
- **Facts:** the only prices anywhere are $3,100, $4,500, $5,100, $5,900 (products.ts); periods are
  4 to 8 weeks, 7 days, 30 days, 12-month, 7 and 2 years, 2 and 2.5 hours (policies.ts and
  products.ts); the proofreader found no number or promise outside the two data files.
- **Wording rules:** "dealer" only in "not a Surron dealer" (16 times); brand always "Surron" (108);
  no "in stock", ship-from place, MSRP, savings, hype or urgency; "colour" never "color".
- **Checkout (Stripe sandbox):** paid (Hyper Bee Green, Ultra Bee Carbon Black), declined (0002),
  insufficient funds (9995), abandoned then expired, the paid event resent ("already handled", no
  second order or email), an Alaska address (paid, flagged `outside_area`, owner email starts
  "CHECK: outside delivery area"). Stripe's page showed the right bike, colour and price each time.
  Confirmation page right; wrong key, no key or made-up order all 404; `no-store`, `no-referrer`.
- **Temporary checkout page:** names bike, colour and price, says nothing was charged or saved.
- **Contact form:** good (sent), bad (400, a message per field), bot trap (pretends success, sends
  nothing), forged (403 for a cross-site Sec-Fetch-Site and for a foreign Origin), sixth in an hour
  (429). Exactly 5 emails printed.
- **Security:** unknown Host 421; `X-Robots-Tag: noindex` except on surronking.com; webhook refuses
  an unsigned event (400 stage, 503 live: no keys); Buy refuses a made-up colour and a forged post
  (403); no secret or source file reachable (.env, .env.live, package.json, src, the database,
  dist/server, a `../` path); /styleguide 404 on live; servers listen on 127.0.0.1 only;
  new.surronking.com sends every path (pages, /healthz, the webhook) to the Cloudflare Access login;
  secret scan clean.
- **Weight:** home 760 KB on a phone (under 1 MB).

## Findings

Fix without asking (code only, no new facts):

1. **404 page** is Astro's default dark rocket page with no way back. Needs our own page.
2. **Bike pages:** "Questions" sits right under the small print, no gap (from step 7's move).
3. **"New: 2026 Light Bee X2"** link is 22 px tall; minimum tap size is 24 px.
4. **No security headers:** pages can be framed by another site; no content policy, no
   `X-Content-Type-Options`, no `Referrer-Policy` (except the order page).
5. **Compare on a phone:** "Swipe the table sideways" is under the table; it belongs above.
6. Small: the order page runs "$3,100 Tax and shipping included" together; "4 bikes" starts a
   sentence with a numeral; email addresses on Terms and Privacy aren't links.

Need the owner (facts or decisions):

7. **Outside-area orders:** an Alaska buyer can pay (Stripe can limit the country, not the state)
   and gets "Delivery takes 4 to 8 weeks" in the email and on the confirmation page, though the
   policy is to cancel and refund. What should the buyer be told?
8. **"Shipping notice":** the cancel rule says orders can't be cancelled once we've sent it, but
   nothing says the buyer will get one (or tracking). What is sent, and when?
9. **Torque:** Hyper Bee in N·m (185), the others in lb-ft, the Ultra Bee as "max torque". Show all
   in lb-ft (185 N·m is about 136 lb-ft)? Supplier's figures; the owner decides.
10. **The GitHub repository is public.** Its frozen old site (`legacy/`, and Git history) contains a
    phone number from the old chatbot and the stranger's Gmail address. Make the repository private?
11. Proofreader's buyer questions (owner's answers needed, none invented): reply time; cancelling
    before shipping and the refund; how a return works and what "shipping costs" means when shipping
    is in the price; when the 4 to 8 weeks starts; "defective parts replaced within 30 days" next
    to the 12-month warranty; registration depends on the state; About page mixes "I" and "we";
    "About us"/"About Surron King" and "Contact"/"Contact us" names; "Not given" in Compare;
    "Washington DC" vs "Washington, DC"; the Light Bee X and Ultra Bee app wording.
12. Already known: Hyper Bee side-view photos; Stripe page branding (Dashboard).

## Owner's answers and what changed (2026-12-08)

- **7, outside-area orders:** the buyer's email and confirmation page now say, in the owner's words,
  "Your address is outside our usual delivery area. We'll contact you about delivery. If we can't
  deliver, we'll refund you in full." (`shipping.outsideAreaOrder`), instead of the delivery time.
  The Shipping, Help, Terms and bike pages say the same in general form (`shipping.outsideArea`).
  The owner's notice says to contact the buyer, and refund in full if it can't be delivered.
- **8, shipping notice:** "When your bike ships, we'll email you a shipping notice with the tracking
  number." (`shipping.noticeText`) in the buyer's email, the confirmation page, Shipping and Help.
  The email itself is built in Module 11.
- **9, torque:** all in lb-ft, each bike keeping its own label (wheel or max). Hyper Bee: 185 N·m
  shown as 136 lb-ft.
- **11, partly:** "We reply within one business day." (`contact.replyText`) on Contact, About and
  Help. About says "we": "We're Surron King, a small independent shop. Max runs it and rides a
  Surron Ultra Bee."
- **10:** the repository stays public for now (owner).
- **1 to 6 fixed:** our own 404 page; gap above Questions on bike pages; the "New" link is 30 px
  tall; security headers on every page and endpoint (`SECURITY_HEADERS` in
  `src/lib/request-guard.ts`: no framing, `nosniff`, a referrer policy, forms only to us and
  Stripe Checkout); the swipe hint above the Compare table; "$3,100 (tax and shipping included)" on
  the order page; "All 4 bikes are 2026 models."; mail links on Terms and Privacy.
- Checked on stage: the sweep again (only the known false alarms), a paid Alaska test order (new
  wording on the page and in both emails; Buy still reaches Stripe with the new headers).
  `strip.mjs` puts parts of screenshots side by side.

## Module 8 is not finished (owner, 2026-12-08)

Module 8 stays open until the owner's **supplier answers four questions**: cancelling before
shipping, when the 4 to 8 weeks start, how returns work (and what "shipping costs" means when
shipping is in the price), and the 30-day defective-parts rule versus the 12-month warranty. Until
the owner passes on her answers, nobody guesses or changes those policies or texts in `policies.ts`,
`help.ts`, the pages or the order emails.

## Supplier's answers: Module 8 done (owner, 2026-12-08, later the same day)

The four open questions are answered, and two earlier answers were changed. All in `policies.ts`;
the older dated sections above record what the site said before.

- **Delivery:** 6 to 8 weeks from order to delivery (was 4 to 8). "Delivery takes 6 to 8 weeks
  from your order." (`deliveryTimeText`) wherever the time is stated in full; Stripe's line follows.
  A test now fails if "4 to 8 weeks" appears in `src/` again.
- **Outside the delivery area:** back to cancel and refund in full. General pages: "If you order
  from outside these areas, we'll cancel your order and refund you in full." Buyer's email and
  confirmation page: "Your address is outside our delivery area. We only deliver to the lower 48
  US states and Washington DC, so we'll cancel your order and refund you in full." Owner's notice:
  "Cancel this order and refund it in full in the Stripe Dashboard."
- **Cancelling:** "You can cancel for a full refund until your bike leaves our supplier's
  warehouse. After that, cancelling costs a $300 fee, taken from your refund." (`feeUsd: 300`)
- **Returns:** "... You pay the return shipping." replaces "Shipping costs aren't refunded."
- **Warranty:** 12 months on the main parts; "Wear parts (tyres, brake pads, chain, sprockets,
  bearings and seals) are covered for 30 days from delivery." (`wearParts`, part of the warranty
  text). The separate "defective parts within 30 days" rule is gone.
- **Tracking:** "When your bike ships, we'll email you its tracking number and the tracking
  website." (The email itself is built in Module 11.)

With this, Module 8 is done. Module 9 is paused after its step 1.

## Cancelling changed (owner, 2026-12-08, evening)

Replaces the cancelling rule above. Built in `policies.ts` from three numbers (`windowHours: 24`,
`earlyFeeUsd: 50`, `lateFeeUsd: 300`):

"You can cancel within 24 hours of ordering. We refund the full price minus a $50 fee, which covers
payment processing fees and costs. After 24 hours, until we send your shipping notice, you can still
cancel, and we refund the price minus a $300 fee. Once we've sent your shipping notice, orders can't
be cancelled."

Shown on Returns and warranty (part of the Terms), Help and the bike pages. The tracking line now
names the shipping notice ("When your bike ships, we'll email you a shipping notice with its
tracking number and the tracking website."), and the buyer's email and confirmation page of an order
inside the delivery area add: "Changed your mind? You can cancel within 24 hours of ordering for a
refund of the price minus a $50 fee. See Returns and warranty for the full rule."
