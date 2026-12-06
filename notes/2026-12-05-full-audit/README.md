# Full audit before publishing (2026-12-05)

What was audited:
- the new site: `main`, with 2 commits not yet pushed
- the update to the live site: `legacy-live`, with 3 commits not yet pushed (the 2025 bikes and the chatbot removed, the Light Bee X in four colours, the new description)

Nothing was changed. Only this folder was written.

## What was checked, and how

| Check | How | Script |
|---|---|---|
| New site: types, tests, secret scan | `npm run check`: 0 errors, 29 of 29 tests pass, no secrets | |
| New site: build and stage copy | `npm run build`, `npm run stage`; `/` 200, `/healthz` "ok", `/nope` 404, photos 200 | |
| Both sites in a browser | Headless Edge at 390px and 1440px: every page, errors, failed files, images, links, things wider than the screen, small text and tap targets, endless animations, every button clicked on a fresh page (submit buttons skipped, Stripe/FormSubmit/Google blocked) | `crawl.mjs` |
| Old site pop-ups | Open and close the cart, phone menu, policies, email pop-up and entry gate; check the page scrolls again | `overlay-check.mjs` |
| Every sentence a visitor can see | All page text, hidden FAQ answers, policy pop-ups, entry gate text, toast messages, Google data, page descriptions; blog and 404 | `crawl.mjs` saves it |
| Stripe | Opened each payment link and read it (no typing, no paying) | `stripe-check.mjs` |
| Secrets and personal details in Git | Every version of every file on every branch, GitHub's included | `history-scan.ts` |
| Handbook | Modules 1–3 "Check it worked", the five "Start here" rules, the CLAUDE.md rules | by hand |

**What works (no action needed):**
- **Old site:** no errors, broken images or broken links on any page at either width. All 58 buttons on the old home page work. Every pop-up closes and the page scrolls again. The 2026 bikes switch photos and colours, and the cart remembers the colour.
- **Stripe:** all three payment-link prices match `products.ts` ($4,500 / $5,900 / $3,100). The three 2025 links are really off ("The link is no longer active").
- **Secrets:** no key or password in any file or in any Git version. The `.env` files hold only the six allowed settings.
- **legacy/:** `legacy/` on `main` matches the live branch on GitHub exactly.

## Must fix before publishing

| # | Problem | Why it matters (plain words) |
|---|---|---|
| M1 | **My mistake:** the contact section still says "Quick tip: Our chatbot (bottom right) can answer most questions instantly — try it first!" | The chatbot is gone, so this sends people looking for something that is not there. |
| M2 | **Stripe shows "{whatever color you picked}" in the product name** on all three payment pages (e.g. "2026 Sur-Ron Light Bee X {whatever color you picked}"). This is live now. | Buyers see placeholder text at the moment they pay $3,100–$5,900. It looks unfinished. Fix the product names in the Stripe Dashboard (that also fixes "Sur-Ron" there). |
| M3 | **Checkout never asks for the colour.** The Stripe pages ask only for contact details and an address. Publishing adds three more Light Bee X colours. | You would be paid without knowing which colour to order. Before publishing, either add a "Colour" question to each payment link in Stripe (Stripe calls this a custom field; check its current docs first), or decide to email every buyer to confirm. |
| M4 | **"In Stock" / ready-to-ship claims:** "JUST ARRIVED" on all three cards; Google data says `InStock` for all three; hero "2026 MODELS — NOW SHIPPING WORLDWIDE". | You are made to order (4–8 weeks). Google and buyers are told the bike is waiting on a shelf. |
| M5 | **"Legal everywhere"** in the "Why electric" table. | False. Your own FAQ says a licence "depends on your location", and the terms say legality is the buyer's job. |
| M6 | **"Performance Tested — We ride these ourselves. Every bike gets tested before it ships."** | The bike ships from the supplier, not through you, so nobody tests it. |
| M7 | **Delivery guarantees:** "Arrives Perfect / or we make it right" (hero), "Safe Delivery Guaranteed", "Arrives Perfect — Guaranteed … we make it right. No excuses", FAQ "we make sure it arrives perfect", footer "Buyer Protection". | The terms say "as-is", "no guarantee of any kind", and replacement or refund only "at our discretion". The page promises what the terms take back. |
| M8 | **"since 2024"** in the footer. | The same page says "We're a new company". |
| M9 | **Reply-time promises:** "Our team responds within 2 hours", "usually within 30 minutes during business hours", the "30min Avg Response Time" stat, and the message after sending the form, "will get back to you within 24 hours". | Four different promises, none measured. ("Avg Response Time" is a statistic you do not have.) |
| M10 | **PayPal / Apple Pay:** no mention is left on the site (the chatbot was the only place, and it is gone). Note: Stripe's page shows an "OR" with quick-pay buttons, so Stripe itself may offer Apple Pay or Google Pay on phones that support it. | Nothing to remove. "Multiple Payment Options" (trust bar) is only true because of Stripe's own buttons: keep it vague or remove it. |
| M11 | **Tax contradicts itself:** cards say "SHIPPING & TAXES INCLUDED" and "Price includes tax & free shipping"; the terms (twice) and the entry-gate text say taxes, duties and customs are "the sole responsibility of the buyer". | You decided tax is included (C1). The legal text says the opposite, and a dispute would be judged on it. Open question: does "included" cover import duties outside the US? |
| M12 | **The blog invents evidence:** "We asked over 500 Surron riders… 89% said yes", a named quote "— James, 34, Chicago", "the most popular model", "Real rider data". Its specs also contradict the home page (Light Bee X 4 kW / 28 mph; Hyper Bee the most powerful at 12 kW), and it is about the 2025 line-up. | Your rule 8: no invented reviews or numbers. Made-up surveys and testimonials are what consumer-protection rules forbid. It is live now. Safest: take the blog down until it is rewritten. That removes something visitors can see, so it needs your yes. |
| M13 | **Crossed-out "MSRP" prices and savings:** $6,299 / $8,399 / $4,299 struck through, "YOU SAVE…", "BIGGEST SAVINGS", "Up to $2,499 Below MSRP at participating dealers", "Priced below MSRP" (also in the typing text and page descriptions), "Unbeatable prices". | You removed these from the new site because no source proves them (C6). They are still live. Price comparisons you cannot prove are a legal risk. Not on your fix list yet: add it? |
| M14 | **Damage rules disagree three ways:** Return Policy "You may choose either a replacement bike or a full refund"; terms "at our discretion you may be offered"; "Why us" "we make it right. No excuses". | Pick one rule and say it everywhere. |
| M15 | **After-sale promises the terms deny:** "After-Sale Support… We carry replacement parts at fair prices and we'll help you troubleshoot anything", FAQ "we carry replacement batteries", "We carry parts". The terms say there is no obligation to provide support or parts sourcing. | If you do not stock parts (made to order suggests you do not), these are false. |
| M16 | **Delivery time disagrees:** everywhere 4–8 weeks, but the terms say "up to twelve weeks or longer". | You decided 4–8 weeks (C2). The legal text should match, or say plainly that 4–8 is an estimate. |
| M17 | **"No middleman" / "working directly with Surron's supply chain" / "Direct-to-rider Surron dealer"** (Google data). | The terms say you are not authorized or affiliated, and you buy from a supplier. You are the middleman, and "dealer" claims what the terms deny. |
| M18 | **Ultra Bee and Hyper Bee summaries:** "Maximum power and range" and "the latest and greatest Hyper Bee" (both sites, from `products.ts`). | Already on your fix list (part 2, item 2). |

## Fix soon

| # | Problem | Why it matters |
|---|---|---|
| S1 | Your personal Gmail address is in the email pop-up links on the live page, and hidden with base64 (anyone can decode it) as the form address. Your personal phone number is in "Text us" and the Privacy Policy. An older version also has your iCloud address hidden the same way. | Spam and privacy. Use surronking@gmail.com everywhere now, and hello@surronking.com after Module 7. The old copies stay in public Git history, because you chose not to rewrite history. |
| S2 | `http://surronking.com` does not redirect to `https://` (checked: it answers 200 on plain http). | Browsers may show "Not secure". Fix: GitHub repo → Settings → Pages → tick "Enforce HTTPS" (your click). |
| S3 | `photos-new/` is not in `.gitignore`, so `git status` is not clean. Also not ignored: `*.db`, `*.db-wal`, `*.db-shm`, `*.pem`, `*.key`. | One `git add -A` would publish the photo drop folder. Database or key files would be protected too. Already on your fix list (part 2, item 3). I suggest adding the others. |
| S4 | Stripe's descriptions disagree with the site: Ultra Bee "21kW peak" (site 24.5 kW) and "up to 70 miles" (site 71); Light Bee X "59kg" (site 125.6 lbs = 57 kg); names "Sur-Ron", "Ultra Bee HP" (site "Ultra Bee X HP"). Light Bee X "Finished in Gloss White" (now four colours). Light Bee X "built for trail and street". Hyper Bee X "Includes a complimentary torque wrench set" (promised nowhere else). | Three sources (site, Stripe, blog) give different specs. Fix in Stripe once the supplier's spec sheets arrive (C9). Confirm the torque wrench with the supplier or remove it. |
| S5 | Stripe offers shipping to every country in the world. | You promise tax-included prices and 4–8 weeks. Limit the list to countries you can deliver to at that price. |
| S6 | It is unknown whether Stripe adds tax on top of the price (Dashboard → Tax). | If it does, "tax included" is false at the last step. Check in the Dashboard. |
| S7 | The review form looks public but saves reviews only in the writer's own browser. Nobody else ever sees them, and the email it asks for goes nowhere. | Someone who writes a review believes it was published. Remove the form, or say plainly what happens, until real reviews exist (Module 11). |
| S8 | The Privacy Policy says "we don't collect anything we don't need" and "cookies to remember your cart". The site also uses Google Analytics and sends messages through FormSubmit (another company), and the cart is stored in the browser, not a cookie. | The policy leaves out two outside companies that receive visitor data. |
| S9 | The entry gate forces "I accept the use of cookies" before anyone can enter. | Forced consent is not valid consent in many countries you ship to. It is also a pop-up on arrival (rule 9). Module 8 removes the gate. |
| S10 | Claims you cannot prove: "Rider Community — join a growing community" (no community yet: "Socials coming soon"), "small team of riders who actually use and love these bikes", "Every order handled personally", "arrives fully assembled, double-boxed", FAQ "a free maintenance kit", battery "500+ charge cycles, 2-3 years", "$0.50 to charge fully". | Keep only what you can confirm. Battery info was left out of the new site on purpose (C7). |
| S11 | Legal-use hints: hero "The future of urban mobility", the blog's commuting advice, Stripe "built for trail and street". | In many places these bikes are off-road only. Do not suggest street use. |
| S12 | The 2026 Hyper Bee X card shows the 2025 Hyper Bee photos (already noted in the step 2 notes). Most live photos came from Google without permission (C5), and the video source is unconfirmed. | Your decision is to keep them until the supplier's arrive. They are also in the public GitHub repo, which redistributes them. Making the repo private would stop GitHub Pages on a free plan, so this needs a decision, not a quick fix. |
| S13 | The page description, share text and share image still say "2025 & 2026" and "Priced below MSRP", and the share image (`lightBeeX-2.png`) is a 2025 bike. The sitemap video titles say "2025/2026". | This is what Google and link previews show. It was left out of the minimal cleanup. |
| S14 | `CLAUDE.md` is 287 lines. It also says `legacy/` is identical to the live site, which stops being true once `legacy-live` is published. | Already on your fix list (part 2, item 4). Also add a line that the live branch now differs from `legacy/`. |
| S15 | The "live copy" on port 8080 (started 2026-12-04 21:48) still runs the step 1 build: its page says "The bikes arrive in step 2." | Not public, but it is stale. Stopping or restarting it needs your yes (rule 3). |
| S16 | Pressing Escape does not close any pop-up on the old site. | Keyboard users get stuck until they find the ×. |
| S17 | The old 404 page is 100px wider than a computer screen (a decorative glow), so it scrolls sideways. It also has no tab icon. | Small layout bug. |

## Later, when the handbook gets there

| Problem | Module |
|---|---|
| Old site breaks design rule 9: endless animations (particles, typing cursor, scrolling word strip, pulsing "YOU SAVE", floating glow), emoji as icons, three neon accent colours, music, entry gate; 27–28 bits of text under 12px; 17 phone tap targets under 32px | 8 (rebuild) |
| Policies are pop-ups with no address of their own (/shipping, /returns, /privacy, /terms) | 8 |
| Checkout that carries model and colour, saves an order, emails the customer | 7–8 |
| A page for each bike, sitemap, Search Console | 9 |
| New site: no tab icon, Astro's plain 404 page, no security headers or content security policy (fine while it is not public) | 8, 13 |
| `npm run backup`, and the browser run inside `npm run check` | 12–13 (CLAUDE.md already says these do not exist yet) |
| Stripe, Cloudflare and Maton keys as environment variables (none set yet, correctly) | 4, 7, 8 |
| Measuring what visitors do (rule 5) | 11 |
| hello@surronking.com instead of a Gmail address | 7 |
| Heavy videos (about 90 MB) and pictures | 8 |
| The name "Surron King" uses another company's brand (the handbook's business question) | talk to Dima or a professional |

## Handbook checklist

**Start here: the five rules**

| Rule | Status |
|---|---|
| 1. Project in a folder with full history | Done: `C:\Projects\surronking`, 67 commits |
| 2. Secrets never in the project, chat or Git | Done: scan of every Git version is clean; `.env` files hold settings only |
| 3. Test on a copy, never the live site | Done: stage copy (8081); the old-site update was tested on a local copy. Test payments: not yet due (Module 8) |
| 4. One change at a time | Done: one commit per change, checks before each |
| 5. Measure, then decide | Not yet due (Module 11). The old site has Google Analytics; the new site has nothing yet |

**Module 1**

| Check | Status |
|---|---|
| `claude --version` prints a version | Done (2.1.337) |
| `claude doctor` reports no problems | Yours to run: type `! claude doctor` |
| Started `claude` in a folder under `C:\Projects` | Done |
| Tried plan mode, `Esc`, `/clear` | Yours to confirm |
| `claude --resume` brought the conversation back | Done in spirit: you used `claude -c` (same idea: continue the last conversation) |

**Module 2**

| Check | Status |
|---|---|
| Files in `C:\Projects\surronking`, `git log` shows history | Done |
| `CLAUDE.md` has the starter rules | Done: word for word (checked against `docs/handbook.md` lines 1974–2029) |
| `git status` is clean | **Not done right now:** `photos-new/` is untracked (S3) |
| No passwords or keys in files or history | Done: re-checked today, all branches |
| Both handbook files in `docs` | Done: `handbook.md` and the PDF. Kept out of Git on purpose (public repo) |

**Module 3**

| Check | Status |
|---|---|
| `npm run build` and `npm start` finish without errors | Build: done. `npm start`: the copy on 8080 runs an old build (S15); the stage copy runs the current build without errors |
| `localhost:8080` lists six bikes; `/healthz` answers ok | Different by your decision: three bikes (the 2025 models removed). The current build lists them on stage; the 8080 copy is stale. `/healthz` answers ok on both |
| Bikes come from one file, every conflict settled | Done (C1–C9 in `notes/2026-12-04-product-facts/`) |
| Old site untouched in `legacy/` and still live | Done. After publishing, live will differ from `legacy/` (S14) |
| You can explain a port and `DATA_DIR` | Yours to confirm |

**CLAUDE.md rules**

| Rule | Status |
|---|---|
| 1 Secrets | Done |
| 2 Never test on live data | Done |
| 3 Ask first | Done: nothing published; the 8080 copy left alone |
| 4 Cloudflare | Not yet due |
| 5 One change, checks, proof, commit | Done |
| 6 Look first, check official docs | Done for Astro and Node earlier. Stripe docs must be checked before setting up a colour field (M3) |
| 7 Facts from `products.ts` / `policies.ts` | New site: done. Old site: not applicable (it is the old code) |
| 8 No invented reviews or claims | New site: done except M18. Old site: not done (M4–M17) |
| 9 Design | Not yet due (Module 8). The new site is plain on purpose |
| 10 Windows, Mac, Linux | Done for the app. The audit scripts here use Windows' Edge path: they are investigation tools, not app code |
| 11 Private logic on the server | Not yet relevant (no logic yet) |
| 12 One stage server, one headless browser | Done: every server and browser started today was stopped (your viewing server on 8095 is still on, as you asked) |
| 13 Investigations in `notes/` | Done (this folder) |

**Done differently from the handbook, and whether that's OK**

| Difference | OK? |
|---|---|
| Three bikes, not six | Yes: the supplier does not sell the 2025 models |
| The old site is being edited (on `legacy-live`), not left untouched until Module 12 | Yes, your decision. The 2025 bikes could not stay on sale. Keep the edits small: the rebuild is Module 8 |
| A stage copy (port 8081) exists already; the handbook brings it in later | Yes: earlier is safer |
| An extra `SITE_COPY` setting, and stage/dev can never send real email | Yes: a safety net beyond the handbook |
| Node 26 | Yes: it is the current LTS (long-term support) line |
| `docs/` is not in Git | Yes: the repo is public |
| The supplier's photos are used before Module 8 | Yes, with her permission. The pages stay plain |
