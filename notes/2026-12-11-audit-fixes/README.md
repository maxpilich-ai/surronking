# Fixes from the live audit of 2026-12-11 (owner: "Fix all 8")

Findings: notes/2026-12-11-live-audit/README.md.

## Site changes (stage first, full check passed)

- **3 Google's product data.** While Buy is closed, each bike's Offer says `OutOfStock` instead of
  `BackOrder` (`productData(p, origin, canOrder)` in `src/lib/seo.ts`, `canOrder` = `buyOpen`).
  The report suggested leaving the Offer out, but Google's product-snippet guide says a Product
  needs `offers`, `review` or `aggregateRating` ("You must include one of the following
  properties"), so without it every bike would be an error in Search Console. Google describes
  OutOfStock as "The item is currently out of stock", the only listed value that is true while
  ordering is closed; BackOrder, PreOrder and PreSale all mean it can be ordered now. Merchant
  listings need a page "where a shopper can purchase a product", so the bikes aren't eligible
  until ordering opens either way. When Buy opens, BackOrder comes back by itself.
- **6 Old site addresses.** 17 photos from Google, videos and music: `410 Gone` (`OLD_SITE_GONE`).
  13 copies of the supplier's photos: 301 to the bike's page. `favicon.png` and `favicon-32.png`:
  301 to `/favicon.ico`. All case-insensitive. Checked on stage with curl.
- **7 Compare photos.** Every photo now also has a 400-wide copy (`thumb`, made with
  `thumbs.mjs`, 20 to 39 KB); Compare's pictures (about 160 wide) choose among 400, 800 and full
  width, so a phone gets the 400 file instead of 800 (65 to 130 KB).
