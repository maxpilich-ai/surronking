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
