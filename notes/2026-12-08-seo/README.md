# Module 9: getting found on Google

Handbook Module 09. The site is not public until go-live (Module 12), so everything is built and
checked on stage now; anything that needs the real site live (submitting the sitemap, requesting
indexing) waits. New accounts (Search Console, Bing Webmaster Tools) use the business Gmail.
Module 8's open supplier questions are not touched here.

## Step 1: what the site has now (2026-12-08)

`crawl.mjs` starts at the home page of a copy, follows every link like a crawler, and reports what
Google would read on each page. Run on stage (commit e2e6e92): 13 pages found.

| Part | Now |
| --- | --- |
| Pages and addresses | One page per bike (`/bikes/<slug>`), short lowercase addresses. Every page links home and the home page links every bike. |
| h1 | Exactly one on every page. |
| Titles | All different. The four bike titles are 70 to 75 characters (Google shows about 60); the home page 64. |
| Descriptions | On every page, all different. Home 167 characters (cut off in results); Terms only 38. |
| Canonical link | **None on any page.** |
| Robots | **Every page has `<meta name="robots" content="noindex">` typed into it** (home page and `Page.astro`, `Base.astro` pages). Left as it is, Google would drop the whole site even after go-live. The middleware already sends `X-Robots-Tag: noindex` on every name except surronking.com/www, which is the right way to keep stage and new.surronking.com out. |
| Share tags | Home page only (with `share.jpg`). Bike pages have none. |
| Structured data | **None.** |
| `/robots.txt`, `/sitemap.xml` | **Both 404.** |
| 404 | A made-up address answers 404 with our own page. |
| Pictures | Every picture has alt text (the Compare thumbnails have an empty one on purpose: the bike name is the link text next to them). |

## Plan (one step at a time, owner's OK after each)

1. This look. 
2. Titles, descriptions, canonical links; the typed-in noindex replaced by the per-name header.
3. `/sitemap.xml` and `/robots.txt`, generated from the data.
4. Product structured data on each bike page and Organization data on the home page (Google's
   current docs first).
5. Share cards for each bike.
6. Accounts: Search Console and Bing on the business Gmail, verified by a DNS TXT record (owner's yes
   before any Cloudflare change). Sitemap submission and indexing requests wait for go-live.

## Steps 2 to 5 (owner's OK, 2026-12-08)

Google's current docs, read the same day (merchant listing, product snippet, shipping and return
policy, organization, FAQ, breadcrumb):

- Availability: `MadeToOrder` is the honest value (we never say in stock). The page read as a
  summary didn't list it among Google's accepted values: check in the Rich Results Test, and if
  Google rejects it, ask the owner before using another value.
- Delivery time: Google only takes "handling" plus "transit" days; we only know the total (6 to 8
  weeks from the order), so it is left out rather than split by guesswork.
- Return policy: on the shop (`OnlineStore`) and on each offer; 7 days, by mail, the buyer pays
  return shipping (`ReturnFeesCustomerResponsibility`, no amount needed).
- FAQ rich results: Google stopped showing them (May 2026). The owner asked for the markup; it is
  harmless and other engines and AI search can still read it.
- Breadcrumbs: Home, then the page; the last item without a link is allowed.

What was built (all in `src/lib/seo.ts`, from the data files; tests in `tests/seo.test.ts`):

- **Titles and descriptions** for every public page in one list (`publicPages`): titles 60
  characters or fewer, descriptions 70 to 160, all different. Bikes: "2026 Surron Hyper Bee: Price and
  Specs | Surron King".
- **No typed noindex tag.** Stage and new.surronking.com stay hidden by the `X-Robots-Tag` header.
  Private pages (order, 404, temporary checkout, style guide) keep `noindex, nofollow` and get no
  canonical link or share card.
- **Canonical link** on every public page, from `SITE_URL` and without the query.
- **Share cards** on every public page: each bike its own 1200x630 card (`share-cards.mjs` writes
  `public/share/<slug>.jpg`), other pages the Ultra Bee's. The old `public/share.jpg` is no longer
  used (left in place).
- **Structured data:** `OnlineStore` and `WebSite` on the home page, `Product` (price, made to
  order, free shipping to the 48 states and DC, return policy) and breadcrumbs on each bike page,
  `FAQPage` on Help, breadcrumbs on the text pages.
- **`/robots.txt` and `/sitemap.xml`**, made at build time and always naming
  https://surronking.com. Each sitemap date is the newest commit touching the page or the data it
  shows. To make them at build time, the middleware now skips prerendered files and reads its
  settings on the first request.

Checked on stage with `crawl.mjs`: 13 public pages, each with one h1, its own title and
description, a canonical link, a share card and structured data; robots.txt and sitemap.xml
answer; private pages carry noindex; a made-up address answers 404. Nothing published.

## Step 6: Search Console and Bing (started 2026-12-09)

- Search Console: Domain property `surronking.com`, created by the owner on the business Gmail.
- 2026-12-09, with the owner's yes for this exact value: `add-txt.mjs` added one TXT record at the
  root, `"google-site-verification=A9S9IPeupEGymjLS65cpjPVzxrCNDi7QUABKqEK-4Ns"` (TTL auto). The SPF
  record and every other record were left alone. Google's and Cloudflare's public resolvers both
  returned it right away. Keep this record: removing it un-verifies the domain.
- The sitemap is submitted only at go-live (Module 12).
- 2026-12-09: the owner verified the Search Console Domain property, then added the site to Bing
  Webmaster Tools by importing it from Search Console. Both are on the business Gmail. **Step 6 done.**

## Left for go-live and after

- **Go-live (Module 12):** in Search Console and Bing, submit `https://surronking.com/sitemap.xml`;
  use URL inspection on the home page and each bike page and request indexing.
- ~~Rich Results Test~~ done 2026-12-09 (below). Run it again by URL after go-live.
- **Weekly look** (handbook prompt) once Search Console has data.
- **Guides** (handbook "Content that earns visits"): only with facts from sources read and the
  owner's say.
- 2026-12-09: **No Google Analytics** (owner): visits are counted by the site itself in Module 11,
  so the Privacy page's "no analytics or trackers" stays true.
- 2026-12-09: the Rich Results Test now asks for a signed-in Google account before testing pasted
  code ("Something went wrong. Log in and try again" in a headless browser), so the owner runs
  it on the Hyper Bee page's structured data.

## Rich Results Test result and changes (owner, 2026-12-09)

The owner pasted the Hyper Bee page's structured data into Google's Rich Results Test: valid, no
errors, three optional warnings. Owner's decisions:

1. Google doesn't accept `MadeToOrder`: every bike now says `BackOrder` (never `InStock`).
   Google's list (merchant listing docs, read 2026-12-09): BackOrder, Discontinued, InStock,
   InStoreOnly, LimitedAvailability, OnlineOnly, OutOfStock, PreOrder, PreSale, SoldOut.
2. Delivery time added to `shippingDetails`, from `delivery.minWeeks`/`maxWeeks`: 42 to 56 days.
   Google takes it as handling plus transit, which it adds up, and has no field for a total. We
   only know the total, so all of it is `handlingTime` (42 to 56 days) and `transitTime` is 0: the
   sum is exactly our 6 to 8 weeks. If the supplier ever gives the two parts, split it.
3. No `aggregateRating` or `review` (optional for Google): we have no reviews yet. A test fails if
   either appears.

