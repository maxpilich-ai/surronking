# Real-world phone audit (2026-12-10)

Owner: "The color flicker should have been caught. Run one more audit focused on real-world
conditions: slow 4G and 3G throttling on every click, tap and page change, in Safari's engine at
iPhone sizes. Check every interaction for blank moments, jumps, late images and slow responses."

## How

`real-world.mjs` (stage only) drives Playwright's WebKit at iPhone SE (375), 13/14/15 (390) and
Pro Max (430) widths, on slow 4G (150 ms, 1.6 Mbps) and a weak 3G (400 ms, 400 kbps). WebKit
can't throttle by itself, so every response is held back by round trip + size / speed, with the
cache off (worst case). A recorder in the page takes ~60 snapshots a second: images in view but
not drawn, blocks moving after they first show, font state. Covered: every page opened directly,
home → bike, every color on every bike tapped while loading and after, a question, Buy (up to
the moment the browser heads to Stripe), header and footer links, Back, the contact form empty
and filled (stage logs mail only). `full-run.log` is the last full run (6 runs, all sizes).

## Found and fixed (commit df6de38)

1. **Color tapped while the page loads showed an empty spot** until that photo arrived (up to
   2 s on 3G, 4.8 s for the Ultra Bee). Now the photo on screen stays until the tapped one is
   ready, and the tapped one downloads first. Other colors download at low priority, after the
   main photo.
2. **Buy showed nothing for 1.4–1.8 s** while checkout was prepared. It now says "Opening
   checkout…" at once and ignores repeat taps (like Send on the contact form). Full run: no slow
   taps left.
3. **The page jumped when the site font arrived late** (on 3G about 1.8 s in: the bike name
   rewrapped, 37 px). The font is now `font-display: optional`: it never swaps in after the page
   shows.

## Left as is (judgment calls for the owner)

- **The main photo takes time on a first visit**: 0.5–0.7 s on slow 4G, 2.5–2.8 s on 3G; the
  Ultra Bee 1.3 s and 5.2 s, because its photo file is twice the size (259 KB; phones at 3x pick
  the 1200-wide file). Options: shrink the Ultra Bee photo files, or let phones take the
  800-wide files. Both trade some sharpness for speed.
- **A small reflow in the first 0.1 s** after the page first shows on a first visit (26–42 px,
  mostly at 375 px): the font's short wait, while text is still hidden. Not visible as a late
  jump; the fallback font would have to match Inter exactly to remove it.
- A color tapped before **any** photo has arrived still shows the empty stage until one does:
  there is nothing to keep showing.

## Follow-up: phone copies of every bike photo (owner, 2026-12-10)

Owner: "keep the full one for computers, but serve a smaller copy to phones. Same for every bike
photo if it helps." Phones (under 48rem wide) now always get the 800-wide copy, whatever their
screen density; computers and tablets choose as before. The Hyper Bee got 800-wide copies (made
with `notes/2026-12-05-supplier-photos/resize.mjs` from the photos already on the site).
`phone-photos.mjs`: at iPhone SE and Pro Max sizes only 800-wide files download; a computer gets
the full ones. Main photo on 3G at iPhone size, page shown to photo there: home 1.2 s (was 2.5),
Hyper Bee 1.7 s (2.5), Light Bee X 1.4 s (2.8), Ultra Bee 2.5 s (5.2). The owner chose to leave
the small first-load shift.
