// Facts that apply to every order. Pages read them from here, never typed by hand.
// Started in step 2 with the owner's decisions of 2026-12-04; step 7 adds the
// shipping, returns, privacy and terms pages.

export const pricing = {
  /** The price shown includes tax. (Owner, C1.) */
  includesTax: true,
  /** The price shown includes shipping. (Owner, C1.) */
  includesShipping: true,
} as const;

export const delivery = {
  /** Bikes are ordered from the supplier after the customer buys. (Owner, C2.) */
  madeToOrder: true,
  /** The owner's wording on the old site's shipping policy (legacy-live, 2026-12-05). */
  madeToOrderText: 'Every bike is made to order: we order it from our supplier after you buy.',
  minWeeks: 4,
  maxWeeks: 8,
} as const;

export const checkout = {
  /**
   * The buyer picks the bike's colour on the Stripe checkout page, so a
   * colour chosen on our page is not passed on. (Owner, 2026-12-05.)
   */
  colourChosenAtCheckout: true,
} as const;

export const shipping = {
  /** Every shipment has tracking and comes to the buyer's door. (Owner, 2026-12-05.) */
  tracked: true,
  doorToDoor: true,
  insured: true,
  /**
   * Where we deliver: the lower 48 US states and Washington DC only (supplier's rule,
   * owner 2026-12-06). No Alaska, Hawaii, Puerto Rico or other US territories.
   * Never say where bikes ship from.
   */
  countries: ['US'],
  /** The lower 48 states plus DC, as ISO 3166-2 codes without "US-" (for Google's shop data). */
  states: [
    'AL', 'AZ', 'AR', 'CA', 'CO', 'CT', 'DE', 'FL', 'GA', 'ID', 'IL', 'IN', 'IA', 'KS', 'KY', 'LA',
    'ME', 'MD', 'MA', 'MI', 'MN', 'MS', 'MO', 'MT', 'NE', 'NV', 'NH', 'NJ', 'NM', 'NY', 'NC', 'ND',
    'OH', 'OK', 'OR', 'PA', 'RI', 'SC', 'SD', 'TN', 'TX', 'UT', 'VT', 'VA', 'WA', 'WV', 'WI', 'WY',
    'DC',
  ],
  /** Short form, shown next to the price. */
  areaShort: 'Lower 48 US states and Washington DC only',
  /** First sentence is the owner's wording, word for word (2026-12-06). */
  destination: 'We ship to the lower 48 US states and Washington DC only. No Alaska, Hawaii, Puerto Rico or other US territories.',
  /** Owner's wording, word for word (2026-12-06). */
  outsideArea: "If you order from outside these areas, we'll cancel and refund your order.",
  /** How the bike arrives. Owner's wording, 2026-12-05. */
  assembly: 'Arrives almost fully assembled. You only install the front wheel.',
} as const;

/**
 * The only damage rule, word for word as the owner wrote it (2026-12-05).
 * No refunds or replacement bikes for damage, and no 48-hour rule.
 */
export const damage = {
  text: "Shipping is insured. If your bike arrives damaged in shipping, send us photos or a video within 7 days of delivery and we'll send the matching replacement parts free of charge. Damage caused after delivery isn't covered.",
  reportWithinDays: 7,
} as const;

/** What comes with every bike. Bike-specific extras are in products.ts (inTheBox). */
export const includedWithEveryBike = ['A small maintenance kit'] as const;

/**
 * About the business, for "who we are" text. Surron King is an independent
 * seller: never call it a Surron dealer or authorized seller, and never use
 * the Surron logo as its logo (Surron has its own US dealers). (Owner, 2026-12-05.)
 */
export const about = {
  owner: "I'm Max. I run Surron King myself, and I ride a Surron Ultra Bee.",
  independentSeller: true,
  /** Shown in every page footer. Follows from the owner's rule above. */
  independentText: 'Surron King is an independent seller, not a Surron dealer.',
} as const;

/**
 * How customers reach us. hello@surronking.com is forwarded by Cloudflare Email
 * Routing to the business inbox (Module 7). The business Gmail itself is never
 * written in the code: the mail sender asks Gmail for it.
 */
export const contact = {
  businessName: 'Surron King',
  email: 'hello@surronking.com',
} as const;

// ---- The supplier's rules (owner, 2026-12-05), word for word ---------------
// Use these texts everywhere; never write a different version by hand. Never
// say where the bikes ship from, "in stock" or "ships from the US".

export const warranty = {
  months: 12,
  text: "12-month limited warranty on the motor, controller, display, battery, frame and swing arm. Not covered: normal wear parts (chain, brakes, bearings, seals, suspension), crashes, misuse, racing, modifications, non-genuine parts, and battery damage from improper charging or storage. To claim, contact us with proof of purchase, a description, and a clear video showing the problem and the VIN. Don't take the part apart yourself, or the warranty is void. You pay to send the faulty part back; we pay to ship the replacement. Warranty isn't transferable.",
} as const;

export const defectiveParts = {
  withinDays: 30,
  text: 'Parts that are defective from the factory are replaced within 30 days of delivery.',
} as const;

export const returns = {
  withinDays: 7,
  text: "Returns are accepted within 7 days of delivery, only if the bike is unopened and in its original sealed packaging. Shipping costs aren't refunded.",
} as const;

export const cancelling = {
  text: "Orders can't be cancelled once we've sent your shipping notice.",
} as const;

export const deliveryBooking = {
  text: 'The carrier will contact you by phone or email to book your delivery time, so please give us a correct phone number and email.',
} as const;

/** Supplier's rule, owner's wording word for word (2026-12-06). */
export const registration = {
  text: "Need paperwork to register your bike? Contact us after you order and we'll send a letter.",
} as const;

export const battery = {
  text: 'Your battery arrives with a low charge for safe shipping. Charge it fully as soon as it arrives.',
} as const;

export const specsNotice = {
  text: 'Specs and appearance may change without notice.',
} as const;
