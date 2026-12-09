# Photo cut-outs (2026-12-07)

**Checked.** Two kinds of supplier photo didn't sit well on the stage:

- **The Ultra Bee X HP (Desert Brown, Carbon Black)** has a see-through tan layer over the whole
  photo, the same across each row, solid at the top and clear at the bottom.
- **The 2026 Light Bee X (Green, Purple)** has a lavender square, rgb(246,245,250), around the bike.

**Found and done.** `cutout.mjs` (run with `node notes/2026-12-07-photo-cutouts/cutout.mjs`):

- **Ultra Bee:** for each row it measures the layer's colour and strength, then subtracts it
  ("un-blends") instead of tracing round the bike, so the spokes stay see-through. Formula, with
  `a` the pixel's alpha, `ab` the layer's alpha, `B` its colour and `C` the pixel's colour:
  `af = (a − ab)/(1 − ab)`, `F = (C·a − B·ab·(1 − af))/af`. It also prints the layer as it looks
  over white: #d4ac8c at 0%, #d6b49b 10%, #dac2b1 25%, #e3d9d1 50%, #efeceb 75%, #ffffff 100%.
  These are `--stage-fill` in `src/styles/tokens.css`.
- **Light Bee X:** lavender patches are removed if they touch the edge or are at least 150 px; the
  near-white floor shadow counts as background; the bike outline gets soft edges. The originals are
  small, so edges are slightly rough when zoomed in.

**Changed.** New files in `public/photos/`: `ultra-bee-2026-desert-brown-cutout.webp`,
`ultra-bee-2026-carbon-black-cutout.webp` (1120×640, about 160 KB each, from about 900 KB),
`lbx-2026-green-cutout.webp`, `lbx-2026-purple-cutout.webp` (720×720, about 48 KB). `products.ts`
points to them; the originals stay. The owner may get proper cut-outs from the supplier (Shirley);
if they arrive in `photos-new/`, they replace these in step 5.

## 2026-12-08: Light Bee X Black, and every photo checked

The owner asked for the Light Bee X Black to sit on the fade like the others, and for every photo
to be checked for the same problem.

- **`audit.mjs`** checks every photo `products.ts` uses: a photo that sits cleanly on the fade has
  see-through edges. Before: only the **Light Bee X Black** failed (97% of its edge was solid
  lavender). All the others passed: the Light Bee X White, Hyper Bee and Light Bee X2 photos were
  already cut out by the supplier. The Green and Purple's few solid edge pixels are the tyre and
  shadow touching the photo's edge. After: every photo passes.
- **`cutout.mjs`** now also cuts out the Black (`lbx-2026-black-cutout.webp`, 1200×690), the same
  way as the Green and Purple.
- The Black's original has tiny grey marks in its four corners. `cutout.mjs` now clears small
  solid specks (under 100 pixels) touching the picture's edge. On the Green and Purple this also
  removed 2 and 4 leftover pale-grey background pixels on the left edge; nothing else changed.
- **`preview.mjs`** puts cut-outs on the fade side by side, to look for leftover background. The
  Black and Green were checked this way: no lavender left, including inside the wheels.
- Not a test in `npm test`: the photo library (`sharp`) is not one of the project's own
  dependencies, only Astro's.

## 2026-12-08: Light Bee X cut-outs replaced

The owner supplied new Light Bee X photos (`notes/2026-12-08-light-bee-x-photos/`). With the
owner's yes, the old Light Bee X files were deleted from `public/photos/`: `lbx-2026-white.webp`,
`lbx-2026-black.webp`, `lbx-2026-green.png`, `lbx-2026-purple.png` and the three `-cutout.webp`
files. `cutout.mjs` now only makes the Ultra Bee cut-outs; `unsquare()` stays for the record.
