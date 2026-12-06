# Light Bee X2: ready to add, waiting for price and Stripe link

The Light Bee X2 is a **different bike** from the 2026 Light Bee X. The owner
gave its details on 2026-12-05. **Do not put it on either site yet.** It
still needs:

- [ ] its price
- [ ] its Stripe payment link
- [ ] the supplier's spec sheet, to check the figures below (none received)
- [ ] the owner's "add it"

## Specs (owner, 2026-12-05; not yet checked against a spec sheet)

| Spec | Figure |
|---|---|
| Peak power | 24 kW |
| Battery | 3.53 kWh |
| Wheel torque | 320.4 lb-ft |
| Top speed | 55.9 mph |
| Range | up to 67 miles at 25 mph |
| 0 to 31 mph | 1.8 s |
| 0 to 50 mph | 3.43 s |
| Weight | 143.3 lbs |
| Features | SRTC traction control, Surron Wheelie Control, cruise control |
| Colours | Glacier White, Desert Brown, Midnight Black, Spruce Green |

## Photos (supplier's, with permission)

In `photos-new/` (not committed), each 3192 × 2188 pixels and about 3 MB:

- `light-bee-x2-glacier-white.png`
- `light-bee-x2-desert-brown.png`
- `light-bee-x2-midnight-black.png`
- `light-bee-x2-spruce-green.png`

At 3 MB each they are too heavy for a web page. When the bike is added,
make smaller copies (about 1200 pixels wide) for `public/photos/`.

## Ready-to-paste entry for `src/data/products.ts`

Fill in `priceUsd` and `legacyPaymentLink`, pick swatch colours from the
photos, then run `npm run check`.

```ts
  {
    slug: 'light-bee-x2',
    name: `${brand} Light Bee X2`, // add the model year if the owner gives one
    modelYear: 0, // TODO
    priceUsd: 0, // TODO
    motorKw: 24,
    motorKwIsPeak: true,
    torque: { value: 320.4, unit: 'lb-ft', what: 'wheel torque' },
    acceleration: { toMph: 31, seconds: 1.8 }, // also 0-50 mph in 3.43 s
    rangeMiles: 67,
    rangeUpTo: true,
    rangeAtMph: 25,
    topSpeedMph: 55.9,
    weightLbs: 143.3,
    // battery: 3.53 kWh (products.ts stores volts/amp-hours; add a kWh field if needed)
    features: ['SRTC traction control', 'Surron Wheelie Control', 'Cruise control'],
    colours: [
      { name: 'Glacier White', swatch: ['#TODO'] },
      { name: 'Desert Brown', swatch: ['#TODO'] },
      { name: 'Midnight Black', swatch: ['#TODO'] },
      { name: 'Spruce Green', swatch: ['#TODO'] },
    ],
    defaultColour: 'Glacier White',
    summary: 'TODO: plain facts only.',
    legacyPaymentLink: 'TODO',
  },
```

Note: the names must start with "<year> Surron " (a test checks this), so
the model year is needed before it can be added.
