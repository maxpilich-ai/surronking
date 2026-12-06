# Handbook check (2026-12-05/06)

The owner asked for two things:

- Compare the project with the private handbook (`docs/handbook.md`, kept out of Git).
- Go through the handbook's "Your site today" review of surronking.com (made 2026-12-01) and give each problem a status.

The old site was checked on the `legacy-live` branch at commit 2c95fb1. That branch is not published: nothing goes live until the owner says the whole project is finished. The new site was checked on `main`.

How each item was checked:

- by searching the old site's files;
- by headless Edge at the 11 bug-check sizes (`../2026-12-06-bug-check/`);
- by a separate measurement of the entry gate before "Enter Site" at those 11 sizes plus two phones held sideways (568x320, 844x390).

## 1. "Your site today": every problem, with its status

Statuses:

- **Fixed**: done on `legacy-live` (live once published) or not an issue on the new site.
- **Planned**: the handbook module where it gets done.
- **Owner**: a decision or setting only the owner can make.

### The first ten seconds

| Problem | Status |
| --- | --- |
| Entry gate: two boxes to tick before seeing a bike | Planned, Module 8 (the new site has no gate) |
| The legal text under the button is cut off | Partly fixed. On computers and upright phones the gate fits, and the text is a box that scrolls: it works, but looks cut off. On a phone held sideways the box was taller than the screen and could not be scrolled. Fixed in 2c95fb1. The gate goes away in Module 8. |
| Music starts by itself after Enter Site | Planned, Module 8 (removing it is visible to visitors: owner's yes first) |
| No bike, price or "what we sell" on the first screen | Planned, Module 8 |
| Badge beside the headline instead of above it | Planned, Module 8 |
| Emoji used as icons | Planned, Module 8 |
| Cart, chat and music buttons float over the page | Partly fixed: the chat is gone. The cart and music buttons: Module 8 |
| Phone: empty black area where the bike should be | Planned, Module 8 |
| Phone: headline letters run into each other | Planned, Module 8 |
| Phone: music button covers the colour picker and Buy | Planned, Module 8 |
| Phone: arrow, cart and chat buttons cover text | Partly fixed (chat gone). The rest: Module 8 |

### The look

| Problem | Status |
| --- | --- |
| Over 70 animations, gaming look | Planned, Module 8 |
| Three neon colours | Planned, Module 8 (one accent colour) |
| Small photos with mixed backgrounds and angles; two bikes shared one photo | Partly fixed: every bike now shows the supplier's photo of the chosen colour, and no two bikes share one. Size and style: Module 8 |
| Phone page about 26 screens tall; six cards in a 4 + 2 layout | Partly fixed: four bikes now. Length: Module 8 |

### Trust: the page argued with itself

| Problem | Status |
| --- | --- |
| "Tested before it ships" vs ships straight from the supplier | Fixed (claim removed) |
| "Surron's supply chain" vs "not an authorized dealer" | Fixed. "Supply chain" is left only in the legal delay clauses. The site never calls us a dealer. |
| "Arrives Perfect, Guaranteed" vs "as-is, no warranty" | Fixed. The supplier's 12-month limited warranty, 30-day defective-parts rule and 7-day returns rule now appear once each in the terms. The "as-is, no warranty" lines are gone; only "this website is provided as-is" remains, which is about the website. |
| "Since 2024" vs "a new company" | Fixed ("Since 2024" removed) |
| Reply times: 2 hours / 30 minutes / instantly | Fixed (all removed; "2 hours" is now only a charging time) |
| Scripted chat calling itself AI and offering PayPal | Fixed (chatbot removed) |
| "Legal everywhere" vs "depends on your location" | Fixed (removed) |
| Blog specs contradicted the home page | Fixed (blog rewritten from `products.ts`; `../2026-12-06-bug-check/blog-numbers.ts` checks it) |
| "4 options" of colour vs three swatches | Fixed (removed) |

### How the store works

| Problem | Status |
| --- | --- |
| The chosen colour does not reach the payment | Worked around: each bike says "You'll confirm your colour at checkout", and the owner added a colour question to all four Stripe Payment Links (2026-12-05). Proper fix: model and colour carried into a Stripe Checkout Session, Modules 7 and 8 |
| Two bikes in the cart open two payment tabs | Fixed: one bike per order (the cart says so) |
| Policies are pop-ups with no address of their own | Planned, Modules 7 and 8 (`/shipping`, `/returns`, `/privacy`, `/terms`) |
| Personal Gmail in the code (base64) and a phone number on the page | Planned, Module 7 (own form handling, `hello@surronking.com`) |
| Customers write to a free Gmail address | Planned, Module 7 |

### Speed and weight

| Problem | Status |
| --- | --- |
| Card photos 2.2 MB, largest 934 KB | Partly fixed: the first photo on each card now adds up to about 1.3 MB. The two Ultra Bee photos are still PNGs of about 0.9 MB each, and two Light Bee X colours about 0.3 MB each. Module 8 |
| Videos of 41, 26 and 24 MB and a 3.3 MB music file | Videos fixed: removed with their files (`legacy-live` aee8705), because their source is unknown. Music: Module 8 |
| One 5,800-line file | Planned: the new Astro site replaces it (Modules 3 to 8) |

### Being found

| Problem | Status |
| --- | --- |
| No page for each bike | Planned, Modules 8 and 9 |
| Search Console never verified (placeholder) | Planned, Module 9 |
| Title "Electric Bikes That Hit Different" | Fixed: "2026 Surron Electric Bikes, Made to Order \| Surron King" (both sites) |
| Sitemap said July 1 | Fixed (2026-12-05) |
| No `llms.txt` | Planned, Module 10 |
| `http://` does not send visitors to `https://` | Fixed: the owner turned on "Enforce HTTPS" in GitHub Pages (2026-12-05). After the move to Cloudflare (Modules 5 and 6) Cloudflare does it. |

### How it is built and hosted

| Problem | Status |
| --- | --- |
| Static hosting: no orders, logins or own email | In progress: Module 3, steps 1 to 5 of the Astro app done |
| Files last changed July 28 | Changes on the next publish (none until the owner says the project is finished) |

### Business questions (for the owner, with an adviser)

- The "Surron" name.
- Claims. The handbook names four: "below MSRP", "tested before it ships", "legal everywhere" and "taxes included" worldwide. All four are gone. "Taxes included" is now only true for the US, because we ship to the US only (Stripe set to US-only shipping, 2026-12-05). The owner also had these removed (`legacy-live` 4cfa1b5): "Shipping worldwide", "Fast Support", "In most areas you don't need a motorcycle license", the "community" lines, "exclusive deals", "future of urban mobility" and the dealership-markup story.
- Stripe's rules for taking payment 4 to 8 weeks before delivery.
- Battery shipping rules and customs.

## 2. Where the project differs from the handbook

Checked by reading the handbook modules and the files named.

### Important

1. **Pushing.** The handbook (Module 13) says "every commit is on GitHub. Push every day you work."
   - On 2026-12-05 the owner had `main` pushed as a backup. It does not change the site: GitHub Pages serves `legacy-live`, and the live page was checked to match it byte for byte.
   - `legacy-live` stays unpushed until the owner says the whole project is finished, because pushing it publishes the site.
2. **The colour does not go through checkout.** The handbook (Module 8) uses a Checkout Session made by the server. Until then: Stripe asks for the colour (see above).

### Medium

3. **The stage copy is weaker than Module 12 describes.**
   - Module 12 wants stage built into its own folder.
   - It also wants the live keys removed from its environment when it starts.
   - Today stage runs the same `dist/` with the same environment. It is protected only by its own data folder and `MAIL_MODE=log`.
   - This matters once there are keys the code uses: Stripe, Maton (Module 7).
4. **The secret scan does not look at `dist/client`.** Module 12 asks for a scan of "the files that go to browsers". The scan covers files Git would publish plus the `.env.*` files.
5. **Missing commands:**
   - `npm run backup` and the browser run in `npm run check` do not exist yet. `CLAUDE.md` says so.
   - `BACKUP_DIR` is used nowhere, and `ALLOWED_SETTINGS` would refuse it in a `.env` file.
   - Module 13 also asks for a monthly restore test.
6. **These notes are dated 2026-12-06.** That is the folder name the owner gave for the bug check. The work was done on 2026-12-05 and 2026-12-06.

### Small, or chosen on purpose

7. Choices made on purpose, each recorded where it was made:
   - four 2026 bikes instead of six;
   - `docs/` kept out of Git;
   - fixes made on `legacy-live` while the new site is built;
   - the `SITE_COPY` setting;
   - backups through `node:sqlite`'s `backup()`;
   - Node 26 rather than the LTS.
8. No `scripts/` folder yet. Rule 10 puts OS-specific code there. Today's Windows-only helpers are one-off notes scripts (Edge path) and are not part of the app.
9. Photos have no smaller sizes for phones (`srcset`): Module 8.
10. `.gitignore` did not block database or key files. Fixed in ab8326a (`*.db`, `*.db-wal`, `*.db-shm`, `*.sqlite*`, `*.pem`, `*.key`, `*.p12`, `*.pfx`).
11. "The most powerful bike we sell" (Ultra Bee) is true only by a small margin: 24.5 kW in Turbo against the X2's 24 kW peak. A test checks it, so it fails if the numbers change.
12. "Surron King", the store name, is typed into the new page's title. Rule 7 covers facts, not the store's name, but a `storeName` constant would be tidier.

## Changed in this step

- `legacy-live` 4cfa1b5: the owner's list of unproven claims removed; "we ship to the United States only".
- `legacy-live` a5fccc9: the eight unused Google photos deleted.
- `legacy-live` 75e231e: "check-in emails", "Infinite range of possibilities" and the footer symbol removed.
- `legacy-live` aee8705: the three videos (source unknown) removed from the page, the sitemap and the branch.
- `main` 47ee8c6: US-only shipping in `policies.ts`, with tests.
- `main` 74a10cb: the "in stock" test could never fail. Fixed.
- `legacy-live` 2c95fb1: the entry gate fits and scrolls on a phone held sideways.
- `main` ab8326a: `.gitignore` blocks stray database and key files.

## Scripts

`gate-probe.mjs` (in this folder): opens the old home page in headless Edge at each size and measures the entry gate before "Enter Site".
