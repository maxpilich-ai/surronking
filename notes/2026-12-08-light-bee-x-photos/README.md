# New Light Bee X photos (2026-12-08)

The owner put four new 2026 Light Bee X photos in `photos-new/`: `lbx-2026-white-new.png`,
`-black-new`, `-green-new`, `-purple-new`. Asked: cut the bikes out, line all four up so switching
colours doesn't zoom or shift, match the other bikes' framing, and put them on the same fade.

## Checked

- All four are 4800×2760 screenshots with see-through rounded corners. The background is exactly
  rgb(246, 245, 250), with no noise at all. The corners' smoothing is up to 6 away from it.
- The White bike's pale frame is 37 or more away from the background, so a strict rule keeps it.
- The floor shadow is the background evenly darkened (all three colour channels by the same
  amount).
- The bikes are nearly the same size in all four: 2,745 to 2,764 pixels wide (0.7% apart), but
  they stand at different heights: the lowest tyre point is on row 1,891 to 1,957.
- Framing of the other bikes in the 3:2 photo box: the Light Bee X2 photos are the cleanest
  reference: the bike is 73% of the box's width, its lowest point 19% from the bottom. The Hyper Bee
  photos are angled (new ones coming), and the Ultra Bee sits small (step 5).

## Done: `lbx-photos.mjs`

`node notes/2026-12-08-light-bee-x-photos/lbx-photos.mjs` (add `--measure` to only measure):

1. **Background:** pixels within 6 of the lavender (or see-through), in a patch touching the edge
   or of 30+ pixels (seen through the wheels and frame).
2. **Shadow:** near the tyres' lowest point, pixels that are the lavender evenly darkened become
   see-through black, so the shadow sits softly on the fade.
3. **Outline:** pixels touching the background get soft edges (part lavender removed).
4. **Lining up:** one scale for all four (from their average width), each centred, tyres on the
   same row. Output 1200×800 (3:2, the photo box's shape), bike 876 px wide, tyres at row 648.

Wrote `public/photos/lbx-2026-{white,black,green,purple}-v2.webp`, 1200×800, about 145–150 KB
each. `products.ts` uses them. `notes/2026-12-07-photo-cutouts/audit.mjs`: every photo has
see-through edges. Looked at on the fade with `notes/2026-12-07-photo-cutouts/preview.mjs` and
zoomed in: no lavender left, the fade shows through the spokes, the White's frame is whole.

The old Light Bee X photo files were deleted with the owner's yes (2026-12-08).
