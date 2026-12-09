# Photo framing (Module 8, step 5, 2026-12-08)

**Checked.** Every photo sits in a 3:2 box on the page. The Light Bee X photos (made earlier today,
`notes/2026-12-08-light-bee-x-photos/`) set the standard: 1200×800, the bike 876 px wide (73%),
centred, the tyres' lowest point on row 648 (19% from the bottom). Before this step:

| Bike | File | Bike width in the 3:2 box |
|---|---|---|
| Light Bee X2 | 1200×823 | about 73%, standing a little higher |
| Ultra Bee X HP | 1120×640 cut-out | about 60%: looked small |
| Hyper Bee | 1126×756, angled view | waiting for the owner's side views |

**Done.** `frame.mjs` puts the Light Bee X2 (from the owner's full-size originals in
`photos-new/`, bike about 2,400 px wide) and the Ultra Bee (from the cut-outs, bike 670 px wide)
on the standard canvas, one scale per model so colours never zoom. New files:
`light-bee-x2-<colour>-v2.webp` and `ultra-bee-2026-<colour>-v2.webp`.

The Ultra Bee had to be enlarged 1.3 times (its only source is small), so at full size it is a
little softer than the others; at page size it looks sharp. A larger supplier file would fix it.

Looked at side by side on the fade (`notes/2026-12-07-photo-cutouts/preview.mjs`): same size, same
ground line. Every photo still has see-through edges (`audit.mjs`).

**Hyper Bee:** when the owner's side views arrive in `photos-new/`, cut them out if needed and add
them to `frame.mjs`.

## Phone sizes

A 390-wide phone screen at 2x needs about 800 pixels, but every photo was 1200 wide.

- `sizes.mjs` makes an 800-wide copy, `<name>-800.webp`, of every 1200-wide photo listed in
  `products.ts` (10 files). In total they are 823 KB against 1,635 KB for the full-size files:
  about half.
- `photo()` in `products.ts` adds `small` for every 1200-wide photo;
  `tests/products.test.ts` checks each copy exists.
- `src/components/BikePhoto.astro` gives the browser both files (`srcset`) and how wide the photo
  is shown (`sizes`). The home page, bike pages and `/compare` all use it. The browser picks 800 on
  phones and 1200 on large screens.
- Checked on the dev server: the home page's top photo and three cards offer both files. The Hyper
  Bee, still 1126 wide, has one until its new photos arrive.

**When the Hyper Bee side views arrive:** cut out if needed, add to `frame.mjs`, point
`products.ts` at the `-v2` files, run `sizes.mjs`.

The four old Light Bee X2 files (`light-bee-x2-<colour>.webp`, 1200×823) were deleted with the
owner's yes (2026-12-08); `frame.mjs` makes the `-v2` files from the originals in `photos-new/`.
