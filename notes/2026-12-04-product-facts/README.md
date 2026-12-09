# Product facts: from the old home page to products.ts (step 2)

> **Later decisions (2026-12-05) replace some of the ones below:** batteries
> are now listed where the owner gave them (C7 no longer applies), the 2026
> Light Bee X2 was added, and the specs are the owner's official figures. See
> `../2026-12-05-spec-sheets/`, `../2026-12-05-light-bee-x2/` and
> `../2026-12-05-supplier-photos/`. The rest is kept as it was decided.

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

## Owner's decisions (2026-12-04): all nine settled

| # | Decision | Where it lives now |
|---|---|---|
| C1 | Tax **and** shipping are included in the price. | `src/data/policies.ts` → `pricing` |
| C2 | Made to order: the bike is ordered after the customer buys. Delivery in 4 to 8 weeks. | `policies.ts` → `delivery`. The per-bike `availability` field was removed. |
| C3 | Describe the 2025 Ultra Bee plainly, with no "fastest" claim. | New summary in `products.ts`: "The biggest and most powerful of our 2025 bikes, with the longest range of the three." (true among the three 2025 models: 21 kW vs 8 and 5; 70+ miles vs 47 and 31) |
| C4 | Remove labels that cannot be proven (Best Seller, Popular, Best Value). "Entry level" only if true. | No labels in `products.ts`. "Entry level" on the Light Bee X was not true (the Hyper Bee is cheaper and smaller), so it is gone. |
| C5 | The old photos came from Google without permission. Use grey placeholders. The owner has already sent the supplier a photo request. | Photos removed from `products.ts`. The page shows grey "Photo coming soon" boxes. Since 2026-12-05 the supplier's licensed photos are used where she has sent them (see "Added" below). |
| C6 | Remove the crossed-out prices. | `msrpUsd` and the savings calculation were removed. |
| C7 | Leave battery info out for now. | Not in `products.ts`. |
| C8 | Use the brand spelling "Surron", the manufacturer's own (surron.com). Changed by the owner on 2026-12-05; the first choice was "Sur-Ron". | The `brand` constant in `products.ts` builds every name ("2026 Surron Light Bee X"). |
| C9 | The owner believes the 2026 specs are right, and has asked the supplier for official spec sheets. | Unchanged for now. **Check every number against the spec sheets when they arrive.** |

**Removed (owner, 2026-12-04):** the three 2025 models (Light Bee X, Ultra
Bee, Hyper Bee). The supplier does not sell them. `products.ts` now holds the
three 2026 models. `extract.ts` skips the old 2025 cards and fails if a 2025
model comes back.

**Added (owner, 2026-12-05):** the 2026 Light Bee X comes in White, Black,
Green and Purple. The supplier gave permission to use her photos: White
(`lbx-2026.webp` from the old site, confirmed as hers), Green and Purple
(from `photos-new/`, the 720 px versions). Black shows the White photo with
the note "Photo shows White. Black photo coming soon." until its photo
arrives. `extract.ts` knows these three colours are not on the old page.

**Coming later:** a new Light Bee X model. Do not add it until the owner has its details from the supplier.

## Conflicts as found (before the decisions above)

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

## 2026-12-08: Hyper Bee default colour

The owner made Blue the Hyper Bee's default colour instead of Yellow, until straight side-view
photos arrive. `extract.ts` no longer flags it (`ownerDefaultColour`).

## 2026-12-08: torque in lb-ft

The owner chose to show every torque figure in lb-ft, each bike keeping its own label (wheel or
max torque). The Hyper Bee's 185 N·m (spec sheet) is shown as 136 lb-ft (185 x 0.7376 = 136.4).
`extract.ts` doesn't read torque, so it has nothing to report.
