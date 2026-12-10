# Module 13 item 3: no scripts in pages, and a strict script rule (2026-12-10)

Handbook security list: "a content security policy with no inline script".

## What was checked

- The site has two scripts of its own: the visit count (`src/components/VisitReport.astro`, on
  public pages) and the contact form's "Sending…" button (`src/pages/contact.astro`). The third
  `<script>` in the code, in `src/layouts/Base.astro`, is the JSON-LD for search engines
  (`type="application/ld+json"`): data that browsers never run. It must stay in the page
  (Google reads it only from the page) and a script rule does not apply to it.
- Astro 7 copies any script under 4 KB into the page (`plugin-scripts.js`,
  `shouldInlineScriptChunk`), so both scripts were written into every page. Astro's
  `vite.build.assetsInlineLimit` may be a function; Astro uses its answer for scripts and falls
  back to its normal 4 KB rule when it answers `undefined` (`util.js`, `shouldInlineAsset`).
- Astro's own `security.csp` (a `<meta>` tag with hashes) was not needed: with no scripts in
  pages, one fixed header does it.

## What changed

- `astro.config.mjs`: `.js` files are never inlined. The scripts are now
  `/_astro/VisitReport...js` and `/_astro/contact...js`, loaded with `<script type="module" src>`.
- `src/lib/request-guard.ts`: the Content-Security-Policy header adds `script-src 'self';
  script-src-attr 'none'`: only script files from this site run; no script written into a page,
  no `onclick=` attributes, no other site's scripts. The earlier rules stay (frames, base,
  objects, forms to us and Stripe Checkout).
- `scripts/browser-check.mjs` now also fails on: a browser error message (a blocked script shows
  up there, not as a console error), a page with a script written into it (JSON-LD aside), and a
  page whose header lacks `script-src 'self'`.
- `tests/request-guard.test.ts`: the rule is there, with no `unsafe-inline`, `unsafe-eval` or `*`.

## Proof

- Deliberate mistake first (scripts left in the pages, the new rule on): the walk failed with
  "browser error (security): Executing inline script violates ... 'script-src 'self''" and "the
  page has 1 script(s) written into it".
- With the fix, on stage: `/`, a bike page, `/contact`, `/help`, `/compare`, `/team/login` and a
  404 have no script in the page and the rule in the header; `npm run check`: 0 type errors, 211
  tests, no secrets, the walk passes at phone and computer width (checkout, contact, team login).
  The stage visit counts grew during the walk, so the visit script still runs.

## Not covered

- Styles: Astro still writes small stylesheets into pages; a style rule was not asked for and
  would need hashes. Scripts are the danger; styles cannot run code.
- `npm run dev` gets the same header. Checked: its pages load only script files (`/@vite/client`, the two scripts, styles as modules), none written in. Not walked in a browser.
