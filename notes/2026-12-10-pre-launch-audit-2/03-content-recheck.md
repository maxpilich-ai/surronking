# Audit 2, item 3: content accuracy recheck (2026-12-10)

Read-only. No project file changed except this report; no server, browser, build or network.
`dist-stage/` was not used: every text below was read from source or printed from it.

How it was checked:
- Read `src/data/products.ts`, `src/data/policies.ts`, every page in `src/pages` (public, order page,
  temp `/checkout`, 404/500, the team order page's cancel line), the layouts and components,
  `help.ts`, `specs.ts`, `seo.ts`, `format.ts`, `checkout.ts`, `fulfilment.ts`, `contact.ts`.
- Printed all titles, descriptions, `/llms.txt` and robots.txt (`node -e` importing `seo.ts`).
- Printed every email (order confirmation, owner notice, outside-area lines, shipped, delivered),
  the Stripe line item and the team cancel lines with a scratch script that only imports and prints.
- Looked at share cards and several photos against their colour names.
- `git show legacy-live:index.html` for facts that changed; `git log -p` on `policies.ts` for
  today's changes; `notes/2026-12-10-nightly-backups/README.md` and `tools/jobs.ts` for what the
  backups really do.
- Read the first audit (`notes/2026-12-10-pre-launch-audit-results/03-content.md`) only after this pass.

## Findings

| # | Where | What it says | What it should say / which source disagrees | Severity |
|---|---|---|---|---|
| 1 | Privacy, "How long we keep it" (`policies.ts` privacy, new today) | "daily backups are kept 14 days" | The weekly off-PC copy into the Google Drive folder copies the newest backup (usually a nightly one) and **never deletes** (`notes/2026-12-10-nightly-backups/README.md` line 18, `tools/offsite-copy.ts`). So nightly backups in Google Drive are kept indefinitely, not 14 days. Either prune the Drive copies or say "copies in Google Drive are kept until we delete them". | contradictory |
| 2 | Privacy, "Your choices" (new today) | "copies in our backups are removed when those backups are deleted" | Pre-update backups are "kept until we delete them" (owner: forever) and Drive copies are never deleted (#1), so for most data this never happens. Also clashes with "Messages you send us: 2 years", which is not true while backups hold them. Say plainly that backup copies may be kept longer and are not restored into use. | unclear (borders contradictory) |
| 3 | Privacy, "How long" | "Backups made before a website update are kept until we delete them" | Reads as a tautology; gives the reader no period. "...are kept with no fixed end date" says what is meant. | unclear |
| 4 | Order page `src/pages/order/[id].astro` (delivered step) | "The warranty runs from {date the team marked Delivered}" | Today's change says the warranty counts from delivery, not the day the team marks it (`fulfilment.ts` deliveredEmail comment, `warranty.text` "counted from delivery"). The page still shows the marking date, the same late-marking problem. Use "counts from delivery" wording here too. | contradictory |
| 5 | Delivered email (`fulfilment.ts` deliveredEmail, new today) | "your ... was delivered. Your battery arrives with a low charge for safe shipping. Charge it fully as soon as it arrives." | Present/future tense after "was delivered" reads oddly; the battery already arrived. Needs a past-tense variant, e.g. "Your battery came with a low charge for safe shipping: charge it fully before your first ride." (new text in `policies.ts battery`). | unclear |
| 6 | Delivered email | "Returns are accepted within 7 days of delivery ... Your warranty counts from delivery: 12 months on the main parts, 30 days on wear parts." | Correct numbers. "counts from delivery" never gives a date and the warranty text elsewhere says "counted from delivery": fine, but "runs from the day it was delivered" is plainer. No link to the full rules (plain text). | style |
| 7 | Delivered email | Body names the bike without its colour; ends "Surron King" | Shipped email says "<bike> in <colour>"; the code comment says it "signs off like the order confirmation", but the confirmation ends "Surron King, https://surronking.com". | style |
| 8 | `fulfilment.ts` header comment | "Delivered emails the return and warranty dates" | The email gives no dates any more (changed today). Stale comment. | style |
| 9 | Order confirmation email and order page "What happens next" (`deliveryBooking.text`) | "...so please give us a correct phone number and email." | Sent after checkout, when the buyer can no longer "give" them. After ordering it should say e.g. "If the phone number or email you gave is wrong, reply to this email." (the shipped email already has its own `shippedText`). | unclear |
| 10 | Order confirmation email | "Thank you, Pat Example." (full name) | Shipped and delivered emails use first name only (owner's rule 2026-12-09: "Hi Riley", not "Hi Riley Brooks"). | style |
| 11 | Shipped email | Ends "Questions? Reply to this email." | No business name or hello@surronking.com, unlike the confirmation and (since today) the delivered email. (First audit W4, half fixed.) | style |
| 12 | Terms, "Last updated December 8, 2026" (`terms.updated`) | The Terms say the Returns and warranty page "is part of these terms" | That page changed on 2026-12-09 (warranty "counted from delivery", commit cd8926a). The Terms date doesn't show it. | unclear |
| 13 | Terms, "Riding safely" | "Our bikes are intended for off-road use." typed in the terms | `offRoad.text` exists for this ("the Terms say the same"); two hand-kept copies. | style |
| 14 | `warranty.text` | "12-month limited warranty on the main parts, counted from delivery: the motor, controller, ..." | The colon now follows "counted from delivery", so the parts list reads as if it explains "delivery". Better: "12-month limited warranty, counted from delivery, on the main parts: the motor, ...". | unclear |
| 15 | Returns text vs old site | New: "Returns are accepted within 7 days ... You pay the return shipping." | Old site added "Shipping costs aren't refunded"; the new text says nothing about how much is refunded, while shipping is included in the price. A buyer can't tell if they get the full price back. Owner to decide. | unclear |
| 16 | Returns page lead | "Returns within 7 days of delivery, and a 12-month limited warranty." | Omits "on the main parts" (wear parts 30 days). Still open from first audit W2. | unclear |
| 17 | `products.ts` Light Bee X summary (page, meta, JSON-LD) | "Light, quick and easy to handle" | Unprovable adjectives (content rule). Still open (first audit J1). | style |
| 18 | Light Bee X torque | 217 lb-ft | 295 N·m x 0.7376 = 217.6, rounds to 218 (Hyper Bee 185 N·m was rounded normally to 136). X2 shows 320.4 (one decimal), others whole numbers. Still open (J2). | style |
| 19 | About text / about meta (`about.owner`) | "We ride a Surron Ultra Bee ourselves, so we know these bikes firsthand." | Riding one Ultra Bee does not make "these bikes" (four models) first-hand knowledge; mild unprovable claim. "so we know them firsthand" -> owner's choice. | style |
| 20 | US English site-wide | "Colour" (bike page legend), "4 colours" (home cards), "Colours" (compare row, llms.txt), "Choose your bike and colour" (home, help), "tyres" (`wearParts.text`) | US store: "color", "tires" (old site used "Color:"). "Cancelling"/"cancelled" are accepted US variants but "canceling" is more common. Still open (J6). | style |
| 21 | Privacy, "Cookies and visit counts" | "...how far it was scrolled, and which of our buttons were pressed, and whether a page had an error." | Double "and" (first audit W9). Still open. | style |
| 22 | Privacy, "Who sees it" | Cloudflare "carries our website's traffic" | Cloudflare also forwards mail sent to hello@surronking.com (Email Routing, `policies.ts contact` comment), so it sees messages emailed to us. | unclear |
| 23 | `seo.ts` /returns description (also in llms.txt) | "Returns within 7 days of delivery, a 12-month warranty on the main parts, damage in shipping and cancelling an order." | Mixes facts with topic names in one list; reads ungrammatically. | style |
| 24 | `seo.ts` comment on `siteImage` | "the home page's photo since 2026-12-05" | The home hero is now the Light Bee X2 (`index.astro`); the Ultra Bee card is no longer the home photo (first audit J9). | style |
| 25 | `cancelling.text` | "a $50 fee, which covers payment processing fees and costs" | "fee ... fees" (first audit W10). Still open. | style |

No finding is "wrong" in the sense of a false price, spec, colour, photo or delivery number: those all agree.

## Matches everywhere

- **Bikes and order**: Hyper Bee, Light Bee X, Light Bee X2, Ultra Bee X HP on home, compare, sitemap
  order, llms.txt, meta. Names built from `brand` ("Surron"); no "Hyper Bee X", no 2025 models.
- **Prices**: $3,100 / $4,500 / $5,100 / $5,900 on cards, bike page, Buy bar, compare, meta, JSON-LD
  (`3100.00` etc.), llms.txt, Stripe `unit_amount` (from the order), emails, order page. "From $3,100"
  is the computed minimum. "Tax and shipping included" next to every price (`Price.astro`).
- **Specs**: top speed 40 / 50 / 55.9 / 59 mph; range 35 / 46.6 / up to 67 at 25 mph / up to 71 at
  31 mph; weight 86 / 130 / 143.3 / 195 lbs; motor 8 / 10 / 24 kW peak, 21.5 kW (24.5 kW Turbo
  ~10 s); torque 136 / 217 / 320.4 lb-ft wheel torque, 384 lb-ft max torque; battery 58 V 22 Ah /
  72 V 35 Ah / 3.53 kWh / 74 V 60 Ah; charging 2 h and 2.5 h 20-80% (others "Not given"). Same on
  bike page, compare (`specRows`), llms.txt, and the same figures as the old site (except Hyper
  Bee torque: 185 N·m there, 136 lb-ft now: owner's all-lb-ft decision of 2026-12-08). Conversions
  from the spec sheet are correct (56 km = 34.8 mi, 65 km/h = 40.4 mph, 39 kg = 86 lb, 59 kg = 130 lb).
- **"Lightest" / "most powerful"**: true by the data (86 lbs lowest; Ultra Bee highest torque and
  highest kW in Turbo).
- **Colours and order**: Hyper Bee Yellow, Blue, Green (default Blue); Light Bee X White, Black,
  Green, Purple; X2 Glacier White, Desert Brown, Midnight Black, Spruce Green; Ultra Bee Desert
  Brown, Carbon Black. Same in picker, compare, summaries, meta, llms.txt, Stripe line item.
- **Photos**: every `photo` file exists; all `shows` equal the colour (no stand-ins); checked by
  eye: Hyper Bee yellow/green files, Light Bee X purple and white, X2 desert brown, share cards for
  Hyper Bee (Blue) and Light Bee X (White) match their alt text. Unused files still served:
  `public/share.jpg`, Ultra Bee `*-cutout.webp` and `*.png` (first audit W8).
- **Delivery 6 to 8 weeks from the order** (old site: 4 to 8): `deliveryTimeText`, home facts and
  steps, bike page, shipping, about, help, Stripe line item, confirmation email, meta, llms.txt,
  JSON-LD handling 42-56 days. No "4" left.
- **Area**: lower 48 + DC, no AK/HI/PR/territories; outside = cancel and full refund: bike page,
  shipping, help, terms, llms.txt, Stripe line item, outside-area email line, JSON-LD 48 states + DC.
- **Shipping**: included in price, tracked, insured, door to door, tracking emailed at shipping;
  the shipped email carries carrier, number and website as promised.
- **Cancelling**: 24 h minus $50, then until the shipping notice minus $300, then none: help,
  returns page, confirmation short text, team cancel line ($5,050 / $4,800 on a $5,100 order).
- **Returns 7 days**, unopened, buyer pays return shipping: returns page, bike page, help, delivered
  email, order page, JSON-LD (7 days, customer pays).
- **Damage 7 days**, insured, parts free, damage after delivery not covered: bike page, shipping,
  returns, help, delivered email (added today).
- **Warranty** 12 months main parts, 30 days wear parts, counted from delivery: returns page, help,
  delivered email, meta. (Order page: see #4.)
- **Battery note**: shipping page, help, confirmation email, delivered email (tense: #5).
- **Off-road line**: every bike page under the price, terms (#13).
- **Not-a-dealer line**: footer, about, help, terms, llms.txt, JSON-LD. No "dealer/authorized/in
  stock/ships from/MSRP/savings" anywhere visitors see; JSON-LD uses BackOrder.
- **Reply time** "We reply within one business day.": contact page, about, help, contact meta, llms.txt.
- **Contact**: hello@surronking.com everywhere (footer, help, about, contact, 404, 500,
  order page, emails, terms, privacy, JSON-LD, llms.txt). No other address in visitor text.
- **robots.txt / sitemap**: private paths closed, sitemap URL right; titles <= 60, descriptions
  70-160 characters (home 158).

## Compared with the first audit (03-content.md)

Missed or wrong there:
- It marked the order page's warranty date as the correct version ("the order page uses the saved
  date instead", J7). The saved date is the day the team marks Delivered, so it has the same flaw
  as the old email; after today's fix the page and email now disagree (#4).
- Privacy backup and deletion wording (#1, #2, #3) and the delivered-email changes (#5, #7, #8) are
  new since it ran; the off-PC copies never being deleted contradicts "14 days".
- Not noticed: "please give us a correct phone number" sent after ordering (#9), full name vs first
  name in emails (#10), Terms date vs the Returns page it includes (#12), off-road line typed in
  Terms (#13), the warranty sentence's colon placement (#14), refund amount on returns not stated
  (old site said shipping isn't refunded) (#15), "firsthand" claim (#19), Cloudflare email
  forwarding missing from "Who sees it" (#22), /returns description grammar (#23).
- Fixed since: J7 (email now says "counts from delivery") and J8 (damage rule now in the delivered
  email); W4 half fixed (delivered email has a sign-off, shipped email still not).
- Still open as it reported: W1, W2, W3, W5, W6, W7, W8, W9, W10, J1-J6, J9, J10.
