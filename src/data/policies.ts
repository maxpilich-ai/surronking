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
} as const;
