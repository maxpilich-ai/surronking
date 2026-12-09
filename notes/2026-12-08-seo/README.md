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
