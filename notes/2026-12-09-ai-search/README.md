# Module 10: AI search (started 2026-12-09)

Handbook Module 10. The site is not public until go-live: build now, check crawler traffic after.

## Step 1: which crawlers exist (official docs, read 2026-12-09)

| Company | Search (index, so pages get cited) | Fetch for a person | Training |
| --- | --- | --- | --- |
| OpenAI | `OAI-SearchBot` | `ChatGPT-User` (robots.txt "may not apply") | `GPTBot` |
| Anthropic | `Claude-SearchBot` | `Claude-User` | `ClaudeBot` |
| Perplexity | `PerplexityBot` | `Perplexity-User` (generally ignores robots.txt) | none listed |
| Google | `Googlebot` (all of Search, including AI Overviews and AI Mode) | `Google-Agent` and others (generally ignore robots.txt) | `Google-Extended` (a robots.txt token only: Gemini training and grounding outside Search) |
| Common Crawl | | | `CCBot` (open web archive, widely used for training) |
| Microsoft | `Bingbot` (Copilot searches Bing's index) | | Bing's page didn't load: not confirmed |

Sources: developers.openai.com/api/docs/bots; support.claude.com article 8896518;
docs.perplexity.ai/guides/bots; developers.google.com crawling docs (common crawlers,
user-triggered fetchers, Google-Extended); commoncrawl.org/ccbot.

- `Google-Extended` does not affect Google Search or AI Overviews; those are controlled only by a
  Search Console setting. No robots.txt token keeps a site in Search but out of AI Overviews.
- Fetchers acting for a person may ignore robots.txt, so robots.txt can't keep them out; only the
  private addresses matter, and those need no robots.txt to stay private.

## Found

- surronking.com today points straight at GitHub Pages (grey cloud, DNS only): Cloudflare sees none
  of its traffic. Cloudflare's bot settings and crawler counts only matter after go-live.

## Step 2: robots.txt and llms.txt (2026-12-09)

- The owner allows the training crawlers too (GPTBot, ClaudeBot, Google-Extended, CCBot).
- `/robots.txt` names every crawler in the table (plus Googlebot and Bingbot) in one group with
  `*`: a crawler that finds its own name follows only that group, so all share the same closed
  addresses (`/api/`, `/order/`, `/checkout`, `/styleguide`). Built by `robotsTxt()` in
  `src/lib/seo.ts`, at build time.
- `/llms.txt` (llmstxt.org): the store in a few sentences (made to order, 6 to 8 weeks, where we
  deliver, prices include tax and shipping, independent seller), then each bike with price, top
  speed, range, weight and colours, then the useful pages with their descriptions. All from the
  data files (`llmsTxt()`), made at build time.
- Checked through the dev server: all three files answer. Tests in `tests/seo.test.ts`.

## Step 3: the site read as plain text (2026-12-09)

`as-text.mjs` fetched every sitemap page of the stage copy plus `/llms.txt` as plain text (no
scripts, no images). Answering as a shopping assistant from that text only:

| Question | Answer, with the sentence used |
| --- | --- |
| What does it sell, where? | "Surron King sells 2026 Surron electric bikes online in the United States: Hyper Bee, Light Bee X, Light Bee X2 and Ultra Bee X HP." / "We ship to the lower 48 US states and Washington DC only." |
| Light Bee X: price, colours, delivery? | "$4,500 Tax and shipping included" / "Colour White Black Green Purple" / "Delivery takes 6 to 8 weeks from your order." |
| Arrives damaged? | "If your bike arrives damaged in shipping, send us photos or a video within 7 days of delivery and we'll send the matching replacement parts free of charge." |
| Warranty? | "12-month limited warranty on the main parts: the motor, controller, display, battery, frame and swing arm." |
| Authorized dealer? | "Surron King is an independent seller, not a Surron dealer." |

No two pages disagreed: every price, spec, colour, delivery time and policy is the same wherever it
appears. Questions the text could not answer (to-do list for the owner):

1. When the 12 months of warranty start (delivery or order). Wear parts say "from delivery"; main
   parts don't.
2. Whether the bikes are street legal. Only the Terms say "Our bikes are intended for off-road
   use"; bike pages say nothing.
3. Charging time of the Light Bee X and X2 ("Not given": no official figure).
4. How fresh the prices are: no "prices checked on" date (handbook suggestion).
5. `/llms.txt` says "Payment is by card", a claim no page makes (Stripe Checkout may also offer
   other ways to pay). Pages say only "Pay on Stripe's secure checkout."

## Owner's answers to the to-do list (2026-12-09)

1. Warranty: 12 months **from delivery**. `warranty.text` now says "12-month limited warranty on
   the main parts, counted from delivery: ...".
2. Every bike page says "Intended for off-road use." (`offRoad` in `policies.ts`, under the price).
3. Charging time: left as "Not given".
4. No "prices checked on" date.
5. `/llms.txt` now says "You pay on Stripe's secure checkout."

## Module 10 done (2026-12-09), except the go-live items

**At go-live:** in Cloudflare (Security, Settings, "Bot traffic"), set the AI crawler and agent
access policies for Search and Agents to Allow, and check Bot Fight Mode doesn't turn crawlers away;
then write `scripts/crawler-check.mjs` (read-only, Cloudflare analytics by crawler name and answer
code) and run it after a week. Counting visits that come from assistants belongs to Module 11. The
"How did you hear about us?" question is skipped for now (owner).
