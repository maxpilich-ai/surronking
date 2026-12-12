// THE list of bikes. Every page that shows a bike reads from this file.
// Never type a price, spec or colour into a page by hand: change it here.
// Facts that apply to every bike (tax, shipping, delivery time) live in
// src/data/policies.ts instead.
//
// Source: the old home page (legacy/index.html) for prices, payment links and
// the Hyper Bee colours; the owner's decisions of 2026-12-04 (see
// notes/2026-12-04-product-facts/README.md); and the official specs the
// owner gave on 2026-12-05, checked against the supplier's spec sheets (see
// notes/2026-12-05-spec-sheets/README.md). To prove nothing else drifted
// from the old page, run:
//   node notes/2026-12-04-product-facts/extract.ts
//
// Only list a spec the owner has given from the supplier.
//
// The 2025 models (Light Bee X, Ultra Bee, Hyper Bee) were removed on
// 2026-12-04: the supplier does not sell them. Do not copy them back from the
// old site.
//
// The 2026 Light Bee X2 (a different bike from the 2026 Light Bee X) was
// added on 2026-12-05 with the owner's price and Stripe link; its figures
// are in notes/2026-12-05-light-bee-x2/README.md.

/** Brand spelling used in every bike name. Owner's choice (C8). */
export const brand = 'Surron';

export interface Photo {
  /** Address of a file in public/, e.g. "/photos/lbx-2026-green-v2.webp". */
  src: string;
  width: number;
  height: number;
  /**
   * The colour the photo really shows. Usually the same as the colour it is
   * listed under. When it differs (a stand-in until the right photo arrives),
   * the page says so next to the photo.
   */
  shows: string;
  /** An 800-wide copy for phones (notes/2026-12-08-photo-framing/sizes.mjs), when the photo is 1200 wide. */
  small?: string;
  /** A 400-wide copy for small pictures such as Compare's (notes/2026-12-11-audit-fixes/thumbs.mjs). */
  thumb?: string;
}

export interface Colour {
  /** Name shown to visitors. */
  name: string;
  /** One colour for a plain swatch, two for a two-tone swatch. */
  swatch: string[];
  /** Licensed photo of the bike in this colour. Leave out if there is none: the page shows a grey placeholder. */
  photo?: Photo;
}

export interface Product {
  /** The bike's address: /bikes/<slug>. Never change it once live. */
  slug: string;
  /** Built from `brand`, e.g. "2026 Surron Light Bee X". */
  name: string;
  modelYear: number;
  /** The bike's price in US dollars, shipping included; sales tax, when collected, is added at checkout (policies.ts). */
  priceUsd: number;
  /** Motor power in kW, as the supplier states it. */
  motorKw: number;
  /** true when the supplier gives motorKw as peak power. */
  motorKwIsPeak: boolean;
  /** Extra power for a short time, e.g. Turbo on the Ultra Bee. */
  boost?: { name: string; kw: number; aboutSeconds: number };
  /** Maximum torque, in the unit and wording the supplier uses. */
  torque?: { value: number; unit: 'lb-ft' | 'Nm'; what: string };
  /** 0 to `toMph` in `seconds`, one entry per figure the supplier gives. */
  acceleration?: { toMph: number; seconds: number }[];
  rangeMiles: number;
  /** true when the supplier says "up to", as in "up to 71 miles". */
  rangeUpTo?: boolean;
  /** The steady speed the range was measured at, when the supplier gives one. */
  rangeAtMph?: number;
  topSpeedMph: number;
  weightLbs: number;
  /** Volts and amp-hours, or energy in kWh: whichever the supplier gives. */
  battery?: { volts: number; ampHours: number } | { kWh: number };
  /** Charging time between two battery levels, e.g. 20% to 80%. */
  charge?: { hours: number; fromPercent: number; toPercent: number };
  /** Named features from the supplier, e.g. "Surron Wheelie Control (SWC)". Never a feature the bike lacks. */
  features: string[];
  /** What comes with this bike, besides what comes with every bike (policies.ts). */
  inTheBox?: string[];
  colours: Colour[];
  /** The colour selected when the page opens. */
  defaultColour: string;
  /** Shown as "New: <year> <model>" above the home page headline, linking to its page.
   *  At most one bike. Never "in stock" (content rules). */
  isNew?: boolean;
  /** One or two plain sentences. No claims that cannot be proven. */
  summary: string;
  /** The old fixed Stripe payment link. Replaced by a real checkout in Module 8. */
  legacyPaymentLink: string;
}

// Photos: only the supplier's, used with her permission (owner, 2026-12-05).
// They live in public/photos/. The old site's other photos were taken from
// Google without permission (owner, C5): never copy them here. A colour with
// no photo shows a grey placeholder.
// Full-size originals are in the owner's photos-new/ folder; the large ones
// were made smaller with notes/2026-12-05-supplier-photos/resize.mjs.
// Every 1200-wide photo also has an 800-wide copy, "<name>-800.webp", for phones, and a
// 400-wide one, "<name>-400.webp", for small pictures (tests/products.test.ts checks both exist).
const photo = (colour: string, file: string, width: number, height: number): Photo => ({
  src: `/photos/${file}`, width, height, shows: colour,
  ...(width > 800 ? { small: `/photos/${file.replace(/\.webp$/, '-800.webp')}`, thumb: `/photos/${file.replace(/\.webp$/, '-400.webp')}` } : {}),
});

// Listed in this order everywhere (owner, 2026-12-08): Hyper Bee, Light Bee X,
// Light Bee X2, Ultra Bee X HP, lowest price first.
export const products: Product[] = [
  {
    // Renamed from "Hyper Bee X" (owner, 2026-12-05). The new site is not
    // live yet, so the slug changes with it.
    slug: 'hyper-bee-2026',
    name: `2026 ${brand} Hyper Bee`,
    modelYear: 2026,
    // Tax built in (owner, 2026-12-10): $3,100 + 6.875% Minnesota sales tax = $3,313.13, rounded up
    // to the next $10. Until Papa's Minnesota sales tax permit; then back to $3,100 with tax added
    // at checkout (policies.ts salesTax).
    priceUsd: 3320,
    // Spec sheet: 8000 W peak, 185 N·m, 65 km/h, 56 km, 39 kg, 58 V 22 Ah,
    // 2 h from 20% to 80%, SWC.
    motorKw: 8,
    motorKwIsPeak: true,
    // All torque in lb-ft (owner, 2026-12-08): 185 N·m x 0.7376 = 136.4, shown as 136.
    torque: { value: 136, unit: 'lb-ft', what: 'wheel torque' },
    rangeMiles: 35,
    topSpeedMph: 40,
    weightLbs: 86,
    battery: { volts: 58, ampHours: 22 },
    charge: { hours: 2, fromPercent: 20, toPercent: 80 },
    features: ['Surron Wheelie Control (SWC)'],
    // The supplier's colour names (owner, 2026-12-05; were "Yellow / Black",
    // "Black / Blue", "Black / Green"). Swatches match the photos.
    colours: [
      { name: 'Yellow', swatch: ['#f2d81e', '#1a1a1a'], photo: photo('Yellow', 'hyper-bee-2026-yellow-black.webp', 1126, 756) },
      { name: 'Blue', swatch: ['#1a1a1a', '#74d1d1'], photo: photo('Blue', 'hyper-bee-2026-black-blue.webp', 1126, 756) },
      { name: 'Green', swatch: ['#1a1a1a', '#b5e64a'], photo: photo('Green', 'hyper-bee-2026-black-green.webp', 1126, 756) },
    ],
    // Blue, not Yellow, for now (owner, 2026-12-08), until straight side-view
    // photos arrive in photos-new/.
    defaultColour: 'Blue',
    summary: 'The 2026 Hyper Bee, the lightest bike we sell, in Yellow, Blue or Green.',
    legacyPaymentLink: 'https://buy.stripe.com/3cI3cu1O3akX9xPgSs5gc07',
  },
  {
    slug: 'light-bee-x-2026',
    name: `2026 ${brand} Light Bee X`,
    modelYear: 2026,
    // Tax built in (owner, 2026-12-10): $4,500 + 6.875% Minnesota sales tax = $4,809.38, rounded up
    // to the next $10. Until Papa's Minnesota sales tax permit; then back to $4,500 with tax added
    // at checkout (policies.ts salesTax).
    priceUsd: 4810,
    motorKw: 10,
    // Spec sheet: 10 kW peak, 80 km/h, 75 km, 59 kg, 295 N·m (= 217 lb-ft),
    // and a blurry "72V35Ah" that the owner confirmed. Torque, 0-31 mph,
    // battery, wheelie control, app and toolkit: owner, 2026-12-05 (the
    // earlier "no wheelie control" was wrong). Charging time: not given.
    motorKwIsPeak: true,
    torque: { value: 217, unit: 'lb-ft', what: 'wheel torque' },
    acceleration: [{ toMph: 31, seconds: 2.5 }],
    rangeMiles: 46.6,
    topSpeedMph: 50,
    weightLbs: 130,
    battery: { volts: 72, ampHours: 35 },
    features: [
      'Surron Wheelie Control (SWC)',
      'Bluetooth app: adjust wheelie control and throttle, switch riding modes, check the battery, track rides, install updates',
    ],
    inTheBox: ['A dedicated toolkit'],
    colours: [
      // The owner's new photos (2026-12-08), cut out and lined up so every colour
      // shows the bike at the same size and spot, framed like the Light Bee X2
      // (notes/2026-12-08-light-bee-x-photos/).
      { name: 'White', swatch: ['#eef1f4'], photo: photo('White', 'lbx-2026-white-v2.webp', 1200, 800) },
      { name: 'Black', swatch: ['#1a1a1a'], photo: photo('Black', 'lbx-2026-black-v2.webp', 1200, 800) },
      { name: 'Green', swatch: ['#8fa21e'], photo: photo('Green', 'lbx-2026-green-v2.webp', 1200, 800) },
      { name: 'Purple', swatch: ['#3b2f8f'], photo: photo('Purple', 'lbx-2026-purple-v2.webp', 1200, 800) },
    ],
    defaultColour: 'White',
    summary: 'The 2026 Light Bee X: 10 kW, 0-31 mph in 2.5 seconds, in White, Black, Green or Purple.',
    legacyPaymentLink: 'https://buy.stripe.com/fZu7sK8crbp19xP59K5gc09',
  },
  {
    // Added 2026-12-05 (owner): price, Stripe link, colours and figures. No
    // spec sheet received, so the figures are unchecked
    // (notes/2026-12-05-light-bee-x2/README.md).
    slug: 'light-bee-x2-2026',
    name: `2026 ${brand} Light Bee X2`,
    modelYear: 2026,
    // The home page's "New" label (owner, 2026-12-08).
    isNew: true,
    // Tax built in (owner, 2026-12-10): $5,100 + 6.875% Minnesota sales tax = $5,450.63, rounded up
    // to the next $10. Until Papa's Minnesota sales tax permit; then back to $5,100 with tax added
    // at checkout (policies.ts salesTax).
    priceUsd: 5460,
    motorKw: 24,
    motorKwIsPeak: true,
    torque: { value: 320.4, unit: 'lb-ft', what: 'wheel torque' },
    acceleration: [{ toMph: 31, seconds: 1.8 }, { toMph: 50, seconds: 3.43 }],
    rangeMiles: 67,
    rangeUpTo: true,
    rangeAtMph: 25,
    topSpeedMph: 55.9,
    weightLbs: 143.3,
    battery: { kWh: 3.53 },
    features: ['SRTC traction control', 'Surron Wheelie Control (SWC)', 'Cruise control'],
    colours: [
      // Framed like every other bike: notes/2026-12-08-photo-framing/frame.mjs.
      { name: 'Glacier White', swatch: ['#e8ecef'], photo: photo('Glacier White', 'light-bee-x2-glacier-white-v2.webp', 1200, 800) },
      { name: 'Desert Brown', swatch: ['#7d7368'], photo: photo('Desert Brown', 'light-bee-x2-desert-brown-v2.webp', 1200, 800) },
      { name: 'Midnight Black', swatch: ['#1a1a1a'], photo: photo('Midnight Black', 'light-bee-x2-midnight-black-v2.webp', 1200, 800) },
      { name: 'Spruce Green', swatch: ['#6b7a3a'], photo: photo('Spruce Green', 'light-bee-x2-spruce-green-v2.webp', 1200, 800) },
    ],
    defaultColour: 'Glacier White',
    summary: 'The 2026 Light Bee X2, in Glacier White, Desert Brown, Midnight Black or Spruce Green.',
    legacyPaymentLink: 'https://buy.stripe.com/fZufZg78n9gTcK145G5gc0a',
  },
  {
    slug: 'ultra-bee-x-hp-2026',
    name: `2026 ${brand} Ultra Bee X HP`,
    modelYear: 2026,
    // Tax built in (owner, 2026-12-10): $5,900 + 6.875% Minnesota sales tax = $6,305.63, rounded up
    // to the next $10. Until Papa's Minnesota sales tax permit; then back to $5,900 with tax added
    // at checkout (policies.ts salesTax).
    priceUsd: 6310,
    // Owner's figures of 2026-12-05 (no spec sheet received for this bike).
    motorKw: 21.5,
    motorKwIsPeak: false,
    boost: { name: 'Turbo', kw: 24.5, aboutSeconds: 10 },
    torque: { value: 384, unit: 'lb-ft', what: 'max torque' },
    acceleration: [{ toMph: 31, seconds: 1.84 }],
    rangeMiles: 71,
    rangeUpTo: true,
    rangeAtMph: 31,
    topSpeedMph: 59,
    weightLbs: 195,
    battery: { volts: 74, ampHours: 60 },
    charge: { hours: 2.5, fromPercent: 20, toPercent: 80 },
    features: ['Surron Wheelie Control (SWC)', 'App controlled'],
    // Desert Brown replaced Sandstorm Tan (owner, 2026-12-05).
    colours: [
      // The supplier's photos with their built-in tan fade lifted off
      // (notes/2026-12-07-photo-cutouts/cutout.mjs), then framed like every
      // other bike (notes/2026-12-08-photo-framing/frame.mjs).
      { name: 'Desert Brown', swatch: ['#8a7a68'], photo: photo('Desert Brown', 'ultra-bee-2026-desert-brown-v2.webp', 1200, 800) },
      { name: 'Carbon Black', swatch: ['#1a1a1a'], photo: photo('Carbon Black', 'ultra-bee-2026-carbon-black-v2.webp', 1200, 800) },
    ],
    defaultColour: 'Desert Brown',
    summary: 'The 2026 Ultra Bee X HP, the most powerful bike we sell, in Desert Brown or Carbon Black.',
    legacyPaymentLink: 'https://buy.stripe.com/dRm9ASfET78L9xPgSs5gc08',
  },
];
