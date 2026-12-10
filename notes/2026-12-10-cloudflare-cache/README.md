# Module 13 item 4: Cloudflare caching rules, written only (2026-12-10)

Handbook: let Cloudflare keep copies of pictures, styles and scripts; never of team pages, the
cart, order pages or anything under /api. **Nothing was changed at Cloudflare.** The rules below
are for the owner's yes, best on go-live day (see "When").

## What was checked (read-only)

**Cloudflare today** (`read-cache.mjs`, GET requests only):
- Free plan, zone active. No cache rules yet (no `http_request_cache_settings` ruleset), no old
  Page Rules.
- Zone settings: Caching level "aggressive" (the standard), Browser Cache TTL 4 hours,
  Development Mode off, Always Online off.
- `surronking.com` and `www` are **not proxied** (they point straight at GitHub Pages, the old
  site), so Cloudflare caches nothing for them today. Only `new.surronking.com` (the tunnel,
  behind Cloudflare Access) goes through Cloudflare. The rules take effect for the real address
  when `surronking.com` moves to the tunnel at go-live.

**What our server sends** (GETs to the live copy on this PC):

| Address | Cache-Control from our server | Cloudflare by default |
| --- | --- | --- |
| Pages (`/`, `/bikes/...`, `/help` ...) | none | never cached (Cloudflare does not cache HTML by default) |
| `/team/...`, `/order/...`, `/checkout`, `/contact`, `/healthz`, `/api/visit` | `no-store` | never cached |
| `/_astro/...` (styles, scripts, fonts; the name changes with each build) | `public, max-age=31536000, immutable` | cached for a year: right, a new build gets new names |
| `/photos/...`, `/share...`, `/favicon.svg` | `public, max-age=0` | **not cached** (max-age=0 means "ask again every time") |
| `/robots.txt`, `/sitemap.xml`, `/llms.txt` | `public, max-age=0` | not cached: fine, changes show at once |

So today pictures are fetched from this PC for every visitor. That is what the rules fix.

**Cloudflare's docs** (read 2026-12-10: cache-rules, cache-rules/settings,
concepts/default-cache-behavior, cache-rules/create-api on developers.cloudflare.com): Free plan
allows 10 cache rules; cache rules only work on proxied names; settings "Cache eligibility"
(Bypass cache / Eligible for cache), "Edge TTL" (how long Cloudflare keeps it) and "Browser TTL"
(how long the visitor's browser keeps it).

## The rules (3 of the 10 allowed)

Dashboard: surronking.com → Caching → Cache Rules → Create rule → "Edit expression", paste the
expression, then the settings shown. The three rules do not overlap (each address matches at
most one), so their order does not matter.

### Rule 1: "Never cache private pages"

```
(http.host in {"surronking.com" "www.surronking.com" "new.surronking.com"} and (http.request.uri.path eq "/team" or starts_with(http.request.uri.path, "/team/") or starts_with(http.request.uri.path, "/api/") or starts_with(http.request.uri.path, "/order/") or http.request.uri.path in {"/checkout" "/contact" "/healthz"}))
```

- Cache eligibility: **Bypass cache**

Team pages, order pages (they carry the buyer's private key in the address), the checkout
fallback (there is no cart), the contact form, the health answer and everything under `/api`
(checkout, Stripe's webhook, visit counts). Our server already says `no-store` on all of them;
this rule is the second lock, so a future mistake in a header can never put a private page in
Cloudflare's copies.

### Rule 2: "Build files: keep as the site says (a year)"

```
(http.host in {"surronking.com" "www.surronking.com" "new.surronking.com"} and starts_with(http.request.uri.path, "/_astro/"))
```

- Cache eligibility: **Eligible for cache**
- Edge TTL: **Use cache-control header if present, use default Cloudflare caching behavior if not**
- Browser TTL: **Respect origin**

Styles, scripts and fonts. Cloudflare would mostly do this anyway; the rule makes it certain
and keeps the zone's 4-hour Browser Cache TTL from shortening the year our server asks for.

### Rule 3: "Photos and icons: keep 1 day at Cloudflare"

```
(http.host in {"surronking.com" "www.surronking.com" "new.surronking.com"} and (starts_with(http.request.uri.path, "/photos/") or starts_with(http.request.uri.path, "/share") or http.request.uri.path eq "/favicon.svg"))
```

- Cache eligibility: **Eligible for cache**
- Edge TTL: **Ignore cache-control header and use this TTL** → **1 day**
- Browser TTL: **Respect origin**

Cloudflare keeps each photo for a day and answers visitors from its copy; browsers still ask
each time, but Cloudflare answers them (usually "not changed", a few bytes) without asking this
PC. A changed photo with the same name shows within a day, or at once after a purge (below).

**Not cached on purpose:** pages (HTML). Never turn on "Cache Everything" or a rule that makes
pages eligible: prices, colours and order status must always come fresh from the server.

### The same rules for the API (for Claude, after the owner's yes)

One call creates the zone's cache-rules ruleset with all three: `PUT
/client/v4/zones/{zone_id}/rulesets/phases/http_request_cache_settings/entrypoint` with

```json
{
  "rules": [
    { "description": "Never cache private pages", "expression": "<rule 1 expression>",
      "action": "set_cache_settings", "action_parameters": { "cache": false } },
    { "description": "Build files: keep as the site says (a year)", "expression": "<rule 2 expression>",
      "action": "set_cache_settings", "action_parameters": { "cache": true,
        "edge_ttl": { "mode": "respect_origin" }, "browser_ttl": { "mode": "respect_origin" } } },
    { "description": "Photos and icons: keep 1 day at Cloudflare", "expression": "<rule 3 expression>",
      "action": "set_cache_settings", "action_parameters": { "cache": true,
        "edge_ttl": { "mode": "override_origin", "default": 86400 }, "browser_ttl": { "mode": "respect_origin" } } }
  ]
}
```

Check the current API docs on the day (handbook rule 6): the docs read today show
`edge_ttl.mode` values `bypass_by_default`, `respect_origin`, `override_origin` but no
`override_origin` example with its number field (`default` above). Read the rules back after
creating them (`read-cache.mjs`).

## When

On go-live day, together with moving `surronking.com` to the tunnel (part B of Module 12):
before that they only touch `new.surronking.com`, which is behind the Access login. Creating
them earlier is harmless but checks nothing.

## How to check afterwards

Open the site, open the browser's developer tools → Network, reload twice:
- a photo and a `/_astro/` file show the header `cf-cache-status: HIT` the second time;
- a page, `/team/login` and an order page show `cf-cache-status: DYNAMIC` or `BYPASS`, never `HIT`.
(From a terminal this works only for `surronking.com` after go-live: `new.surronking.com` sends
everything without a login to the Access login page.)

## After a release

- `/_astro/` needs nothing: a new build gets new names.
- A photo **replaced under the same name** shows the old one for up to a day. Either give the new
  photo a new name (as with `-v2` files so far; preferred) or purge that address: Caching →
  Configuration → Purge Cache → Custom Purge → the photo's full address (a change at Cloudflare,
  so the owner's yes).
- Never "Purge Everything" as a habit: harmless, but every visitor then fetches from this PC
  again until the copies are back.
