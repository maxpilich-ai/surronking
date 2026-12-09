# Module 8: the design system (2026-12-07)

## The brief (owner)

The owner's three reference stores. We borrow the calm feeling only and copy nothing: no pictures,
no text, no layouts.

1. Stark Future (Stark Varg): huge photos and almost no clutter, so the bike is the star.
2. Rivian: lots of white space and simple buttons; it feels calm and expensive.
3. Arc'teryx: clean layout and clear product pages, with specs that are easy to read.

Purple is the one accent; the old pink and green are dropped.

## What was checked first

- **Photos** (`public/photos/`, 13 files):
  - 11 are cut-outs with a transparent background;
  - 2 (Light Bee X Green and Purple) have a pale lavender background, about `#f6f5fa`;
  - 4 bikes are black.

  On a dark page, black cut-outs would almost vanish.
- **The old purple** `#9b30ff` scores 3.99:1 on near-black, below the 4.5:1 minimum for text.
  It scores 4.93:1 on white.

## Decisions (owner, 2026-12-07)

1. **Light page.** Every bike photo stands on one pale "stage" (`#f6f5fa`, the same as the two
   lavender photos), so all photos look like one set.
2. **No cart.** Buy goes straight to Stripe Checkout for one bike and colour.
3. The plan was approved without changes. It covers:
   - tokens;
   - the page list;
   - the home and bike page section order (in the chat of 2026-12-07; summarised below);
   - the list of what to drop from the old site.

## Tokens (`src/styles/tokens.css`)

**Colours**, with contrast on white:

| Token | Value | Contrast | Use |
|---|---|---|---|
| page | `#ffffff` | | background |
| stage | `#f6f5fa` | | behind every bike photo |
| ink | `#111114` | 18.8 | headings and body |
| ink-soft | `#4b4b55` | 8.6 | secondary text |
| muted | `#6b6b75` | 5.3 (4.9 on stage) | labels and captions |
| line | `#d9d9de` | | borders only |
| accent | `#7a1fd6` | 7.0 (white on it 7.0) | the main button, links and the focus ring, nothing else |
| accent-hover | `#6a0dad` | 9.2 | |
| error | `#b00020` | 7.3 | form errors only |

**Type, spacing and the rest:**

- **Inter** in 400, 500 and 600, through Astro's Fonts API (Fontsource provider). Read on
  docs.astro.build 2026-12-07:
  - `fonts` is top-level since Astro 6;
  - the font is downloaded at build time and served from `/_astro/fonts/` on this site;
  - an optimised fallback is built automatically.

  The build reported "Copying fonts (3 files)".
- **Six sizes:** 14, 16, 18→20, 24→32, 32→48 and 36→56. The larger ones grow from 768 px wide.
- **Spacing:** 4, 8, 16, 24, 32, 48, 64 and 96 px.
- **Corners:** 12 px (cards and stages) and 8 px (buttons and fields).
- **Controls:** at least 48 px tall.
- **Movement:** 150 ms fades, none for visitors who turn motion off.

## Built

- `src/styles/tokens.css`: the values.
- `src/styles/base.css`: the shared pieces, built only from the tokens:
  - text styles;
  - links;
  - `.button-main` and `.button-second`;
  - `.field`;
  - `.stage`;
  - `.card`;
  - `.container` and `.section`.
- `src/components/Icon.astro`: five thin line icons drawn for the site (truck, box, mail, check,
  arrow). They are decorative, so the meaning is always in words next to them.
- `src/layouts/Base.astro`: the frame for redesigned pages (head, font, tokens, copy banner).
- `src/pages/styleguide.astro`: the private style guide.
  - It reads the colours straight from `tokens.css` and computes their contrast, so it cannot
    disagree with the tokens.
  - Stage and dev only; the live copy answers 404 (checked with a throwaway live-settings copy on
    port 8090, empty temporary data folder, deleted afterwards).
  - It is never indexed.
- `shot.mjs`: full-page screenshots at a true 390 px phone width (2x) and at 1440 px.
  - It uses the DevTools protocol, because headless Edge will not make a window narrower than
    about 500 px.
  - It scrolls through the page first, so `loading="lazy"` photos appear.

The old pages (`/`, `/contact`) keep their plain look until they are redesigned with these tokens.

## Screenshots (stage, 2026-12-07)

`node notes/2026-12-07-design/shot.mjs http://127.0.0.1:8081/styleguide <folder> styleguide`

- **390 px:** 5426 px tall, nothing wider than the screen, Inter loaded in 400, 500 and 600.
- **1440 px:** 4553 px tall.

Fixed after the first look:

- **Blank photos.** The script didn't scroll, so lazy photos never loaded. The script now scrolls.
- **A cramped truck icon.** Redrawn.

Seen, for later steps:

- **Small bikes in a tall frame.** The bikes sit small, with empty space under them, because the
  files carry their own empty margins. Trimming and framing every photo the same way is part of
  step 5 (photos).
- **Faint edges on the lavender photos.** The two lavender-background photos show a faint edge
  where their background meets the stage. Also step 5.

## The plan for the pages (approved)

- **Home, phone order:**
  1. header (logo, Bikes, Help, Contact);
  2. one large bike photo on the stage;
  3. a plain headline and "From $X, tax and shipping included";
  4. one main button;
  5. three true facts (delivery, in the box, contact);
  6. the four bikes;
  7. how ordering works in 3 steps;
  8. questions, policy links, contact.
- **Bike page:**
  1. photo on the stage (changes with the colour);
  2. name and price;
  3. colour picker;
  4. top speed, range and weight;
  5. the honest part (made to order, 4 to 8 weeks, area, returns, damage);
  6. full specs and what's in the box;
  7. questions;
  8. a fixed Buy bar.
- **Other pages:**
  - `/compare`;
  - `/shipping`, `/returns`, `/privacy` and `/terms`;
  - `/help`;
  - `/contact`;
  - `/about`;
  - order confirmation;
  - private `/styleguide`.

## Step 3: the home page and the bike pages (2026-12-07)

**Built:**

- `src/components/SiteHeader.astro`: the business name as plain text, never the Surron logo, plus
  three links: Bikes, Help and Contact. Help points to the home page questions until `/help`
  exists.
- `src/components/SiteFooter.astro`: contact details and `about.independentText`, new in
  `policies.ts`: "Surron King is an independent seller, not a Surron dealer." It follows from the
  owner's rule of 2026-12-05.
- `src/lib/specs.ts`: `keyNumbers` (top speed, range, weight) and `specRows`, moved out of the old
  home page and shared. Tested in `tests/specs.test.ts`; every value comes from `products.ts`, and
  "up to" and "peak" appear only when the supplier says so.
- `/`, the home page in the approved order:
  1. photo;
  2. headline with "From $3,100, tax and shipping included";
  3. one main button;
  4. three facts;
  5. the four bikes;
  6. how ordering works;
  7. questions as `<details>`, which work without JavaScript.
- `/bikes/<slug>`, one template for all four bikes:
  1. photo on the stage;
  2. name and price;
  3. colour picker (radio buttons; CSS swaps the photo, no JavaScript);
  4. the three key numbers;
  5. the honest part, using the policies' own words;
  6. specs and "In the box";
  7. questions;
  8. a Buy bar fixed to the bottom of the screen.

  The page is one form, so the chosen colour goes with Buy. An unknown slug gives 404.
- `/checkout`: **temporary** until step 6. It takes no payment and saves nothing; it repeats the
  bike and colour picked, checked against `products.ts`, and points to email and the contact
  form. Tested: Carbon Black → "You picked the 2026 Surron Ultra Bee X HP in Carbon Black, $5,900";
  a made-up colour → "No bike was picked".

**Review loop.** Screenshots at 390 and 1440 with `shot.mjs`, which now waits only for visible
photos, at most 10 s. Before that, the hidden colour photos never load, and the script waited
forever.

Fixed after the first round:

- **The Ultra Bee photos carry their own tan gradient box,** which clashes with the stage. The top
  photo is now the Light Bee X2 (a clean side-view cut-out). The Ultra Bee photos are for step 5:
  cut out, or new files from the supplier.
- **Icons were purple.** They are ink now: purple is only for the main button, links and focus.
- **Doubled gaps between sections.** Fixed with `.section + .section`; the footer's extra margin is
  removed.
- **Awkward text.** "4 2026 models" became "4 bikes, all 2026 models"; "Range, up to 71 miles"
  replaced a range number that wrapped.
- **A small top photo on a computer.** The photo column is now 3/5 of the width.

`picker-check.mjs`: clicking Carbon Black shows exactly that photo, and the form sends
`colour=Carbon Black`.

On a phone, the first screen shows: photo, name, price, the colour buttons and the Buy bar.

## Step 3b: the photo backdrop (2026-12-08)

The owner found the pages "a bit bland" and liked the Ultra Bee photo's brown-to-white fade. Two
versions were built on stage and screenshotted: **A**, the same fade behind every bike, and **B**,
plain for all. **The owner picked A.**

- `--stage-fill` in `tokens.css` is the fade, measured from the supplier's Ultra Bee file
  (`notes/2026-12-07-photo-cutouts/`). `.stage` uses it. It is a photo backdrop only, never behind
  text, buttons or panels; purple stays the one accent.
- The Ultra Bee photos had the fade baked in, and the Light Bee X green and purple a lavender
  square. Both are cut out, so every bike stands on the same backdrop.
- The bike card's hover no longer changes the stage colour (it would hide the fade).
- Still for step 5: the Ultra Bee sits smaller in its frame; trim and frame every photo the same way.

## Step 4: the other pages (2026-12-08)

**Built** (stage, screenshots at 390 and 1440 with `shot.mjs`):

- `src/layouts/Page.astro`: header, page title with an optional lead line, content, footer.
- `src/lib/help.ts`: every customer question and answer, built from `policies.ts`. The home page,
  the bike pages and `/help` pick from it, so an answer reads the same everywhere. One change on
  the home page: "Is there a warranty?" now also gives the defective-parts rule, as the bike pages
  already did.
- `src/components/Questions.astro`: the open/close question list (was copied in two pages).
- `.prose` in `base.css`: headed sections of running text.
- `/shipping` and `/returns`: the supplier's rules, word for word from `policies.ts`. New there:
  `delivery.madeToOrderText`, the owner's own sentence from the old site's shipping policy.
- `/help`: every question, grouped (tested: each exactly once).
- `/about`: the owner's words and `about.independentText`.
- `/compare`: one row per spec, one column per bike. Each value is the bike page's own text
  (`compareRows` uses `specRows`; tested). Numbers only, no "best" labels. "Not given" where the
  owner has given no figure. On a phone the table scrolls sideways with the spec names fixed.
  Equal columns, so every photo box is the same size.
- `/contact`: same form and server logic, now on the design system (`.field`, `.button-main`).
  Tested on stage: a bad entry gives 400 and the three field messages; a good one gives 303 and
  the thank-you text; the stage copy printed the email, sent nothing.
- Header: Help goes to `/help`. Footer: links to Compare, Shipping, Returns, Help, About.

**Not built yet:** `/privacy` and `/terms`. The old site's texts don't fit the new site (they
mention a newsletter, cart cookies, and "orders outside the United States, contact us"). Drafts
for the owner: `notes/2026-12-08-privacy-terms/DRAFT.md`.

**Found:** rebuilding while the live copy runs breaks pages it hasn't loaded yet: the server
loads page files on first visit, and the build replaces them. On 2026-12-08 the live `/contact`
answered 500 for this reason. Until the stage copy has its own build folder: don't run
`npm run build` while the live copy runs, or restart live straight after (with the owner's yes).

## Step 7: the review loop (2026-12-08)

Screenshots of the home page and the Hyper Bee page at 390x844 and 1440x900, full page
(`shot.mjs`, cut up with `slice.mjs`) and as a visitor sees them after scrolling
(`scrollshots.mjs`, which shows the sticky Buy bar and photo where they really are).
Before/after pictures: `compare.mjs`. Page weight on a phone: `weight.mjs`.

What would make a careful buyer hesitate, worst first:

1. **Bike page, computer:** the photo only stayed in view beside the short top part; further
   down, Specs sat alone on the left with the right half empty. **Fixed:** Specs and "In the
   box" moved into the right-hand column, so the photo stays beside them (phone order unchanged).
2. **Hyper Bee photo** is angled and larger than the three side views (home grid and its page).
   **Owner:** side-view photos to come in `photos-new/`.
3. **Home, "How ordering works":** step 2 was titled "We order it for you" but talked about the
   carrier. **Fixed:** step 2 = made to order + the order email; step 3 = tracked delivery + the
   carrier booking (`policies.ts`).
4. **Home headline, computer:** broke into four ragged lines ("bikes," alone). **Fixed:** text and
   photo get equal width; headings wrap in balanced lines (`text-wrap: balance`, base.css).
5. **Bike page, phone:** the Buy bar was three lines (12% of the screen), repeating the page
   title. **Fixed:** the bike name shows in the bar only from 48rem up; speed, range and weight
   now show above the bar on the first screen.
6. **Stripe's payment page** uses Stripe's black and yellow, not our purple. **Owner:** Stripe
   Dashboard, Branding.

Checklist (handbook Module 8, "Check it worked"):

- First phone screen: bike photo, what we sell, the price, one button; nothing pops up. Yes.
- No music, moving background, emoji icons or anything floating over a button. Yes (the sticky
  Buy bar sits at the bottom and covers no button).
- Each bike has its own address and its photo changes with the colour. Yes.
- Policy pages at /shipping, /returns, /privacy, /terms. Yes (200).
- A test purchase on stage creates the right order and prints both emails. Yes
  (`notes/2026-12-08-stripe-checkout/`).
- Home page under 1 MB on a phone: **760 KB** at 3x after scrolling to the end (photos 661 KB,
  font 72 KB, page 22 KB, CSS 5 KB). A bike page: 229 KB.
- Five-second test with someone new: **the owner's to do.**

The dev server's toolbar is switched off (`astro.config.mjs`) so it can't cover screenshots.
