# Supplier photos added on 2026-12-05 (evening)

The owner's supplier sent these photos with permission. The originals stay
in the owner's git-ignored `photos-new/` folder.

## What was checked

Sizes of every file in `photos-new/`, and each photo looked at to confirm it
shows the bike and colour its file name says.

| Original | Size | Used as | Size on the site |
|---|---|---|---|
| `lbx-2026-black.png` | 4800 x 2760, 3.9 MB | `lbx-2026-black.webp` | 1200 x 690, 47 KB |
| `hyper-bee-2026-yellow-black.png` | 1126 x 756, 760 KB | `hyper-bee-2026-yellow-black.webp` | 1126 x 756, 128 KB |
| `hyper-bee-2026-black-blue.png` | 1126 x 756, 785 KB | `hyper-bee-2026-black-blue.webp` | 1126 x 756, 134 KB |
| `hyper-bee-2026-black-green.png` | 1126 x 756, 716 KB | `hyper-bee-2026-black-green.webp` | 1126 x 756, 122 KB |
| `light-bee-x2-*.png` (4) | 3192 x 2188, about 3 MB | `light-bee-x2-*.webp` | 1200 x 823, about 120 KB |

WebP keeps the transparent background and is about a sixth of the size. The
same files go into `public/photos/` (new site) and the `legacy-live` branch
(old site).

## What they show (for swatches)

- Light Bee X **Black**: black bike with yellow graphics, on a light grey
  rounded background. Replaces the White stand-in.
- Hyper Bee **Yellow**: yellow plastics with black. **Blue**: black with
  teal-blue (and pink) graphics. **Green**: black with lime-green plastics.
  The supplier's names are Yellow, Blue, Green; the two-colour swatches show
  the main colour and black.
- Light Bee X2: the frame colour differs per photo (white, brown-grey,
  black with yellow graphics, olive green); plastics are black or white.

Swatch hex values were picked by eye, helped by `resize.mjs`'s colour
sampling (it averages the strongly coloured pixels, which mostly finds the
graphics, so the eye wins).

## Script

`resize.mjs`: `node resize.mjs <in.png> <out.webp> <width> [quality]`. Uses
headless Edge's canvas, so no image library is needed. Quality 0.88 was used.
