# Full bug check of both sites (2026-12-05/06)

The owner's step 6: check both sites in headless Edge at 11 screen sizes, fix every bug, one commit per fix. Never submit a form or pay. The checks used the local copies only:

- the old site: the `legacy-live` worktree, served by `python -m http.server 8095`;
- the new site: the stage copy, `npm run stage` on port 8081, with its own data and `MAIL_MODE=log`.

Nothing was published.

## Sizes

| Group | Sizes |
| --- | --- |
| Phones (touch) | 320x568, 390x844, 430x932 |
| Tablets (touch) | 768x1024, 1024x768, 1024x1366 |
| Desktop | 1280x800, 1440x900, 1920x1080, 2560x1440, 3840x2160 |

The entry gate was also measured on two phones held sideways (568x320, 844x390) with `../2026-12-06-handbook-check/gate-probe.mjs`.

## What was checked

`bugcheck.mjs` checks the old home page, `/blog.html` and `/404.html`, plus the new home page.

**At every size:**

- sideways scrolling and content past the screen edge;
- cut-off text, overlapping text and images;
- broken images;
- every link (local files load, `#anchors` exist);
- every `onclick` calls a function that exists;
- console errors and failed requests.

**Old home page:**

- Every fact on every bike card is checked against `products.ts`.
- Every colour is clicked; its photo and description must match.
- Every BUY NOW link is checked.
- Each bike is added to the cart and its checkout link checked.
- The cart drawer opens and closes.
- Every FAQ answer and policy pop-up opens and closes.
- The phone menu opens and closes, and scrolling must work again afterwards.
- The review stars and the bike list in the review form are checked.

**New home page:**

- The facts are checked against `products.ts`.
- The colour picker is checked.
- `/healthz` answers.

**Safety:**

- Stripe, FormSubmit and Google are blocked.
- `window.open` only records the address.
- Form submits are cancelled.
- Nothing is typed into a form, and no submit or newsletter button is pressed.

**Database:** `db-check.ts` looks at the stage database without changing it. It found schema version 1, WAL mode, integrity ok, and one `meta` table with 1 row.

**Blog numbers:** `blog-numbers.ts` checks every number on the old blog against `products.ts` and `policies.ts`.

## Bugs found and fixed (one commit each, not published)

| Bug | Where | Fix |
| --- | --- | --- |
| Phone cart drawer sat half on screen when closed; its CHECKOUT button could end up below the screen | old site, phones and 768 tablet; live since the launch on 2026-02-20 | `legacy-live` a17afae |
| FAQ answers stuck out of their box on phones | old site, phones; live since launch | `legacy-live` 0984178 |
| 404 page asked for a favicon that doesn't exist (console error) | old site | `legacy-live` c6d0571 |
| 404 page scrolled sideways by 100px (decorative glows) | old site, 1280 and wider | `legacy-live` 6b06ff3 |
| New site asked for `/favicon.ico`, which doesn't exist | new site | `main` aee20a8 |
| Entry gate taller than the screen on a phone held sideways; heading and bottom unreachable | old site, 568x320 and 844x390 | `legacy-live` 2c95fb1 |

Bugs in the checking script itself were fixed in the script, not on the sites:

- closed FAQ answers and screen-reader-only labels counted as cut off;
- corner badges and decorative glows counted as overlaps;
- requests the script blocked on purpose counted as failures;
- the cart was measured while it was still sliding.

## For later (Module 8, information only)

- About 36 pieces of text under 12px on phones.
- About 14 tap targets smaller than 24px.
- The old home page is 12,000 to 17,500 px tall.

## Final run

After the owner's later changes (supplier warranty and returns rules, titles and share image, claims removed, US-only shipping, old photos deleted), the full run was repeated: **0 problems** on all 4 pages at all 11 sizes (44 page and size pairs). Details are in `report.md`.

## Files

- `bugcheck.mjs`: the check. Run it as `node bugcheck.mjs <old base URL> <new base URL> <out folder> [size names]`. It writes `report.md` and screenshots to `shots/`.
- `report.md`: the last run's report. Email addresses and phone numbers are blanked.
- `shots/`: full-page screenshots. Git-ignored, because they show the contact section.
- `db-check.ts`: the read-only database check (`node db-check.ts <path to surronking.db>`).
- `blog-numbers.ts`: the blog number check.
