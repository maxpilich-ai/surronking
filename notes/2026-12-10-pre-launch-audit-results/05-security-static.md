# Audit item 5, security: static part (2026-12-10)

Read-only review of code, settings, git history, packages, folder permissions and the newest
live server log. Nothing was edited, built, started or requested. No secret, hash, token or
customer email was printed.

Confidence: **confirmed** = read in the code or seen in command output; **suspected** = likely
from reading, needs the dynamic test listed at the end.

## Summary

No high-severity hole found. Login checks, sessions, the webhook, prices, SQL and secrets are
well built. The main risks are about availability (login and form endpoints can be made to use
lots of CPU or memory) and about what the site account can do to backups if the site were ever
taken over.

| # | Severity | Finding | Confidence |
|---|----------|---------|------------|
| 1 | medium | The site account can change and delete every backup and the off-PC copy | confirmed |
| 2 | medium | Login: parallel requests get past the 5-tries pause; each try uses about 128 MiB of scrypt memory (CPU and memory DoS) | confirmed by reading; size of effect suspected |
| 3 | low-medium | `/checkout` (temporary page) reads any size of form with no limit | confirmed by reading; memory effect suspected |
| 4 | low | `/bikes/<slug>?checkout=valueOf` (or `hasOwnProperty`) probably answers 500 | suspected |
| 5 | low | Rate limits are per IP address in memory: IPv6 visitors get a new limit for each address; reset on restart | confirmed |
| 6 | low | Anyone can lock the team login for 15 minutes by typing a team email wrong 5 times | confirmed (by design) |
| 7 | low | Security headers: no HSTS, CSP has no `default-src`/`connect-src`/`img-src`; static files and prerendered files get no security headers | confirmed |
| 8 | low | `npm audit`: 5 moderate (css-what through svgo through astro); build-time only | confirmed |
| 9 | info | Git commit author email (owner's own address) is in all 183 commits, pushed to GitHub | confirmed |
| 10 | info | Funnel counts can be inflated by scripts (`/api/visit`, `press-buy` counted before the checkout limit) | confirmed |
| 11 | info | Mail log mode prints recipient and first 300 characters of each email to the server log (stage/dev only; live is `MAIL_MODE=send`) | confirmed |
| 12 | info | Live `ALLOWED_HOSTS` includes `localhost`, `127.0.0.1` and `new.surronking.com` | confirmed |

## Findings

### 1. Medium: the site account can destroy the backups (confirmed)

`icacls`: `NT AUTHORITY\Authenticated Users:(M)` (Modify) is inherited on `C:\SiteData`,
`C:\SiteData\surronking`, `\live`, `\backups`, `\offsite-copy` and `\stage`. `surronking-site`
is an authenticated user, so it can read, change and delete all of them. Local accounts: only
`Max` and `surronking-site` are enabled, so "any local user can read customer data" means only
these two today. That part is low risk on a single-owner PC.

The real risk: the live service runs as `surronking-site` and also runs the nightly backup and
the off-PC copy (`tools/jobs.ts`). If the internet-facing site were ever taken over (a bug in a
dependency, for example), the attacker could delete or encrypt the live database, every backup,
and the off-PC copy; Google Drive for desktop would sync the deletion (Drive's trash keeps 30
days, which is the only safety net).

Good: `C:\Projects` has `surronking-site: DENY (DE,WD,AD,WEA,DC,WA)` (OI)(CI), so the site
account cannot change the code. The Cloudflare key is not copied to the site account
(`scripts/windows/setup-site-user.ps1:39` copies only `SK_MATON_KEY`, `SK_STRIPE_SECRET_KEY`,
`SK_STRIPE_WEBHOOK_SECRET`).

Suggested fix (owner's choice): remove the inherited Authenticated Users entry on
`C:\SiteData\surronking` and grant only `Max` (Full) and `surronking-site` (Modify on `live`;
on `backups` and `offsite-copy` "create files and write data" but not delete/overwrite, or
Modify only on a staging subfolder). Simplest stronger option: let a task running as `Max` (not
the site account) make the off-PC copy, so the site account can't reach it at all. Turn on
Google Drive version history checks once a month.

### 2. Medium: login lockout race and scrypt cost (confirmed by reading)

`src/lib/auth.ts:374-375` checks the pause (`lockMinutes`) before the slow scrypt step
(`:380`/`:384`); the failure is only written at `:387`, after scrypt finishes. Requests sent at
the same moment all pass the check before any of them is counted, so a burst of N parallel
guesses gets N tries, not 5, every 15 minutes. With a 12+ character password this is not a
practical way to guess it, but the pause is weaker than it reads.

Each scrypt call uses N=2^17, r=8: about 128 MiB and a noticeable CPU slice
(`auth.ts:233`). Node runs 4 at once (libuv thread pool), others wait in a queue. Anyone can
POST to `/team/login` with a new email and a new IP each time (no account needed: the dummy hash
path does the same work, `:383-384`) and keep the PC's CPU busy and add about 512 MiB memory
use, slowing the whole shop.

Fix: (a) record the try (or a "pending" row) before scrypt, or keep an in-memory
"tries in progress" counter per email and per visitor and refuse while one is running;
(b) a global cap on scrypt calls at once (e.g. 2) with a fast "try again" answer beyond it;
(c) at go-live, a Cloudflare rate-limiting rule on `/team/login` POST (free plan has one rule).

### 3. Low-medium: `/checkout` reads an unlimited body (confirmed by reading)

`src/pages/checkout.astro:17-18` calls `Astro.request.formData()` with no content-type or
`Content-Length` check, unlike `/api/checkout` (2000 bytes), `/contact` (20000),
`/team/login` (4096) and the team order page (8192). The page is reachable on every copy, keys
or not. A large POST (Cloudflare allows up to 100 MB per request on the free plan) is read into
memory; several at once could push the server out of memory. Whether Astro 7 or the Node
adapter caps request bodies by default is unconfirmed (suspected: no cap).

Fix: add the same type/length check as `/api/checkout`, or delete `/checkout` once Stripe keys
are in (it is marked TEMPORARY).

### 4. Low: prototype key in `?checkout=` (suspected)

`src/pages/bikes/[slug].astro:27-31` looks up `checkoutProblems[searchParams.get('checkout')]` on
a plain object. `?checkout=constructor`, `toString`, `valueOf`, `hasOwnProperty` return
inherited functions, which line 142 then renders. Probably harmless text or a 500 error (Astro
may call the function with no `this`, which throws for `valueOf`/`hasOwnProperty`). No HTML
injection is possible (the values are built-in functions, not visitor text). Fix:
`Object.hasOwn(checkoutProblems, v) ? checkoutProblems[v] : undefined`, or a `Map`.

### 5. Low: rate limits per address, in memory (confirmed)

`createRateLimiter` (`src/lib/contact.ts:75-89`) keys by `locals.visitorIp`: contact 5/hour,
checkout 10/hour (`checkout.ts:129`), visit reports 300/hour (`api/visit.ts:84`). Through
Cloudflare `CF-Connecting-IP` is the full IPv6 address, and one IPv6 home line has billions, so
an attacker can rotate freely. Limits reset when the server restarts. Effects: contact spam to
the owner's mailbox (each passes field checks), many "started" orders and Stripe sessions
(`startOrder` runs before Stripe, `checkout.ts:194`), visit-count inflation. Memory stays small
(the map is pruned past 1000 keys, `contact.ts:86`).

Fix: key IPv6 addresses by their /64 prefix; add a site-wide hourly cap on contact messages and
checkouts; at go-live consider a Cloudflare rate-limit rule on `/contact` and `/api/checkout`.

### 6. Low: lockout can be used against the owner (confirmed, by design)

`lockMinutes` pauses by email too (`auth.ts:359`), so anyone who knows a team email can keep the
team locked out with 5 wrong tries every 15 minutes. Recovery: `npm run team-account` does not
clear the pause (failures are per email). Simplest: accept it, write down "wait 15 minutes" in
the team notes, and keep team emails private (they are not on the site). Stronger: let
`npm run team-account` also delete that email's `login_failures` rows.

### 7. Low: security headers (confirmed)

`src/lib/request-guard.ts:177-183`: CSP is
`script-src 'self'; script-src-attr 'none'; frame-ancestors 'none'; base-uri 'self'; object-src 'none'; form-action 'self' https://checkout.stripe.com`.
Scripts are well locked down. Missing: `default-src`, `connect-src 'self'`, `img-src`,
`style-src` (style injection would be possible if an HTML injection were ever found; none was);
`Strict-Transport-Security` (set it at Cloudflare at go-live: SSL/TLS > Edge Certificates >
HSTS, or in the header list); `Permissions-Policy`. Files in `dist/client` (photos, `/_astro/*.js`,
`favicon.svg`) and prerendered `robots.txt`, `sitemap.xml`, `llms.txt` skip the middleware
(`middleware.ts:17`), so they get no security headers and no Host check. Low risk: they are our
own static files.

Note: `form-action` covers the 303 redirect to `checkout.stripe.com`; good.

### 8. Low: npm audit (confirmed)

`npm audit --omit=dev` and `npm audit` both: 5 moderate, all from `css-what` (GHSA-4x64-245j-54h4,
GHSA-2xp8-p559-r942, GHSA-9j36-46c5-8qff) via `css-select` → `svgo` → `astro` →
`@astrojs/node`. svgo runs on our own SVG files at build time; no visitor input reaches it.
The suggested `npm audit fix --force` would downgrade to astro 5.15.9: do not run it. Watch for an
astro release that updates svgo.

### 9. Info: author email in git history (confirmed)

The owner's Cloudflare login email (not the business Gmail) appears 106 times, only as
author/committer of commits (no file contents). The repo is on GitHub
(`github.com/maxpilich-ai/surronking`); if it is public, that address is visible. Fix only if the
owner minds: GitHub's "keep my email private" + `git config user.email <id>+<user>@users.noreply.github.com`
for future commits (history is never rewritten, per CLAUDE.md).

### 10. Info: funnel counts can be faked (confirmed)

`/api/visit` accepts `text/plain` JSON from any non-browser client (browsers from other sites are
refused by `isCrossSiteSubmission`). Only fixed names are stored (`visits.ts:66-75`, `:175-180`),
so no junk text gets in, but totals can be inflated. `press-buy` is counted before the checkout
limit (`checkout.ts:190`). Accept; the team page already says counts are visits, not people.

### 11. Info: log contents (confirmed)

Newest live log `C:\SiteData\surronking\live\service\logs\server-2026-12-10.txt`: 40 lines,
0 email-like strings, 0 `MAIL` lines, 0 key-like patterns, 0 `key=` order links, 0 stack trace
lines; the values of the 4 secret variables set on this PC appear 0 times in all log files.
By code: in `MAIL_MODE=log` (stage, dev), `mail.ts:174` prints recipient, subject and the first
300 characters of every email (a buyer's address and street on stage test data); in `send` mode
only failures print `MAIL FAILED to <address> | <subject> | <error>` (`mail.ts:227`). The
webhook logs only order numbers (`webhook.ts:64`, `checkout.ts:326`). Fine; consider masking the
address in the failure line (`maskEmail` exists in `src/lib/team.ts`).

### 12. Info: live host list (confirmed)

`.env.live`: `ALLOWED_HOSTS=surronking.com,www.surronking.com,new.surronking.com,localhost,127.0.0.1`,
`HOST=127.0.0.1`, `BEHIND_CLOUDFLARE=1`. `new.surronking.com` is behind Cloudflare Access
(notes/2026-12-06-tunnel). At go-live, `surronking.com` will not be behind Access, so `/team/login`
becomes public (expected; finding 2 then matters). Make sure the Stripe webhook path is not behind
Access. `localhost`/`127.0.0.1` can only be reached from this PC.

## Checked and found sound

- **Team-only addresses.** `isTeamPath` (`auth.ts:431-437`) decodes once, lowercases, turns `\`
  into `/`, folds `//`, strips trailing `/`; exempts only `/team/login`. `/team`, `/team/`,
  `/TEAM`, `//team`, `/%74eam`, `/team%2Forders` are all caught. Every team page checks
  `Astro.locals.account` again (`team/index.astro:12-13`, `funnel`, `health`, `mail`,
  `messages`, `orders/[id].astro:18-19`); `logout.ts` relies on the middleware only (harmless).
  There are no `/api/team` routes. Denied pages get 303 to the login, `no-store`, `noindex`.
- **Sessions.** 32 random bytes, only SHA-256 stored (`auth.ts:395-398`); cookie
  `__Host-team`, `HttpOnly`, `Secure`, `SameSite=Strict`, `Path=/`, 7-day expiry
  (`login.astro:29-31`); new token on every login, so no fixation; logout POST deletes the server
  row (`auth.ts:415-420`); password reset ends all sessions (`:319`). No idle timeout (7 days
  absolute): acceptable.
- **Passwords.** scrypt N=2^17 r=8 p=1, 16-byte salt, `timingSafeEqual`, NFKC; 12 to 256
  characters; same-time answer for unknown emails (dummy hash). Only `npm run team-account`
  makes accounts.
- **Visitor address.** `CF-Connecting-IP` is used only when `BEHIND_CLOUDFLARE=1` AND the
  connection came from 127.0.0.1/::1/::ffff:127.0.0.1 AND it is a valid IP
  (`request-guard.ts:155-160`); `config.ts:98` refuses `BEHIND_CLOUDFLARE=1` on stage/dev. Live
  binds to 127.0.0.1, so outsiders can only arrive through the tunnel, where Cloudflare sets the
  header itself. A spoofed header from outside is ignored. Login stores only a keyed HMAC of the
  address (`auth.ts:277-284`).
- **CSRF.** `isCrossSiteSubmission` (`request-guard.ts:138-149`) refuses every unsafe method
  with `Sec-Fetch-Site` other than `same-origin`/`none`, or a mismatched or `null` Origin; plus
  `SameSite=Strict`. No-header requests (curl, Stripe) pass, as intended.
- **SQL.** All statements use `?` parameters. The three interpolations are constants
  (`auth.ts:355` column from a fixed union and `LOCK.maxFailures`; `db.ts:184` version number;
  `db.ts:257` table name) and `fulfilment.ts` `STEP_TIME[...]` after the step is validated.
- **HTML injection.** Only two `set:html`: JSON-LD with `<` escaped (`seo.ts:180`) and the
  colour picker CSS built from `products.ts` indexes. Everything else is escaped by Astro.
  `mailto:${m.email}` can't become `javascript:`. Tracking URL must be `https:` with no
  user/password (`fulfilment.ts:94`), linked with `rel="noreferrer noopener"`.
- **Email header injection.** `checkMessage` (`mail.ts:119-127`) requires one valid address for
  To and Reply-To (strict regex, no spaces/CRLF), a one-line subject under 200 characters;
  subjects are RFC 2047 encoded; bodies base64. Contact name refuses CR/LF/tab/control
  characters (`contact.ts:65`).
- **Input sizes.** `Content-Length` must be present and small on `/api/checkout` (2000),
  `/api/visit` (2048, re-checked after reading), `/contact` (20000), `/team/login` (4096),
  team order page (8192), webhook (1 MB); a chunked body with no length is refused.
- **Checkout and webhook.** Bike and colour must match `products.ts`; the price comes from
  `products.ts`, never the form (`orders.ts:227`). Webhook: Stripe signature via
  `constructEvent` (5-minute tolerance against replays); order must match both
  `client_reference_id` and the stored session id; `payment_status === 'paid'`; amount and
  currency must equal the stored order (`checkout.ts:325`); `markPaid` only changes a `started`
  order, so a repeated event sends no second email. Live and test keys use different variable
  names and wrong-kind keys are refused (`stripe-keys.ts`).
- **Order page.** 24 random bytes key, SHA-256 stored, `timingSafeEqual`; any miss is a plain
  404 (`order/[id].astro:306`); `no-store` and `Referrer-Policy: no-referrer`. Order numbers have
  about 49 bits; the small timing difference between "no such order" and "wrong key" only reveals
  that a random-looking number exists, which gives nothing without the key.
- **Open redirects.** None found: redirects go to fixed paths, an `encodeURIComponent` bike slug,
  or the URL Stripe returned. The login has no `next=` parameter.
- **Errors.** `/healthz` gives only "database unavailable"; Stripe/mail errors go to the log,
  visitors see fixed text.
- **Browser files.** `dist-stage/client/_astro`: two scripts (contact form, visit report, 1.5 KB
  total), no source maps; no key, SQL, data path, Maton or Gmail text in any shipped file.
- **Secrets.** `npm run secrets`: 210 files, 3 settings files, compared against 5 secret
  variables: "No secrets found". Git history, all 183 commits, all branches: 0 matches for
  `sk_live_`/`sk_test_`/`rk_*`/`whsec_`/`pk_live_`/AWS/Google/GitHub/Slack key shapes, private
  keys, `Bearer` tokens, scrypt hashes; 0 matches for the actual values of
  `SK_STRIPE_TEST_SECRET_KEY`, `SK_STRIPE_TEST_WEBHOOK_SECRET`, `SK_MATON_KEY`,
  `CLOUDFLARE_API_KEY`, `CLOUDFLARE_ACCOUNT_ID`. 107 lines contain `buy.stripe.com/...`
  Payment Links (old site, `legacy/` and `legacy-live`): these are public by nature, not secrets.
  No `.env.live/.stage/.dev`, `.db` or backup file was ever committed. `.env.*` files hold only
  allowed settings.

## Dynamic tests for the lead (stage, http://127.0.0.1:8081)

Run on stage only, with stage data. Expected result in brackets.

```sh
S=http://127.0.0.1:8081

# A. Team paths without a login: all 303 to /team/login (or 404), never 200 with team content
for p in /team /team/ /TEAM /Team/Orders //team /team// '/%74eam' '/team%2Fmail' '/team%2fmail' \
         '/team%252Fmail' '/team/./mail' '/team/x/../mail' '/team%5Cmail' '/team/orders/SK-X' \
         '/team/funnel?days=28' '/team/login/../mail' '/api/team' '/team/logout'; do
  printf '%-28s ' "$p"; curl -s -o /dev/null -w '%{http_code} %{redirect_url}\n' --path-as-is "$S$p"; done
curl -s -o /dev/null -w '%{http_code}\n' -X POST --path-as-is "$S/team/logout"         # [303 to login]

# B. Session cookie flags after a stage login (needs a stage team account: npm run team-account on stage)
curl -s -i -X POST "$S/team/login" --data-urlencode email=<stage-team-email> --data-urlencode password=<pw> \
  | grep -i '^set-cookie' | sed -E 's/=[^;]+;/=<hidden>;/'     # [__Host-team; Path=/; Expires; HttpOnly; Secure; SameSite=Strict]
# Logout then reuse the old cookie: [303 to login]

# C. Lockout race (finding 2): 12 wrong tries at once for one email
for i in $(seq 12); do curl -s -o /dev/null -w '%{http_code}\n' -X POST "$S/team/login" \
  --data-urlencode email=race@example.com --data-urlencode password=wrongwrongwrong$i & done; wait
# [if more than 5 answer 401 and fewer than 7 answer 429, the race is confirmed]
# Then one more: [429]. Watch the stage node process memory during the burst (Task Manager).

# D. Spoofed visitor address on stage (BEHIND_CLOUDFLARE=0): 6 wrong tries with changing CF-Connecting-IP
for i in 1 2 3 4 5 6; do curl -s -o /dev/null -w '%{http_code}\n' -X POST "$S/team/login" \
  -H "CF-Connecting-IP: 203.0.113.$i" --data-urlencode email=spoof$i@example.com --data-urlencode password=wrongwrongwrong; done
# [6th answers 429: the header is ignored, all counted as 127.0.0.1]

# E. CSRF
curl -s -o /dev/null -w '%{http_code}\n' -X POST "$S/contact" -H 'Sec-Fetch-Site: cross-site' -d 'name=a&email=a@example.com&message=hello there'   # [403]
curl -s -o /dev/null -w '%{http_code}\n' -X POST "$S/contact" -H 'Origin: https://evil.example' -d 'name=a&email=a@example.com&message=hello there' # [403]
curl -s -o /dev/null -w '%{http_code}\n' -X POST "$S/team/login" -H 'Origin: null' -d 'email=a&password=b'                                       # [403]
curl -s -o /dev/null -w '%{http_code}\n' -X POST "$S/api/checkout" -H 'Sec-Fetch-Site: same-site' -d 'bike=x&colour=y'                          # [403]

# F. Unlimited body on /checkout (finding 3): 50 MB form
head -c 50000000 /dev/zero | tr '\0' 'a' > big.txt
curl -s -o /dev/null -w '%{http_code} %{time_total}\n' -X POST "$S/checkout" -H 'Content-Type: application/x-www-form-urlencoded' --data-binary @big.txt
# [suspected 200 after reading it all; expected after a fix: 400/413 at once]. Compare:
curl -s -o /dev/null -w '%{http_code}\n' -X POST "$S/api/checkout" -H 'Content-Type: application/x-www-form-urlencoded' --data-binary @big.txt  # [400]
curl -s -o /dev/null -w '%{http_code}\n' -X POST "$S/contact" -H 'Content-Type: application/x-www-form-urlencoded' --data-binary @big.txt       # [413 or form error]
rm big.txt

# G. Prototype keys (finding 4)  [suspected 500 for valueOf/hasOwnProperty; any 500 is a bug]
for v in constructor toString valueOf hasOwnProperty __proto__; do
  curl -s -o /dev/null -w "$v %{http_code}\n" "$S/bikes/<a-real-slug>?checkout=$v"; done

# H. Open redirect via path normalisation  [no Location starting with // or http to another site]
for p in '//evil.example/' '//evil.example' '/%2F%2Fevil.example/' '/\evil.example/' '/bikes//evil.example/'; do
  curl -s -o /dev/null -w "%{http_code} %{redirect_url}\n" --path-as-is "$S$p"; done

# I. Order page  [all 404 "Not found", same speed]
curl -s -o /dev/null -w '%{http_code} %{time_total}\n' "$S/order/SK-AAAAAAAAAA?key=x"
curl -s -o /dev/null -w '%{http_code} %{time_total}\n' "$S/order/<a-stage-order-id>?key=x"
curl -s -o /dev/null -w '%{http_code}\n' "$S/order/<a-stage-order-id>"

# J. Webhook  [400 "signature did not check out" with test keys set; 503 without]
curl -s -w ' %{http_code}\n' -X POST "$S/api/stripe/webhook" -H 'Stripe-Signature: t=1,v1=00' -d '{"type":"checkout.session.completed"}'
# With the Stripe CLI (test mode): stripe trigger checkout.session.completed, then resend the same event
# from the Dashboard: [second answer "already handled", one email only in the stage log]

# K. Host header  [421 for any unknown name, also on /healthz]
curl -s -o /dev/null -w '%{http_code}\n' -H 'Host: evil.example' "$S/"
curl -s -o /dev/null -w '%{http_code}\n' -H 'Host: surronking.com' "$S/team/login"   # [421 on stage]

# L. Headers on a page, a static file and a prerendered file  [CSP etc. on the page; note what the others lack]
curl -s -I "$S/" | grep -iE 'content-security|x-frame|x-content|referrer|strict-transport'
curl -s -I "$S/favicon.svg" | grep -iE 'content-security|x-content'
curl -s -I "$S/robots.txt" | grep -iE 'content-security|x-content'

# M. Visit endpoint  [204 always; then check /team/funnel: only fixed names, never "evil"]
curl -s -o /dev/null -w '%{http_code}\n' -X POST "$S/api/visit" -H 'Content-Type: text/plain' \
  -d '{"type":"view","page":"/evil<script>","referrer":"https://evil.example/"}'
curl -s -o /dev/null -w '%{http_code}\n' -X POST "$S/api/visit" -H 'Content-Type: application/json' -d '{"type":"event","page":"/","name":"paid"}'  # [204, not counted]

# N. Contact header injection  [form error for the name; no extra header in the stage log's MAIL line]
curl -s -X POST "$S/contact" --data-urlencode $'name=Bob\r\nBcc: x@example.com' \
  --data-urlencode email=a@example.com --data-urlencode 'message=hello there friend' | grep -o 'characters we cannot use'
curl -s -X POST "$S/contact" --data-urlencode name=Bob --data-urlencode $'email=a@example.com\r\nBcc: x@example.com' \
  --data-urlencode 'message=hello there friend' | grep -o 'one valid email address'
```

## Commands used (all read-only)

`npm run secrets`; `git log -p --all | grep -Ec <pattern>` per key shape; a loop comparing each
secret-looking environment variable's value with the full history using `grep -cF` (counts
only); `git log --all --diff-filter=A --name-only`; `npm audit --omit=dev`; `npm audit`;
`icacls` on the 8 folders; `Get-LocalUser`; `grep -c` counts on the newest service log.
