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
