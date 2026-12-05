# Product facts: from the old home page to products.ts (step 2)

## What was checked

- Every bike fact on the old home page (`legacy/index.html`): the six product
  cards, the Google data (JSON-LD), the checkout links (`stripeLinks`), the
  colour list (`bikeColors`), the photo list (`bikeImages`), and the chatbot.
- `extract.ts` in this folder reads the old page, checks it against itself,
  and checks `src/data/products.ts` against it. Run it from the project folder:

  ```
  node notes/2026-12-04-product-facts/extract.ts
  ```

## What was found

- All **numbers, colours, photos and checkout links agree** everywhere on the
  old home page, and `products.ts` matches them exactly. Every "YOU SAVE"
  equals MSRP minus price, so the page now calculates it instead of storing it.
- The old page **contradicts itself on the points below**. None of them was
  decided for you. Where a contradiction touches `products.ts`, the field is
  `null`, and the new home page shows it as "waiting for the owner".

## Conflicts for the owner to settle

| # | Question | What the old home page says | Where it shows in products.ts |
|---|---|---|---|
| C1 | **Is tax included in the price?** | The cards say "SHIPPING & TAXES INCLUDED" and "Price includes tax & free shipping". The terms on the same page say prices "do not include any applicable taxes, duties, customs fees", and the entry gate says all taxes are "the sole responsibility of the buyer". | Not yet. It goes in `policies.ts` (step 7) and is shown next to every price. |
| C2 | **In stock, or ordered on demand?** | The cards say "IN STOCK" / "JUST ARRIVED", the Google data says InStock, and the chatbot says "in stock and ready to order". But delivery is 4–8 weeks "because we ship direct from the supply chain", and the terms say a listing "does not guarantee… in stock". | `availability: null` on all six |
| C3 | **2025 Ultra Bee description** | It calls itself "the fastest, most capable ride out there", but the 2026 Ultra Bee X HP on the same page is stronger (24.5 kW vs 21 kW). | `summary: null` on ultra-bee-2025 |
| C4 | **Labels on the cards** | "ENTRY LEVEL" is on the 2025 Light Bee X, yet the Hyper Bee is cheaper and lighter. "BEST SELLER", "POPULAR" and "BEST VALUE" appear on a site that says it is new and shows no sales. | Not included. Tell me which labels (if any) are true. |
| C5 | **2026 Hyper Bee X photos** | All three of its colours use the same photo files as the 2025 Hyper Bee, labelled as both models. | Kept as on the old page, marked with a comment |
| C6 | **Crossed-out "MSRP" prices** | Shown as MSRP ("compared to MSRP at participating dealers"). The hero says "Up to $2,499 below MSRP at participating dealers". No source is given for any of the six figures. | `msrpUsd` kept as shown. Confirm each one from an official source, or drop crossed-out prices. |
| C7 | **Specs found only in the chatbot** | Battery (60V 40Ah / 74V 55Ah / 50.4V 25Ah) and charge time (~3.5 h / ~4 h / ~2.5 h), for the three 2025 bikes only. Nothing for the 2026 bikes. | Not included. Add them for all six (with a source), or leave them out. |
| C8 | **Brand spelling** | "Surron" everywhere, but "Sur-Ron" in the terms. | Names kept as "Surron", as on the cards |
| C9 | **2026 specs that look copied** | Both Hyper Bees weigh 86 lbs (5 kW vs 8 kW) and both call themselves "the lightest". Both Ultra Bees weigh 195 lbs. Both Light Bee X models do 50 mph. | Kept as shown. Please confirm the 2026 figures from Surron's official specs. |

## For later steps (no decision needed now)

- **Blog (step 9):** the old blog contradicts the home page badly. For example,
  it gives the Hyper Bee 4 kW, 28 mph and 66 lbs; the Ultra Bee 12 kW and 50+ mph;
  and the Light Bee X 40 mph. It also claims "500+ riders". Each number must come
  from `products.ts` or be removed.
- **Policies (step 7):** delivery time (4–8 weeks vs "up to twelve weeks"),
  damage (buyer chooses vs "at our discretion"), after-sale support, reply
  times, payment methods (PayPal and Apple Pay?), one bike per order, minimum
  age (16 vs 18), and "since 2024" vs "a new company".
- **The chatbot** only knows the three 2025 bikes. It is being dropped, so
  nothing to settle.

## What was changed

- `src/data/products.ts` was created: the six bikes, copied from the old
  home page.
- `src/lib/format.ts` was created: money and number formatting, the same
  everywhere.
- `src/pages/index.astro` now lists the bikes from `products.ts` and marks
  every unsettled fact.
- Proof that one change flows everywhere: the 2025 Light Bee X price was
  changed to 4350 temporarily. The page showed $4,350 and "saves $1,549", and
  `extract.ts` reported the difference. Then the price was restored.
