// THE list of bikes. Every page that shows a bike reads from this file.
// Never type a price, spec or colour into a page by hand: change it here.
//
// Source: the old home page (legacy/index.html), copied exactly. To prove it
// still matches, run:   node notes/2026-12-04-product-facts/extract.ts
//
// A value of `null` means the old site contradicts itself on that point and
// the owner has not decided yet. See notes/2026-12-04-product-facts/README.md.

export interface Colour {
  /** Name shown to visitors, exactly as on the old site. */
  name: string;
  /** One colour for a plain swatch, two for a two-tone swatch. */
  swatch: string[];
  /** Photo file name. The files are copied into public/ in step 6. */
  photo: string;
}

export interface Product {
  /** The bike's address: /bikes/<slug>. Never change it once live. */
  slug: string;
  name: string;
  modelYear: number;
  /** What the customer pays, in US dollars. */
  priceUsd: number;
  /** The crossed-out "retail" price the old site compared against. */
  msrpUsd: number;
  motorKw: number;
  rangeMiles: number;
  /** true when the range is "or more", as in "70+ miles". */
  rangeAtLeast?: boolean;
  topSpeedMph: number;
  weightLbs: number;
  colours: Colour[];
  /** The colour selected when the page opens. */
  defaultColour: string;
  /** One or two sentences about the bike. null = waiting for the owner. */
  summary: string | null;
  /** In stock, or ordered on demand? null = waiting for the owner. */
  availability: 'in-stock' | 'made-to-order' | null;
  /** The old fixed Stripe payment link. Replaced by a real checkout in Module 8. */
  legacyPaymentLink: string;
}

const hyperBeeColours: Colour[] = [
  { name: 'Yellow / Black', swatch: ['#e6c619', '#1a1a1a'], photo: 'hyperbee-yellow.png' },
  { name: 'Black / Blue', swatch: ['#1a1a1a', '#2a5caa'], photo: 'hyperbee-blue.png' },
];

export const products: Product[] = [
  {
    slug: 'light-bee-x-2025',
    name: '2025 Surron Light Bee X',
    modelYear: 2025,
    priceUsd: 4300,
    msrpUsd: 5899,
    motorKw: 8,
    rangeMiles: 47,
    topSpeedMph: 50,
    weightLbs: 126,
    colours: [
      { name: 'Sage Green', swatch: ['#7a8b6e'], photo: 'lightBeeX-2.png' },
      { name: 'Carbon Black', swatch: ['#1a1a1a'], photo: 'lightBeeX-3.png' },
      { name: 'Phantom Purple', swatch: ['#5b2d8e'], photo: 'lightBeeX-1.png' },
    ],
    defaultColour: 'Sage Green',
    summary: 'Light, fast, and built for everything. Streets or trails — this bike handles it all.',
    availability: null,
    legacyPaymentLink: 'https://buy.stripe.com/28EdR8eAP8cP6lD1Xy5gc02',
  },
  {
    slug: 'ultra-bee-2025',
    name: '2025 Surron Ultra Bee',
    modelYear: 2025,
    priceUsd: 5600,
    msrpUsd: 7999,
    motorKw: 21,
    rangeMiles: 70,
    rangeAtLeast: true,
    topSpeedMph: 59,
    weightLbs: 195,
    colours: [
      { name: 'Carbon Black', swatch: ['#1a1a1a', '#d4a017'], photo: 'model-us-black.png' },
      { name: 'Desert Brown', swatch: ['#8b6f47'], photo: 'model-us-brown.png' },
    ],
    defaultColour: 'Desert Brown',
    summary: null, // Conflict C3: old text calls it "the fastest, most capable ride out there".
    availability: null,
    legacyPaymentLink: 'https://buy.stripe.com/4gM7sK9gvct5cK1gSs5gc01',
  },
  {
    slug: 'hyper-bee-2025',
    name: '2025 Surron Hyper Bee',
    modelYear: 2025,
    priceUsd: 2900,
    msrpUsd: 3899,
    motorKw: 5,
    rangeMiles: 31,
    topSpeedMph: 34,
    weightLbs: 86,
    colours: [
      ...hyperBeeColours,
      { name: 'White / Pink', swatch: ['#f0f0f0', '#e84393'], photo: 'hyperbee-pink.png' },
      { name: 'Black / Green', swatch: ['#1a1a1a', '#27ae60'], photo: 'hyperbee-green.png' },
    ],
    defaultColour: 'Yellow / Black',
    summary: 'Compact, nimble, and surprisingly powerful. The lightest in the lineup — perfect for getting around.',
    availability: null,
    legacyPaymentLink: 'https://buy.stripe.com/4gM00idwL2Sv6lD0Tu5gc00',
  },
  {
    slug: 'light-bee-x-2026',
    name: '2026 Surron Light Bee X',
    modelYear: 2026,
    priceUsd: 4500,
    msrpUsd: 6299,
    motorKw: 10,
    rangeMiles: 46.6,
    topSpeedMph: 50,
    weightLbs: 125.6,
    colours: [{ name: 'White', swatch: ['#eef1f4'], photo: 'lbx-2026.webp' }],
    defaultColour: 'White',
    summary: 'The latest Light Bee X, fresh for 2026 in a clean white finish. Same legendary handling, brand-new look.',
    availability: null,
    legacyPaymentLink: 'https://buy.stripe.com/fZu7sK8crbp19xP59K5gc09',
  },
  {
    slug: 'ultra-bee-x-hp-2026',
    name: '2026 Surron Ultra Bee X HP',
    modelYear: 2026,
    priceUsd: 5900,
    msrpUsd: 8399,
    motorKw: 24.5,
    rangeMiles: 71,
    topSpeedMph: 59,
    weightLbs: 195,
    colours: [
      { name: 'Sandstorm Tan', swatch: ['#c2a878'], photo: 'ultrabee-new-tan.webp' },
      { name: 'Carbon Black', swatch: ['#1a1a1a'], photo: 'ultrabee-new-black.webp' },
    ],
    defaultColour: 'Sandstorm Tan',
    summary: 'The newest Ultra Bee for 2026. Maximum power and range, now in two bold finishes: Sandstorm Tan and Carbon Black.',
    availability: null,
    legacyPaymentLink: 'https://buy.stripe.com/dRm9ASfET78L9xPgSs5gc08',
  },
  {
    slug: 'hyper-bee-x-2026',
    name: '2026 Surron Hyper Bee X',
    modelYear: 2026,
    priceUsd: 3100,
    msrpUsd: 4299,
    motorKw: 8,
    rangeMiles: 35,
    topSpeedMph: 40,
    weightLbs: 86,
    // Conflict C5: these are the same photo files the 2025 Hyper Bee uses.
    colours: [
      ...hyperBeeColours,
      { name: 'Black / Green', swatch: ['#1a1a1a', '#27ae60'], photo: 'hyperbee-green.png' },
    ],
    defaultColour: 'Yellow / Black',
    summary: 'The lightest bee, now in its 2026 model year. Same compact, nimble ride — the latest and greatest Hyper Bee.',
    availability: null,
    legacyPaymentLink: 'https://buy.stripe.com/3cI3cu1O3akX9xPgSs5gc07',
  },
];

/** What the customer saves against the crossed-out price. Never typed by hand. */
export const savingUsd = (p: Product): number => p.msrpUsd - p.priceUsd;
