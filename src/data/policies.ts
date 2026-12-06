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
