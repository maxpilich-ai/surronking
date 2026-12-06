# Official specs check (2026-12-05)

## What was checked

On 2026-12-05 the owner gave the official specs for the three 2026 bikes, plus two
spec sheets from the supplier in `photos-new/` (not committed):

- `spec-sheet-light-bee-x-2026.png` (258 × 360 pixels)
- `spec-sheet-hyper-bee-2026.png` (360 × 359 pixels)

Both files are tiny. `zoom.sh` makes enlarged crops with headless Edge so the
numbers can be read. Every figure the owner gave was compared with the sheet,
converting km/h to mph (× 0.6214), km to miles (× 0.6214) and kg to lbs (× 2.2046).
There is **no spec sheet for the Ultra Bee X HP**, so its figures are the
owner's and could not be checked.

## Light Bee X (2026)

| Owner's figure | Spec sheet | Converted | Result |
|---|---|---|---|
| 10 kW peak | Peak power 10 kW | – | matches |
| 50 mph | Top speed 80 km/h | 49.7 mph | matches (rounded) |
| 46.6 miles | Range on road 75 km | 46.6 miles | matches |
| 130 lbs | Gross vehicle weight (incl. battery) 59 kg | 130.1 lbs | matches |
| White, Black, Green, Purple | Optional colours: White, Black, Green, Purple | – | matches |
| no wheelie control | not listed | – | matches |

Battery ("72V35Ah"?) and charging time ("2.15h"? "2.5h"?) are too blurry to
read for certain at this size. Following the owner's instruction, both are
**left out**. A sharper copy of the sheet from the supplier would settle them.

The sheet also lists 295 N·m drive-wheel torque, 0–50 km/h in 2.5 s and
dimensions. The owner did not list them, so they are not on the site.

**Change on the site:** the weight was 125.6 lbs (old page). It is now 130 lbs.

## Hyper Bee (2026)

| Owner's figure | Spec sheet | Converted | Result |
|---|---|---|---|
| 8 kW peak | "Peak power increased to 8000W", "8kW Peak Power" | – | matches |
| 185 Nm wheel torque | "185N·m Max Wheel Torque" | – | matches |
| 40 mph | 65 km/h top speed | 40.4 mph | matches (rounded) |
| 35 miles | 56 km "reliable range" | 34.8 miles | matches (rounded) |
| 86 lbs | 39 kg | 86.0 lbs | matches |
| 58V 22Ah | 58V 22Ah | – | matches |
| 2 h from 20 to 80% | "2h Fast Charging (20%–80%)" | – | matches |
| Surron Wheelie Control | "Added SWC" (blurry) | – | matches |
| Yellow/Black, Black/Blue, Black/Green | photos labelled Yellow, Blue, Green | – | same bikes, shorter names |

The sheet's title is "Hyper Bee 2026" with no "X", which agrees with the
owner's rename.

## Ultra Bee X HP (2026): owner's figures, no sheet

21.5 kW, up to 24.5 kW in Turbo for about 10 seconds; 384 lb-ft max torque;
0–31 mph in 1.84 s; 59 mph; up to 71 miles at 31 mph; 195 lbs; 74V 60Ah;
2.5 h from 20 to 80%; Surron Wheelie Control (SWC); app controlled; Desert
Brown and Carbon Black (Desert Brown replaces Sandstorm Tan). 31 mph is
50 km/h, which suggests the supplier measured in km/h. Ask for its spec
sheet to confirm.

**Change on the site:** the motor was 24.5 kW (old page). It is now 21.5 kW,
with 24.5 kW given as the Turbo figure.

## Photos

From `photos-new/`, with the supplier's permission (owner, 2026-12-05):
`ultra-bee-2026-desert-brown.png` and `ultra-bee-2026-carbon-black.png`
(1120 × 640) were copied unchanged into `public/photos/`. The Light Bee X2
photos (3192 × 2188) wait with that bike (`../2026-12-05-light-bee-x2/`).

## Later on 2026-12-05: more Light Bee X figures from the owner

| Owner's figure | On the Light Bee X sheet | Result |
|---|---|---|
| 217 lb-ft wheel torque | 295 N·m | matches (295 N·m = 217.6 lb-ft) |
| 72V 35Ah battery | blurry, read as "72V35Ah" | matches what could be read |
| 0 to 31 mph in 2.5 s | not on the sheet | owner's figure, unchecked |
| Surron Wheelie Control, Bluetooth app, toolkit | not readable | owner's figures, unchecked |

The earlier "no wheelie control" for this bike was wrong (owner). The
charging time (blurry "2.15h") is still left out: the owner didn't give it.
