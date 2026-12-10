# Pre-launch audit: email delivery, DNS snapshot, accounts (2026-12-10)

Read-only. Nothing was changed at Cloudflare, Stripe, Maton or Google. Commands used:

- `node notes/2026-12-10-pre-launch-audit-results/dns-check.mjs`: public DNS over HTTPS
  (cloudflare-dns.com and dns.google, both gave the same answers); no keys.
- `node scripts/cf.mjs check` and `node scripts/cf.mjs dns`: the read-only Cloudflare script.
- Code read: `src/lib/mail.ts`, `src/lib/checkout.ts`, `src/lib/fulfilment.ts`, `src/lib/contact.ts`.
- Cloudflare docs read 2026-12-10:
  https://developers.cloudflare.com/email-routing/setup/email-routing-dns-records/ ,
  https://developers.cloudflare.com/email-routing/postmaster/ ,
  https://developers.cloudflare.com/dmarc-management/enable/

Tunnel IDs and verification tokens are cut to their first 8 characters below.

---

## A. Email delivery

### What public DNS shows for surronking.com

| Record | Found | Verdict |
|---|---|---|
| MX `surronking.com` | `route2.mx.cloudflare.net` (10), `route3` (21), `route1` (50) | Right: Cloudflare Email Routing receives hello@ |
| SPF (TXT `surronking.com`) | `v=spf1 include:_spf.mx.cloudflare.net ~all` (one SPF record only, good) | Right, as Cloudflare's docs give it |
| DKIM `cf2024-1._domainkey` | `v=DKIM1; h=sha256; k=rsa; p=MIIB...` (2048-bit key) | Right: the selector Cloudflare's docs name for Email Routing |
| DKIM `cf2023-1`, `cf2025-1`, `google._domainkey` | none | Expected: not used (Google signs our mail as gmail.com, not as surronking.com) |
| DMARC `_dmarc.surronking.com` | **none** | Missing. Recommended below |
| Other TXT | `google-site-verification=A9S9IPeu...` | Search Console: never delete |
| NS | `addilyn` / `joaquin.ns.cloudflare.com` | Cloudflare |
| For comparison: `gmail.com` | SPF `v=spf1 redirect=_spf.google.com`; DMARC `v=DMARC1; p=none; sp=quarantine; ...` | Google's own |

### Which records matter, in plain words

There are two separate mail paths, and they use different records.

1. **Mail the site sends** (order confirmation, shipping and delivered notices, owner notices,
   contact-form mail). `sendMail()` hands a finished email to Maton, which hands it to Gmail's API.
   Gmail sends it from Google's servers, From `"Surron King" <business Gmail>`. So the receiving
   mailbox checks **gmail.com's** records, not ours:
   - SPF: the sending server is Google's, which gmail.com's SPF allows. Pass.
   - DKIM: Gmail signs it as `gmail.com`. Pass.
   - DMARC: From is gmail.com and both checks are for gmail.com, so they line up. Pass.
   - surronking.com's SPF, DKIM and DMARC play **no part** here. `hello@surronking.com` is only in
     the Reply-To header, which no authentication check looks at.
2. **Mail people send to hello@surronking.com** (buyers replying to an order email, anyone writing
   to the public address). It reaches Cloudflare through our **MX** records; Cloudflare forwards it
   to the business Gmail. Cloudflare's postmaster page says it rewrites the envelope sender (so SPF
   passes at Gmail) and adds DKIM signatures, and it refuses incoming mail that fails both SPF and
   DKIM. The **SPF** and **DKIM (`cf2024-1`)** records on surronking.com are what makes this
   forwarding work. The owner's test on 2026-12-07 (mail from another account to hello@) arrived in
   the inbox (`notes/2026-12-07-email/`).
3. **DMARC for surronking.com** protects the name: today anyone can send an email with
   `From: ...@surronking.com` and no receiver is told to refuse it. A fake "your order" email from
   our domain is the main risk to buyers. Nothing legitimate sends From surronking.com today, so a
   strict policy costs nothing.

### Would the site's emails land in the inbox?

**Likely inbox**, for these reasons:

- Sent by Gmail itself, fully authenticated as gmail.com (SPF, DKIM, DMARC pass).
- Plain text only: none of the four emails sets `html`, so there are no images, tracking pixels,
  hidden text or link-text tricks. Headers are clean (From, To, Reply-To, Subject, Date, MIME;
  Gmail adds Message-ID). Subjects are plain transactional ones ("Your Surron King order ...",
  "... has shipped", "... was delivered").
- Low volume: a free Gmail account may send a few hundred a day; Gmail's bulk-sender rules start at
  5000 a day.
- Proof so far: the real test send on 2026-12-07 landed in the inbox in 4.2 s, and contact-form
  mail and replies arrived. **Limit of that proof:** every test went to the business Gmail itself.
  No test yet to Outlook/Hotmail, Yahoo or iCloud.

Small risks (none blocks go-live):

| Risk | Where | Weight |
|---|---|---|
| A business name on a free gmail.com address. Filters accept it, but some people trust it less, and Outlook sometimes scores "brand name + free mail" a little | `mail.ts` From | Low |
| Reply-To on another domain than From. Common for shops; a weak spam signal only | `mail.ts` | Low |
| Shipping notice carries a link typed by the team (carrier tracking site). `fulfilment.ts` only accepts `https://` with a real host name; a mistyped or odd domain could look like phishing | `shippedEmail` | Low; type the carrier's real tracking URL |
| Delivered email has no business name or site address at the bottom; order confirmation has the site address but no link to the order page | `deliveredEmail`, `orderEmails` | Not a spam issue; a trust detail the owner could choose to add |
| Contact-form mail carries the visitor's own text; if a spammer fills it, Gmail may move that one to spam (owner-only mail) | `contactEmail` | Low; the trap field and the 5-an-hour limit help |
| Owner's notice subject starts with "CHECK:" in capitals for out-of-area orders | `orderEmails` (owner only) | Very low |

**Suggested check before go-live** (owner's yes needed, it sends real email): one real test
email to an Outlook.com and an iCloud or Yahoo address the owner controls, to see inbox vs
spam there (`npm run mail-check -- --send` sends only to the business mailbox, so this would be a
one-off).

### Recommended DNS records (NOT applied)

**Cloudflare change: needs the owner's yes before anything is created.**

1. **Add DMARC for surronking.com** (recommended):

   | Type | Name | Content | TTL | Proxy |
   |---|---|---|---|---|
   | TXT | `_dmarc` | `v=DMARC1; p=reject; sp=reject; adkim=s; aspf=s` | Auto | - |

   Why `p=reject` straight away: no mail is sent with a surronking.com From address (site mail is
   From the business Gmail; hello@ only receives). Mail forwarded by Email Routing keeps the
   original sender's From, so our DMARC does not touch it. If the owner prefers to watch first:
   start with `v=DMARC1; p=none` and switch on Cloudflare **DMARC Management** (Email, DMARC
   Management, in the dashboard); Cloudflare then adds its own report address (`rua`) to the record
   and shows who sends as surronking.com. After two quiet weeks, change `p=none` to `p=reject`.
   Do not point `rua` at hello@: reports would fill the business Gmail.
2. **SPF at the root:** present and correct. No change. Keep exactly one `v=spf1` record.
3. **DKIM:** present (`cf2024-1`). No change.
4. **If one day the site should send From hello@surronking.com** (for example Cloudflare Email
   Sending, or Gmail "Send mail as"), the SPF and DKIM records must be extended for that sender
   **before** the DMARC `p=reject` record is in place or the change goes live, or that mail will be
   refused.
5. Leftovers, harmless, no action needed: the two `_acme-challenge` TXT records (old certificate
   check, kept on purpose in `notes/2026-12-06-cloudflare-dns/`).

---

## B. DNS snapshot (for go-live)

`node scripts/cf.mjs check`:

| Item | Value |
|---|---|
| Key works | yes |
| Two-step login (Cloudflare account) | **on** |
| Zone | surronking.com, status active, plan Free Website |
| Nameservers | addilyn.ns.cloudflare.com, joaquin.ns.cloudflare.com |
| Account ID matches | yes |

`node scripts/cf.mjs dns` (14 records):

| Type | Name | Content | Priority | Proxy | TTL |
|---|---|---|---|---|---|
| A | surronking.com | 185.199.108.153 (GitHub Pages) | | grey (DNS only) | auto |
| A | surronking.com | 185.199.109.153 (GitHub Pages) | | grey (DNS only) | auto |
| A | surronking.com | 185.199.110.153 (GitHub Pages) | | grey (DNS only) | auto |
| A | surronking.com | 185.199.111.153 (GitHub Pages) | | grey (DNS only) | auto |
| CNAME | new.surronking.com | `5f6f3340-....cfargotunnel.com` (tunnel) | | **orange (proxied)** | auto |
| CNAME | www.surronking.com | GitHub Pages user site (`<user>.github.io`) | | grey (DNS only) | auto |
| MX | surronking.com | route2.mx.cloudflare.net | 10 | - | auto |
| MX | surronking.com | route3.mx.cloudflare.net | 21 | - | auto |
| MX | surronking.com | route1.mx.cloudflare.net | 50 | - | auto |
| TXT | _acme-challenge.surronking.com | `8bX2TCo_...` | | - | auto |
| TXT | _acme-challenge.surronking.com | `NcN9P9Bz...` | | - | auto |
| TXT | cf2024-1._domainkey.surronking.com | `v=DKIM1; h=sha256; k=rsa; p=MIIB...` | | - | auto |
| TXT | surronking.com | `google-site-verification=A9S9IPeu...` | | - | auto |
| TXT | surronking.com | `v=spf1 include:_spf.mx.cloudflare.net ~all` | | - | auto |

Notes for go-live day (checklist section 12, steps 2 and 3):

- Only `new.surronking.com` is proxied (it carries the Access login). The four A records and the
  `www` CNAME are the old GitHub Pages site, DNS only: these five are the ones go-live replaces with
  tunnel routes. Write them down from this table for the way back.
- All TTLs are already "auto".
- Not in the API list and correct: no DMARC record (see A), no CAA record (optional).
- Mail records (MX, SPF, DKIM) and the Google verification TXT must stay untouched on go-live day.

---

## C. Accounts the shop uses

Email column: "business Gmail" = the shop's own Gmail. "Owner's (unknown)" = the notes do not say
which address; the owner should check, and the handbook asks for these to be on the business Gmail
(`notes/2026-12-07-email/` line 195: "Accounts to move to the business Gmail: the owner's
checklist (Stripe and Cloudflare login ...)").

| # | Account | Login email | Used for | Two-step login |
|---|---|---|---|---|
| 1 | **Cloudflare** (one account: DNS, registrar for surronking.com since 2026-12-06, Email Routing for hello@, tunnel `surronking-pc`, Zero Trust/Access) | Owner's (unknown; move to business Gmail was on the owner's list) | Everything the domain depends on; the API key `CLOUDFLARE_API_KEY` has full access | **On** (read from the API by `cf.mjs check`, 2026-12-10) |
| 2 | Cloudflare Zero Trust / Access (inside account 1, Free plan) | One-time PIN to the owner's address, set in the "Only the owner" policy (kept only at Cloudflare) | Locks `new.surronking.com` | Same as account 1; the PIN itself is a second factor by email. Owner checks the allowed email is one they control |
| 3 | **Google: business Gmail** | business Gmail | Sends all site mail (via Maton), receives hello@ forwarding, owner notices | On when created (`notes/2026-12-07-email/`: "a business Gmail with two-step login"). Owner re-checks: myaccount.google.com, Security, 2-Step Verification |
| 4 | Google Search Console | business Gmail | Search indexing (verified with the DNS TXT record) | Follows account 3 |
| 5 | Bing Webmaster Tools | business Gmail (imported from Search Console) | Bing indexing | Follows account 3 if signed in with Google; owner must check |
| 6 | Google Drive (business Google account) | business Gmail | Off-PC backup copy (Drive for desktop on the PC, Mirror mode) | Follows account 3. Owner checks the folder is shared with nobody |
| 7 | **Maton** | business Gmail (free Starter plan, `notes/2026-12-07-email/`) | Email gateway; key `SK_MATON_KEY`; holds a live connection to the Gmail | **Owner must check** (maton.ai account settings). Also check in Google (account 3, Security, Third-party connections) that Maton is the only app with Gmail access |
| 8 | **Stripe** (account "surron king"; sandbox in use, live keys come at go-live) | Owner's (unknown; on the owner's move list) | Card payments, payouts | **Owner must check** (dashboard.stripe.com, profile, Security, Two-step authentication) |
| 9 | Stripe CLI login (on the PC) | Same Stripe account, **sandbox only** | Reading test sessions during development | The CLI stores its own restricted sandbox key in the Windows user profile (outside the project). After go-live: `stripe logout` if no longer needed |
| 10 | **GitHub** (owns the `surronking` repository and the GitHub Pages site serving surronking.com today) | Owner's (unknown) | Code backup (`main`), old live site (`legacy-live`) | **Owner must check** (github.com, Settings, Password and authentication). Checklist: repository visibility after go-live |
| 11 | Porkbun (old registrar) | Owner's (unknown) | Nothing now: domain left Porkbun 2026-12-06, mail forwarding records removed | Not needed for the site. Owner may close it, or turn on two-step login if kept (it may hold a saved card) |
| 12 | Windows account `Max` (local, administrator) | none (local) | Owner's login; holds the key environment variables | Password required (checklist section 7: "the owner's Windows account has a password"). Owner must check |
| 13 | Windows account `surronking-site` (local, ordinary user, hidden) | none (local) | Runs the live site task; copy of the keys in its variables | Password only (never expires, by design for the task). Nobody logs in with it |
| 14 | Site team accounts (SQLite, `npm run team-account`) | Owner's team login | `/team` pages | Password only, lockout after wrong tries; no two-step in the app. Stage test account is deleted after each walk |
| 15 | Claude (Claude Code) | Owner's (unknown) | Building the site | Owner must check |
| - | npm | none | `npm install` only, no login used | n/a |
| - | Uptime monitor | not made yet | Go-live step 10 | Use the business Gmail when made |

Two-step summary: **known on**: Cloudflare (from the API), business Gmail (when created).
**Owner must check**: GitHub, Stripe, Maton, Bing, Claude, Porkbun (if kept). The handbook's
must-have five are Cloudflare, GitHub, Stripe, Google and Maton.
