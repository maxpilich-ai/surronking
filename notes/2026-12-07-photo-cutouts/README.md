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
