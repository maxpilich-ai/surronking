# Audit item 3: content accuracy (2026-12-10)

Read-only check. No project file was changed, no server or browser was started.

How it was checked:
- Read `src/data/products.ts`, `src/data/policies.ts`, every public page, the layouts and components,
  `help.ts`, `specs.ts`, `seo.ts`, `checkout.ts`, `fulfilment.ts`, `contact.ts`, `mail.ts`, the order
  page and the team order pages.
- Printed every generated text (all titles and descriptions, `/llms.txt`, every help answer, every
  bike's spec rows, the compare rows) with a small script that imports `seo.ts`, `help.ts` and
  `specs.ts` (`dump.mjs`, run from a temp folder; it only imports and prints).
- `node --test tests/products.test.ts tests/seo.test.ts`: 39 pass, 0 fail.
- `node notes/2026-12-04-product-facts/extract.ts`: OK, only the owner's recorded changes differ.
- Looked at the 4 share cards in `public/share/` and `public/share.jpg`, and one bike photo.
- Searched `src/` for typed numbers (weeks, days, hours, mph, lbs, kW, $), "Hyper Bee X", "Sandstorm",
  "2025", "MSRP", "stock", "dealer", "authorized", "best", "fastest", "free", "I ", the owner's name.

## Facts checked

| Fact | Where it appears | Matches the data files |
|---|---|---|
| 4 bikes, order Hyper Bee, Light Bee X, Light Bee X2, Ultra Bee X HP | home grid, compare columns, sitemap, llms.txt, home description list | yes (all loop over `products`) |
| Prices $3,100 / $4,500 / $5,100 / $5,900 | home cards, "From $3,100", bike page and Buy bar, compare, meta descriptions, JSON-LD `price`, llms.txt, Stripe `unit_amount` (saved from `priceUsd` in `orders.ts:59`), emails, order page, team pages | yes |
| "Tax and shipping included" next to every price | `Price.astro`, Stripe line-item description, emails, order page, temp `/checkout`, llms.txt, JSON-LD shipping rate 0 | yes |
| No MSRP, savings, "in stock", dealer, ship-from | all of `src/` | yes (JSON-LD uses `BackOrder`, never `InStock`) |
| Brand "Surron" from `brand`; Hyper Bee without "X" | names, titles, llms.txt, JSON-LD `brand` | yes; no "Hyper Bee X" or other spelling in `src/` |
| Top speed, range (with "up to" and "at N mph"), weight | bike page key numbers and specs, compare, home card (speed and range), llms.txt | yes; home card and llms.txt leave out "at 25/31 mph" (see W5) |
| Motor, torque, acceleration, battery, charging, features | bike page specs (`specRows`), compare (`compareRows` reuses `specRows`) | yes; compare shows "Not given" for Light Bee X and X2 charging |
| Colours and their names | colour picker, compare "Colours" row, summaries, meta descriptions, llms.txt, Stripe line item and metadata, emails, order page | yes; Stripe and orders accept only names in `products.ts` (`readBuyForm`) |
| Photos | every listed file and its 800-wide copy exist in `public/photos/` (test); placeholders and "Photo shows ..." caption handled on bike page; home card and compare thumbs use default colour | yes; three unused supplier files also sit in `public/` (see W8) |
| Share cards | `public/share/<slug>.jpg` show each bike's default colour (Blue, White, Glacier White, Desert Brown), alt text says the same | yes |
| Delivery 6 to 8 weeks from the order | `deliveryTimeText`, home facts and steps, bike page, shipping page and lead, about, help, Stripe line item, buyer email, order page, meta descriptions, llms.txt, JSON-LD 42 to 56 days handling | yes |
| Lower 48 + DC only; outside: cancel and refund in full | `shipping.destination/outsideArea/areaShort` on bike page, shipping, help, terms, llms.txt, Stripe line item; `outsideAreaOrder` in buyer email and order page; owner email and team page; JSON-LD lists 48 states + DC; `isInArea` in `orders.ts` | yes |
| Cancel: 24 h minus $50, then until shipping notice minus $300, then none | `cancelling.text` (help, returns page), `shortText` (buyer email, order page), team `cancelStage` (same numbers, blocks after Shipped) | yes |
| Returns 7 days, unopened, buyer pays return shipping | returns page, bike page, help, delivered email, order page, JSON-LD (`ReturnFeesCustomerResponsibility`, 7 days), returns meta | yes |
| Warranty: main parts 12 months, wear parts 30 days | `warranty.text` (help, returns page), delivered email and order page (from `warranty.months` / `wearParts.withinDays`), returns meta | yes; returns page lead says only "12-month limited warranty" (see W2) |
| Damage: insured, report within 7 days, parts free | `damage.text` on bike page, shipping, returns, help | yes |
| Tracking by email when it ships | `shipping.noticeText` (help, shipping, buyer email, order page); shipped email sends carrier, number, website | yes, the email keeps the promise |
| Delivery booking by phone/email; Stripe collects phone | help, home step 3, shipping, buyer email; `phone_number_collection` on | yes |
| Assembly, maintenance kit, toolkit (Light Bee X), battery charge | bike page "In the box", home, shipping, help, buyer email, delivered email | yes |
| Off-road use | bike page under price, terms | yes |
| Independent seller, not a Surron dealer | footer, about, help "who", terms, llms.txt, JSON-LD | yes |
| "We", not "I"; owner's name only in Terms | about, help, seo, emails | yes (name only in `business.owner` -> Terms; also in a server error example in `config.ts:113`, not visitor-facing) |
| Contact: hello@surronking.com, "We reply within one business day." | header/footer, help, about, contact, 404, order page, emails, JSON-LD, llms.txt | yes |
| Titles <= 60 and descriptions 70 to 160 chars | all public pages | yes (longest: home 59 / 158) |
| Old facts (2025 models, Sandstorm Tan, Hyper Bee X) | `src/` | none found (only in comments) |

## Clear bugs

None found. Every price, spec, colour, photo, bike order and policy shown to visitors, search engines,
Stripe and buyers comes from `products.ts` / `policies.ts` and agrees across all places checked.

## Wording issues (small, safe to fix)

| # | File:line | What's wrong | Suggested fix |
|---|---|---|---|
| W1 | `src/data/policies.ts:146` (`cancelling.shortText`), used in buyer email `src/lib/checkout.ts:116` and order page `src/pages/order/[id].astro:89` | "See Returns and warranty for the full rule." In the plain-text email there is no link, so the buyer can't follow it; the order page shows it as plain text too. | Add the address, e.g. "See surronking.com/returns for the full rule", or link it on the order page. |
| W2 | `src/pages/returns.astro:8` | Lead says "a 12-month limited warranty" with no "on the main parts", so a reader may think wear parts get 12 months too. The meta description (`seo.ts:62`) says "on the main parts" correctly. | "...and a 12-month limited warranty on the main parts." |
| W3 | `src/pages/bikes/[slug].astro:226` | "Made to order. Delivered in 6 to 8 weeks, tracked, to your door." The commas around "tracked" read awkwardly. | "Made to order. Tracked delivery to your door in 6 to 8 weeks." (still built from the data) |
| W4 | `src/lib/fulfilment.ts:108-136` | The shipped and delivered emails have no sign-off and no contact address (the paid confirmation ends with "Questions? ... write to hello@..." and the business name). The delivered email has no "Questions?" line at all. | End both with the same two lines as `orderEmails` (contact email, business name and site). |
| W5 | `src/pages/index.astro:111`, `src/lib/seo.ts:219` | Home cards and llms.txt say "up to 67 / 71 miles" without the speed it was measured at ("at 25 / 31 mph"), which the bike page and compare give. Not false, but less exact than elsewhere. | Add the `rangeAtMph` note, or leave as is (space on the card). |
| W6 | `src/lib/help.ts:21` | "Every bike is made to order." is typed here, while the other pages use `delivery.madeToOrderText` ("Every bike is made to order: we order it from our supplier after you buy."). Same meaning, two wordings. | Use `delivery.madeToOrderText`. |
| W7 | `src/data/policies.ts:118, 124, 129, 76` | The texts type "30 days", "12-month", "7 days" by hand next to the numeric fields (`withinDays`, `months`, `reportWithinDays`) that other pages use. They agree today, but a change to one number would leave the sentence behind. | Build the sentences from the numbers, as `cancelling.text` already does. |
| W8 | `public/share.jpg`, `public/photos/ultra-bee-2026-*-cutout.webp`, `public/photos/ultra-bee-2026-*.png` | Unused files (nothing in `src/` refers to them), still served publicly. All are supplier photos, so no permission issue, only leftovers. | Delete them with the owner's yes (rule 3), or leave. |
| W9 | `src/data/policies.ts:233` (privacy, approved wording) | "...how far it was scrolled, and which of our buttons were pressed, and whether a page had an error." Two "and"s in one list. | "...how far it was scrolled, which of our buttons were pressed, and whether a page had an error." (owner's approved text: ask first) |
| W10 | `src/data/policies.ts:144` | "a $50 fee, which covers payment processing fees and costs": "fee ... fees" repeats. | "a $50 fee for payment processing and other costs" (owner's wording: ask first). |

## Judgment calls for the owner

| # | File:line | Question |
|---|---|---|
| J1 | `src/data/products.ts:176` | Light Bee X summary "Light, quick and easy to handle" is the only bike description with adjectives that can't be measured (content rule: no labels that can't be proven, no hype). It also appears in the meta description and Google's product data. Keep, or say something plain like the others ("the 2026 Light Bee X, in White, Black, Green or Purple")? |
| J2 | `src/data/products.ts:124, 155, 191` | Torque precision differs: Hyper Bee 136 (rounded from 136.4), Light Bee X 217 (295 N·m is 217.6, which rounds to 218; 217 is the owner's figure), Light Bee X2 320.4 (one decimal). Round all to whole numbers (136 / 218 / 320 / 384)? |
| J3 | `src/data/products.ts:155, 220` | Torque labels differ: three bikes say "wheel torque", the Ultra Bee "max torque". If the supplier means the same thing, one label is clearer. Only the supplier/owner can say. |
| J4 | `src/lib/specs.ts:69`, compare page | Motor is "peak" for three bikes, but the Ultra Bee's 21.5 kW is not peak (24.5 kW in Turbo). Side by side on /compare it can look weaker than the X2's "24 kW peak". True as given; fine if the owner is happy with it. |
| J5 | `src/data/products.ts:198` | Battery: the X2 is in kWh (3.53), the others in V and Ah. Compare can't be read across. The rule is "only specs the owner gave", so only the owner can add kWh for the others (58 V 22 Ah is about 1.28 kWh, 72 V 35 Ah about 2.52 kWh, 74 V 60 Ah about 4.44 kWh: arithmetic, not supplier figures). |
| J6 | site-wide | British spellings on a US store: "colour(s)" (bike page "Colour", cards "4 colours", compare "Colours", llms.txt) and "tyres" in the wear-parts text (`policies.ts:118`). US buyers expect "color" and "tires". Owner's choice. |
| J7 | `src/lib/fulfilment.ts:134` | Delivered email says "The warranty runs from today". If the team marks an order Delivered a day or more late, "today" is wrong; the order page uses the saved date instead. Use the delivered date in the email too? |
| J8 | `src/lib/fulfilment.ts:127-136` | The delivered email doesn't mention the 7-day window to report shipping damage (`damage.text`), which is the most useful thing to know on delivery day. Add it? |
| J9 | `src/lib/seo.ts:38-39` | Every page except the bike pages shares the Ultra Bee card, while the home page hero is now the Light Bee X2. Fine either way; just a choice. |
| J10 | `src/pages/order/[id].astro:41` | "A confirmation is on its way to ..." stays on the order page for as long as the order is at "Order paid", even days later. Harmless; could read "We sent a confirmation to ...". |

## Not in scope / no action

- `/styleguide` (404 on live) has sample text "delivered in a few weeks": stage/dev only.
- `src/lib/config.ts:113` shows "C:\Users\Max\..." in a server start-up error example: never shown to visitors.
