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
