// THE list of bikes. Every page that shows a bike reads from this file.
// Never type a price, spec or colour into a page by hand: change it here.
// Facts that apply to every bike (tax, shipping, delivery time) live in
// src/data/policies.ts instead.
//
// Source: the old home page (legacy/index.html), then the owner's decisions
// of 2026-12-04 (see notes/2026-12-04-product-facts/README.md). To prove the
// numbers still match the old page, run:
//   node notes/2026-12-04-product-facts/extract.ts
//
// SPECS NOT YET VERIFIED: the owner believes they are right and has asked the
// supplier for the official spec sheets. Check every number against them when
// they arrive.
//
// The 2025 models (Light Bee X, Ultra Bee, Hyper Bee) were removed on
// 2026-12-04: the supplier does not sell them. Do not copy them back from the
// old site.
//
// A new Light Bee X model is coming. Do not add it until the owner has its
// details from the supplier.

/** Brand spelling used in every bike name. Owner's choice (C8). */
export const brand = 'Sur-Ron';

export interface Colour {
  /** Name shown to visitors, exactly as on the old site. */
  name: string;
  /** One colour for a plain swatch, two for a two-tone swatch. */
  swatch: string[];
}

export interface Product {
  /** The bike's address: /bikes/<slug>. Never change it once live. */
  slug: string;
  /** Built from `brand`, e.g. "2025 Sur-Ron Light Bee X". */
  name: string;
  modelYear: number;
  /** What the customer pays, in US dollars. Tax and shipping included (policies.ts). */
  priceUsd: number;
  motorKw: number;
  rangeMiles: number;
  /** true when the range is "or more", as in "70+ miles". */
  rangeAtLeast?: boolean;
  topSpeedMph: number;
  weightLbs: number;
  colours: Colour[];
  /** The colour selected when the page opens. */
  defaultColour: string;
  /** One or two plain sentences. No claims that cannot be proven. */
  summary: string;
  /** The old fixed Stripe payment link. Replaced by a real checkout in Module 8. */
  legacyPaymentLink: string;
}

// No photos yet: the old site's photos were taken from Google without
// permission (owner, C5). Pages show grey placeholders until the supplier's
// licensed photos arrive. The owner has already sent the supplier the request.

const yellowBlack: Colour = { name: 'Yellow / Black', swatch: ['#e6c619', '#1a1a1a'] };
const blackBlue: Colour = { name: 'Black / Blue', swatch: ['#1a1a1a', '#2a5caa'] };
const blackGreen: Colour = { name: 'Black / Green', swatch: ['#1a1a1a', '#27ae60'] };

export const products: Product[] = [
  {
    slug: 'light-bee-x-2026',
    name: `2026 ${brand} Light Bee X`,
    modelYear: 2026,
    priceUsd: 4500,
    motorKw: 10,
    rangeMiles: 46.6,
    topSpeedMph: 50,
    weightLbs: 125.6,
    colours: [{ name: 'White', swatch: ['#eef1f4'] }],
    defaultColour: 'White',
    summary: 'The latest Light Bee X, fresh for 2026 in a clean white finish. Same legendary handling, brand-new look.',
    legacyPaymentLink: 'https://buy.stripe.com/fZu7sK8crbp19xP59K5gc09',
  },
  {
    slug: 'ultra-bee-x-hp-2026',
    name: `2026 ${brand} Ultra Bee X HP`,
    modelYear: 2026,
    priceUsd: 5900,
    motorKw: 24.5,
    rangeMiles: 71,
    topSpeedMph: 59,
    weightLbs: 195,
    colours: [
      { name: 'Sandstorm Tan', swatch: ['#c2a878'] },
      { name: 'Carbon Black', swatch: ['#1a1a1a'] },
    ],
    defaultColour: 'Sandstorm Tan',
    summary: 'The newest Ultra Bee for 2026. Maximum power and range, now in two bold finishes: Sandstorm Tan and Carbon Black.',
    legacyPaymentLink: 'https://buy.stripe.com/dRm9ASfET78L9xPgSs5gc08',
  },
  {
    slug: 'hyper-bee-x-2026',
    name: `2026 ${brand} Hyper Bee X`,
    modelYear: 2026,
    priceUsd: 3100,
    motorKw: 8,
    rangeMiles: 35,
    topSpeedMph: 40,
    weightLbs: 86,
    colours: [yellowBlack, blackBlue, blackGreen],
    defaultColour: 'Yellow / Black',
    summary: 'The lightest bee, now in its 2026 model year. Same compact, nimble ride — the latest and greatest Hyper Bee.',
    legacyPaymentLink: 'https://buy.stripe.com/3cI3cu1O3akX9xPgSs5gc07',
  },
];
