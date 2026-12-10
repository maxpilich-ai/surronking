# Audit item 9 (checklist section 10): Privacy, Terms and the trust text vs. what the code does

Checked 2026-12-10, read-only: code and notes only. No server, browser, build or outside request.
This is not legal advice. Where something is about the law, it is marked **judgment call**: the
owner decides, possibly after asking a professional.

Files read: `src/data/policies.ts`, `src/lib/{db,orders,checkout,contact,messages,mail,visits,auth,fulfilment,backup,seo,help}.ts`,
`src/start.ts`, `src/components/{SiteFooter,VisitReport,LegalPage}.astro`, `src/pages/{privacy,terms,shipping,returns,about,contact}.astro`,
`src/pages/bikes/[slug].astro`, `astro.config.mjs`, `scripts/live-service.mjs`, `tools/live-control.ts`,
`tests/legal.test.ts`, `notes/2026-12-08-privacy-terms/DRAFT.md`, `notes/2026-12-10-nightly-backups/README.md`,
`.env.live` (only the lines `SITE_COPY`, `MAIL_MODE`, `BEHIND_CLOUDFLARE`, `OFFSITE_DIR`: no secrets in that file).

## Privacy: the page says / the code does

| The page says (`policies.ts` `privacy`) | The code does | Match? |
| --- | --- | --- |
| Contact: name, email, message | `contact.ts` reads exactly `name`, `email`, `message`; saved in `messages` (db.ts v5) and emailed to the business Gmail with Reply-To the visitor | Yes |
| Order: name, email, phone, delivery address; card goes to Stripe only | `checkout.ts:58-60` asks Stripe for a US shipping address and phone; `orders.ts:94-108` stores name, email, phone, shipping name and address from Stripe; no card data ever reaches the site | Yes |
| Used only to answer you and process/deliver your order | Order emails (paid, shipped, delivered), contact replies. No marketing email exists in code | Yes |
| Who sees it: Stripe | Line item, order id, bike/colour metadata go to Stripe; Stripe collects the buyer's details | Yes |
| Who sees it: Google (Gmail) and Maton | `mail.ts`: every email goes through `api.maton.ai` to Gmail; contact messages and owner order notices (name, email, phone, address) sit in the business Gmail | Yes |
| Who sees it: supplier and carrier | Done by hand by the team (not in code) | Yes (process) |
| Who sees it: Cloudflare (website traffic) | Tunnel carries all traffic; Cloudflare Email Routing also forwards mail sent to hello@ | Yes, loosely (email routing not named) |
| (not mentioned) Google Drive | `backup.ts:159-170` copies the newest full database backup (orders, messages, mail log) weekly to `OFFSITE_DIR=C:\SiteData\surronking\offsite-copy`, which Google Drive syncs to the business Google account. Plain SQLite file, not encrypted | **No: missing** |
| No cookies for visitors; only the team login cookie | Only `Astro.cookies.set` is `__Host-team` in `team/login.astro:29`; no `localStorage`/`sessionStorage`/`document.cookie` in `src/`; `VisitReport.astro` uses `credentials: 'omit'`; Astro sessions unused | Yes (for our server; see J5 for Cloudflare) |
| No outside analytics or trackers | No outside script, font or analytics; Inter is downloaded at build (`astro.config.mjs:17-27`, fontsource) and served from our site | Yes |
| Daily totals: pages, referring site name, device type, seconds open, scroll, buttons pressed, page errors | `visits.ts` + `VisitReport.astro`: exactly these, page names from fixed lists, referrer reduced to a name, device from user agent, seconds/scroll in buckets, events from a fixed list | Yes |
| "We keep no IP address and no identifier for any visitor" | Daily totals: true. Elsewhere: IPs held in memory up to an hour for the contact and checkout rate limits (never on disk); `login_failures` keeps a keyed hash of the IP plus the email typed, deleted after 24 h (`auth.ts:183`), only for tries at `/team/login` | Yes for visit counts (the sentence is about them); see J6 |
| Order records 7 years | Nothing deletes orders (no prune for `orders`). Unpaid `started`/`expired` rows also stay, but hold no personal data | Yes today (first deletion due 2033); needs a reminder or code before then |
| Messages 2 years | `pruneMessages` and `pruneMailLog` (2 years) run at start and every 24 h (`start.ts:37-59`) | Yes in the database. **No** in Gmail (manual) and in backups (below) |
| Daily visit totals 2 years | `pruneCounts` at start and daily | Yes |
| (not mentioned) email log | `mail_log` keeps recipient address and subject (contact subjects carry the sender's name), 2 years | Covered by "2 years" only implicitly |
| (not mentioned) server logs | `live-service.mjs` saves server output to `DATA_DIR\service\logs\server-<day>.txt`, deleted after 30 days (`LOG_KEEP_DAYS = 30`). Live is `MAIL_MODE=send`, so lines are only order ids, plus `MAIL FAILED to <buyer email> \| <subject>` when a send fails (`mail.ts:227`) | Minor gap |
| (not mentioned) backups | Pre-deploy backups kept forever, nightly 14 days (`backup.ts:22-23`), off-PC copies on Google Drive never deleted (`backup.ts:157`), `replaced-...` folders after a restore kept | **No: missing, and it contradicts "2 years"** |
| "Email hello@ to ask what we hold, correct or delete it" | No delete tool exists (team pages have no delete action); it would be done by hand in the live database. Orders must stay 7 years by the page's own rule; copies in pre-deploy backups and on Drive never go away | **Partly: a promise the setup can't fully keep** |
| (missing) children, changes to this policy | No section | Gap (J3) |

## Terms and trust text: the page says / the code and other pages say

| The page says | Elsewhere / the code | Match? |
| --- | --- | --- |
| Terms: "Surron King is the trading name of Max Pilich, a sole proprietor in Minnesota, USA. Surron King is an independent seller, not a Surron dealer." | `about.independentText` also in the footer of every public page (`SiteFooter.astro:20`, used by `Page.astro`, `index`, `bikes/[slug]`, `checkout`), About, Help ("Who is behind this shop?"), `/llms.txt`, structured data `description`. No "dealer"/"authorized"/"official" anywhere else in `src/` | Yes |
| Prices in USD, include tax and shipping | `pricing.includesTax/includesShipping`; Stripe line item description says "Tax and shipping included"; no tax line computed anywhere (no Stripe Tax); structured data shipping 0 USD | Yes (see J1 on tax) |
| Order confirmed once payment goes through | Webhook marks `paid` only on `payment_status === 'paid'` and matching amount | Yes |
| Made to order; 6 to 8 weeks from order | Same constants on Shipping, Help, bike pages, About, emails, Stripe description, structured data (42 to 56 days) | Yes |
| Lower 48 + DC; outside: cancel and full refund | Stripe allows any US address (`allowed_countries: ['US']`); outside orders flagged `outside_area`, owner email says "CHECK", team can only cancel them (`fulfilment.ts:64`), buyer told by `outsideAreaOrder` | Yes |
| Returns/damage/warranty/cancelling "on our Returns and warranty page, part of these terms" | `/returns` shows `returns`, `damage`, `warranty`, `cancelling` texts; Help, bike pages, emails use the same constants; structured data: 7 days, by mail, buyer pays | Yes |
| Cancel: 24 h minus $50, then minus $300 until shipping notice, then no | `cancelStage()` in `fulfilment.ts:213-224` uses the same numbers (counted from `paid_at`) | Yes |
| Supplier can't fill: offer another bike or full refund | The team page's cancel helper only knows the $50/$300 rule and outside-area; it has no "supplier can't fill: full refund" case | Minor (team-side only, see B4) |
| Riding safely: "intended for off-road use", follow local laws (age, registration, licensing), gear, rider responsible | `offRoad.text` on every bike page next to the price (`bikes/[slug].astro:87`). Not on the home page, Compare, Stripe's page or the order email | Yes where shown (J4) |
| Law: Minnesota. Changes: version at time of order applies | Terms "updated 2026-12-08" shown via `LegalPage.astro` | Yes |
| Reply time "We reply within one business day." | Same constant on Contact (lead and meta description), About, Help. Not on Terms/Privacy/footer/emails | Consistent (J7) |
| Contact: hello@surronking.com, form at /contact | Same address in footer, About, Help, Contact, Terms, Privacy, order emails (Reply-To default `contact.email`), structured data | Yes |

## Findings

### Mismatches (bugs: the page says something the setup doesn't do)

**B1. Backups are not in the Privacy page, and they break "Messages you send us: 2 years".**
`policies.ts:236-241` says messages are kept 2 years. The code deletes them from the live
database after 2 years, but every pre-deploy backup is kept forever (`src/lib/backup.ts:22`),
and the weekly off-PC copy on Google Drive is never deleted (`src/lib/backup.ts:157`). Those
copies hold the full database: orders, messages, mail log. Google Drive also isn't named under
"Who sees it". The owner has to choose one of two fixes (both are fine; the code and the text
must agree):
- (a) Say it: add to "How long we keep it": *"We also keep backup copies of our records, on our
  own computer and in a private Google Drive folder, so we can recover from a fault. Backups
  made before a website update are kept until we delete them; daily backups are kept 14 days."*
  And to "Who sees it", change the Google line to: *"Google: Gmail, where our email is kept, and
  Google Drive, where we keep a private backup copy of our records."* Honest, but "2 years"
  then isn't fully true for messages.
- (b) Give backups an end that fits the text: e.g. delete pre-deploy backups and Drive copies
  after 2 years (messages) or 7 years (orders), then say so. That needs a code change and goes
  against the owner's "keep pre-deploy forever" decision (2026-12-09), so it's the owner's
  call.

**B2. "Your choices: ... to have it corrected or deleted" (`policies.ts:244`) promises more than
the setup can do.** No delete tool exists (it would be a hand edit of the live database).
Orders must stay 7 years by the page's own rule, and copies in pre-deploy backups and on Drive
never expire. Suggested wording: *"Email hello@surronking.com to ask what we hold about you, or
to have it corrected or deleted. We'll delete what we can. Order records we must keep for tax
stay for 7 years, and copies in our backups are removed when those backups are deleted."*
(This assumes B1 gives backups an end. If it doesn't, say so plainly.) Also decide who does a
deletion and how, and write it down as a notes how-to, since it touches live data (owner's
yes).

**B3. Messages also stay in Gmail, and nothing enforces the 2 years there.** Every contact
message and every owner order notice (name, email, phone, address) goes to the business
Gmail. The earlier note (`notes/2026-12-08-privacy-terms/DRAFT.md:86`) says the owner deletes
Gmail messages by hand. That is a process, not code: it needs a calendar reminder (or a Gmail
filter/label routine). Otherwise "2 years" stops being true from 2028.

**B4 (minor, team side).** Terms promise a full refund when the supplier can't fill an order
(`policies.ts:268`). But `cancelStage()` (`src/lib/fulfilment.ts:213-224`) shows the team only
the $50/$300 amounts for a normal order. A busy owner could refund too little. Suggest adding
to the team page text: *"If the supplier can't fill the order: refund in full."*

**B5 (minor). Privacy doesn't mention server logs or the email log.** Server output is kept 30
days (`tools/live-control.ts:28`). It can contain a buyer's email address when a send fails
(`src/lib/mail.ts:227`). `mail_log` keeps addresses and subjects for 2 years. Suggested line
for "How long we keep it": *"Our server's technical logs: 30 days. Our record of emails we
sent: 2 years."*

**B6 (minor). Order records "7 years" has no deletion code.** Nothing removes orders. That's
true and harmless today, but it needs a prune (like `pruneMessages`) or a dated reminder before
the first orders turn 7 (2033).

### Judgment calls for the owner (possibly with a professional)

**J1. "Tax included".** No sales tax is calculated or shown anywhere: no Stripe Tax, and
receipts and emails show one price "tax included". That is only safe if the owner actually
works out and pays the sales tax owed from that price, in Minnesota and in any state where
sales pass that state's registration threshold. At $3,100 to $5,900 a bike, some states'
thresholds can be reached with few sales. Ask an accountant before go-live.

**J2. Delays and cancelling.** The site promises 6 to 8 weeks. US federal rules for mail and
internet orders are generally understood to require notifying the buyer and offering a full
refund when an order can't ship in the promised time. The Terms don't say what happens if
delivery runs late, and the $300 cancel fee would otherwise apply. Consider a line such as:
*"If we can't deliver within the time we told you, we'll tell you and you can cancel for a full
refund."* Check with a professional.

**J3. Privacy has no "children" and no "changes" section.** Common wording: *"Our website and
bikes are not meant for children under 13, and we don't knowingly collect their information."*
and *"If we change this policy, we'll update it here and change the date below."* Some states
(e.g. California's online privacy law) also expect a policy to say how changes are announced
and how "Do Not Track" signals are handled. A one-liner would cover that: *"We don't track you
across sites, so Do Not Track changes nothing here."* Ask whether these apply.

**J4. Off-road wording.** "Intended for off-road use." is on every bike page and in the Terms.
It is not on the home page cards, Compare, Stripe's checkout page (`checkout.ts:54`
description) or the order email. Whether it should read "off-road use only", and whether these
models may be registered for road use in some states, is a legal and product question. The Help
answer "Need paperwork to register your bike? ... we'll send a letter" could be read as hinting
at road registration. Not invented here; the owner should confirm with the supplier or a
professional. Low-cost option: add `offRoad.text` to the Stripe line item description so it is
seen at payment.

**J5. "Sets no cookies".** True for our server. After go-live, Cloudflare features (Bot Fight
Mode and other bot or security features) may add their own cookie (e.g. `__cf_bm`) on
surronking.com. Check the response headers once live: `curl -I`, read-only. If one appears, add
*"Cloudflare may set a short-lived security cookie to protect the site from bots."*
`tests/legal.test.ts` locks "sets no cookies", so the owner would decide that change.

**J6. "We keep no IP address".** Accurate for the visit totals and on disk. IPs are held briefly
in memory for spam limits, and a scrambled (keyed-hash) IP is kept 24 h for wrong team-login
tries. Optional, more complete: *"To stop spam, our server briefly remembers the address a
message or order came from (for up to an hour, never saved)."*

**J7. Reply promise.** "We reply within one business day." is the same everywhere. It is a
promise a one-person shop must keep on holidays and while travelling. The owner's choice.

**J8. Warranty wording.** "Limited" is used, which is the usual label. Common US practice for
written consumer warranties also states: who gives the warranty (us or the supplier), what we
do (repair or replace the part), and *"This warranty gives you specific legal rights, and you
may also have other rights which vary from state to state."* "Non-genuine parts" and "take the
part apart ... void" are exclusions a professional should look at (rules on tying a warranty to
branded parts). The return rule "only if unopened and in its original sealed packaging" and the
$50/$300 cancel fees are also worth one professional read. The $50 is below Stripe's own fee
on these prices, so it doesn't overcharge.

**J9. Seller details.** The legal name and state are in the Terms. No postal address or phone
number is published (by design). Some states expect online sellers to give a street address.
Ask, and decide what goes on Stripe's page and receipts (audit section 5, "Live").

**J10. No terms acceptance at checkout.** The bike page has no link to Terms or Returns next to
Buy, and Stripe isn't asked to collect terms consent. The rules that matter most (cancel fees,
returns) are shown on the bike page. A small "By buying you agree to our Terms" link near Buy,
or Stripe's terms-of-service checkbox, is the usual extra. Owner's choice (check Stripe's
current docs first, rule 6).

## Nothing changed

No project file was edited. This note is the only file written.
