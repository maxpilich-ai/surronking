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
// Only list a spec the owner has given from the supplier. No spec sheet
// means no number (e.g. the Light Bee X battery is left out on purpose).
//
// The 2025 models (Light Bee X, Ultra Bee, Hyper Bee) were removed on
// 2026-12-04: the supplier does not sell them. Do not copy them back from the
// old site.
//
// The Light Bee X2 (a different bike from the 2026 Light Bee X) is waiting
// for its price and Stripe link: its details are in
// notes/2026-12-05-light-bee-x2/README.md. Do not add it until the owner
// says so.

/** Brand spelling used in every bike name. Owner's choice (C8). */
export const brand = 'Surron';

export interface Photo {
  /** Address of a file in public/, e.g. "/photos/lbx-2026-green.png". */
  src: string;
  width: number;
  height: number;
  /**
   * The colour the photo really shows. Usually the same as the colour it is
   * listed under. When it differs (a stand-in until the right photo arrives),
   * the page says so next to the photo.
   */
  shows: string;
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
  /** What the customer pays, in US dollars. Tax and shipping included (policies.ts). */
  priceUsd: number;
  /** Motor power in kW, as the supplier states it. */
  motorKw: number;
  /** true when the supplier gives motorKw as peak power. */
  motorKwIsPeak: boolean;
  /** Extra power for a short time, e.g. Turbo on the Ultra Bee. */
  boost?: { name: string; kw: number; aboutSeconds: number };
  /** Maximum torque, in the unit and wording the supplier uses. */
  torque?: { value: number; unit: 'lb-ft' | 'Nm'; what: string };
  /** 0 to `toMph` in `seconds`. */
  acceleration?: { toMph: number; seconds: number };
  rangeMiles: number;
  /** true when the supplier says "up to", as in "up to 71 miles". */
  rangeUpTo?: boolean;
  /** The steady speed the range was measured at, when the supplier gives one. */
  rangeAtMph?: number;
  topSpeedMph: number;
  weightLbs: number;
  battery?: { volts: number; ampHours: number };
  /** Charging time between two battery levels, e.g. 20% to 80%. */
  charge?: { hours: number; fromPercent: number; toPercent: number };
  /** Named features from the supplier, e.g. "Surron Wheelie Control (SWC)". Never a feature the bike lacks. */
  features: string[];
  colours: Colour[];
  /** The colour selected when the page opens. */
  defaultColour: string;
  /** One or two plain sentences. No claims that cannot be proven. */
  summary: string;
  /** The old fixed Stripe payment link. Replaced by a real checkout in Module 8. */
  legacyPaymentLink: string;
}

// Photos: only the supplier's, used with her permission (owner, 2026-12-05).
// They live in public/photos/. The old site's other photos were taken from
// Google without permission (owner, C5): never copy them here. A colour with
// no photo shows a grey placeholder.
const lbxWhitePhoto: Photo = { src: '/photos/lbx-2026-white.webp', width: 847, height: 600, shows: 'White' };

const ultraPhoto = (colour: string, file: string): Photo => ({ src: `/photos/${file}`, width: 1120, height: 640, shows: colour });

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
    // Spec sheet: 10 kW peak, 80 km/h, 75 km, 59 kg. Battery and charging
    // time are too blurry to read on the sheet, so they are left out.
    motorKwIsPeak: true,
    rangeMiles: 46.6,
    topSpeedMph: 50,
    weightLbs: 130,
    features: [],
    // Four colours (owner, 2026-12-05). No Black photo yet: it shows the
    // White photo, and the page says so, until the supplier sends one.
    colours: [
      { name: 'White', swatch: ['#eef1f4'], photo: lbxWhitePhoto },
      { name: 'Black', swatch: ['#1a1a1a'], photo: lbxWhitePhoto },
      { name: 'Green', swatch: ['#8fa21e'], photo: { src: '/photos/lbx-2026-green.png', width: 720, height: 720, shows: 'Green' } },
      { name: 'Purple', swatch: ['#3b2f8f'], photo: { src: '/photos/lbx-2026-purple.png', width: 720, height: 720, shows: 'Purple' } },
    ],
    defaultColour: 'White',
    summary: 'The 2026 Light Bee X. Light, quick and easy to handle, in White, Black, Green or Purple.',
    legacyPaymentLink: 'https://buy.stripe.com/fZu7sK8crbp19xP59K5gc09',
  },
  {
    slug: 'ultra-bee-x-hp-2026',
    name: `2026 ${brand} Ultra Bee X HP`,
    modelYear: 2026,
    priceUsd: 5900,
    // Owner's figures of 2026-12-05 (no spec sheet received for this bike).
    motorKw: 21.5,
    motorKwIsPeak: false,
    boost: { name: 'Turbo', kw: 24.5, aboutSeconds: 10 },
    torque: { value: 384, unit: 'lb-ft', what: 'max torque' },
    acceleration: { toMph: 31, seconds: 1.84 },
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
      { name: 'Desert Brown', swatch: ['#8a7a68'], photo: ultraPhoto('Desert Brown', 'ultra-bee-2026-desert-brown.png') },
      { name: 'Carbon Black', swatch: ['#1a1a1a'], photo: ultraPhoto('Carbon Black', 'ultra-bee-2026-carbon-black.png') },
    ],
    defaultColour: 'Desert Brown',
    summary: 'The 2026 Ultra Bee X HP, the most powerful of the three, in Desert Brown or Carbon Black.',
    legacyPaymentLink: 'https://buy.stripe.com/dRm9ASfET78L9xPgSs5gc08',
  },
  {
    // Renamed from "Hyper Bee X" (owner, 2026-12-05). The new site is not
    // live yet, so the slug changes with it.
    slug: 'hyper-bee-2026',
    name: `2026 ${brand} Hyper Bee`,
    modelYear: 2026,
    priceUsd: 3100,
    // Spec sheet: 8000 W peak, 185 N·m, 65 km/h, 56 km, 39 kg, 58 V 22 Ah,
    // 2 h from 20% to 80%, SWC.
    motorKw: 8,
    motorKwIsPeak: true,
    torque: { value: 185, unit: 'Nm', what: 'wheel torque' },
    rangeMiles: 35,
    topSpeedMph: 40,
    weightLbs: 86,
    battery: { volts: 58, ampHours: 22 },
    charge: { hours: 2, fromPercent: 20, toPercent: 80 },
    features: ['Surron Wheelie Control (SWC)'],
    colours: [yellowBlack, blackBlue, blackGreen],
    defaultColour: 'Yellow / Black',
    summary: 'The 2026 Hyper Bee, the lightest of the three, in Yellow / Black, Black / Blue or Black / Green.',
    legacyPaymentLink: 'https://buy.stripe.com/3cI3cu1O3akX9xPgSs5gc07',
  },
];
