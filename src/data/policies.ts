// Facts that apply to every order. Pages read them from here, never typed by hand.
// Started in step 2 with the owner's decisions of 2026-12-04; step 7 adds the
// shipping, returns, privacy and terms pages.
import { brand } from './products.ts';

export const pricing = {
  /** The price shown includes tax. Was true (owner, C1); false on 2026-12-10; true again later on
   * 2026-12-10 (owner): until Papa's Minnesota sales tax permit, each bike's price in products.ts
   * has 6.875% Minnesota tax built in. When the permit comes and salesTax.collect is switched
   * on, set this back to false and put the prices back ($3,100, $4,500, $5,100, $5,900). */
  includesTax: true,
  /** The price shown includes shipping. (Owner, C1.) */
  includesShipping: true,
} as const;

/**
 * Sales tax at checkout (owner, 2026-12-10). OFF until the owner has a Minnesota sales tax
 * permit: until then checkout charges no tax. To switch it on, first finish Stripe Tax in the
 * Stripe Dashboard (origin address, the Minnesota registration), then set `collect: true` and
 * release. Stripe then works out the tax from the delivery address and adds it on top of the
 * price; where there is no registration it charges $0. Steps: notes/2026-12-10-sales-tax/.
 * Owner, 2026-12-11: checkout on the LIVE copy stays closed while `collect` is false, even with
 * live Stripe keys (checkoutOpen in src/lib/checkout.ts). While closed, the Buy button is replaced
 * by "Get notified when ordering opens" (owner, go-live day 2026-12-11).
 */
export const salesTax = {
  collect: false,
  /** Stripe's tax code: "General - Tangible Goods" (no more specific code for bikes, 2026-12-10). */
  stripeTaxCode: 'txcd_99999999',
  /** Said next to prices while tax is collected. */
  addedText: 'sales tax added at checkout',
} as const;

/**
 * "Get notified when ordering opens" on each bike page (owner, 2026-12-11): email only, saved
 * for the team pages (src/lib/notify.ts), with a CSV download. No email is sent by the site; we
 * write once, by hand, when ordering opens. While checkout is closed it replaces the Buy button.
 */
export const checkoutNotify = {
  heading: 'Get notified when ordering opens',
  /** How to order while ordering is closed (Help, home page, llms.txt); owner, go-live day. */
  orderingSoonText: "Online ordering opens soon: on a bike's page, leave your email and we'll write to you once when it opens.",
  /** The Buy bar's button while checkout is closed; it leads to the form. */
  buttonLabel: 'Get notified when ordering opens',
  text: "Online ordering isn't open yet. Leave your email and we'll write to you once when it opens. We use it for nothing else.",
  saved: "Thanks, you're on the list. We'll email you once when ordering opens.",
  invalid: 'Please enter one valid email address, like name@example.com.',
  limited: 'Several sign-ups came from you in the last hour. Please try again later.',
  failed: 'Sorry, that did not save. Please try again in a few minutes.',
} as const;

export const delivery = {
  /** Bikes are ordered from the supplier after the customer buys. (Owner, C2.) */
  madeToOrder: true,
  /** The owner's wording on the old site's shipping policy (legacy-live, 2026-12-05). */
  madeToOrderText: 'Every bike is made to order: we order it from our supplier after you buy.',
  /** From the day of the order to delivery (supplier, via the owner 2026-12-08). */
  minWeeks: 6,
  maxWeeks: 8,
  /** The latest delivery we promise, from the order (owner, 2026-12-10). */
  latestWeeks: 10,
} as const;

/**
 * The delivery time in full, wherever it is stated as a sentence. Owner's wording (2026-12-10),
 * without where bikes come from (supplier's rule; the owner chose this version).
 */
export const deliveryTimeText = `Every bike is made to order, so delivery usually takes ${delivery.minWeeks}–${delivery.maxWeeks} weeks and can arrive sooner. The latest we promise is ${delivery.latestWeeks} weeks.`;

/** If the promise can't be kept (owner, 2026-12-10; Terms, Returns page and the team page). */
export const lateDelivery = {
  text: `If we can't deliver your bike within ${delivery.latestWeeks} weeks of your order, we'll tell you, give you a new date, and you can cancel for a full refund with no fee.`,
} as const;

export const checkout = {
  /**
   * Was true with the old fixed payment links (owner, 2026-12-05): the buyer
   * picked the colour on Stripe's page. Since Module 8 step 6 the colour is
   * chosen on our bike page and goes to Stripe with the order
   * (src/lib/checkout.ts), so this is false.
   */
  colourChosenAtCheckout: false,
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
  /**
   * Orders from outside these areas are cancelled and refunded in full (supplier, via the
   * owner 2026-12-08). `outsideArea` is for the general pages; `outsideAreaOrder` for the
   * buyer's email and confirmation page of such an order.
   */
  outsideArea: "If you order from outside these areas, we'll cancel your order and refund you in full.",
  outsideAreaOrder: "Your address is outside our delivery area. We only deliver to the lower 48 US states and Washington DC, so we'll cancel your order and refund you in full.",
  /** Every order gets tracking by email when it ships (supplier, via the owner 2026-12-08; the email itself comes in Module 11). */
  noticeText: "When your bike ships, we'll email you a shipping notice with its tracking number and the tracking website.",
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
  /**
   * Owner, 2026-12-08: the site says "we", never "I". Owner, 2026-12-10: no personal name here
   * (the legal name stays only in the Terms text, from `business.owner`).
   */
  owner: `We're Surron King, a small independent shop run by riders. We ride a ${brand} Ultra Bee ourselves, so we know these bikes firsthand.`,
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
  /** Owner's wording, word for word (2026-12-08). */
  replyText: 'We reply within one business day.',
} as const;

// ---- The supplier's rules (owner, 2026-12-05), word for word ---------------
// Use these texts everywhere; never write a different version by hand. Never
// say where the bikes ship from, "in stock" or "ships from the US".

/** Wear parts: 30 days from delivery (supplier, via the owner 2026-12-08). */
export const wearParts = {
  withinDays: 30,
  text: 'Wear parts (tires, brake pads, chain, sprockets, bearings and seals) are covered for 30 days from delivery.',
} as const;

/** Main parts 12 months, wear parts 30 days (supplier, via the owner 2026-12-08). */
export const warranty = {
  months: 12,
  text: `12-month limited warranty on the main parts, counted from delivery: the motor, controller, display, battery, frame and swing arm. ${wearParts.text} Not covered: crashes, misuse, racing, modifications, non-genuine parts, and battery damage from improper charging or storage. To claim, contact us with proof of purchase, a description, and a clear video showing the problem and the VIN. Don't take the part apart yourself, or the warranty is void. You pay to send the faulty part back; we pay to ship the replacement. Warranty isn't transferable.`,
} as const;

export const returns = {
  withinDays: 7,
  text: "Returns are accepted within 7 days of delivery, only if the bike is unopened and in its original sealed packaging. You pay the return shipping.",
} as const;

/**
 * Cancelling (owner, 2026-12-08): within 24 hours of ordering, the price back minus $50
 * (payment processing fees and costs); after that, until the shipping notice is sent, minus
 * $300; after the shipping notice, no cancelling. The texts are built from these numbers.
 */
const CANCEL_WINDOW_HOURS = 24;
const CANCEL_EARLY_FEE_USD = 50;
const CANCEL_LATE_FEE_USD = 300;
/** When the supplier can't fill an order (Terms; the team page's cancel helper says the same). */
export const supplierCantFill = {
  text: "If our supplier can't fill your order, we'll contact you and offer a different bike. If you don't want one, we'll cancel your order and refund you in full.",
} as const;

export const cancelling = {
  windowHours: CANCEL_WINDOW_HOURS,
  earlyFeeUsd: CANCEL_EARLY_FEE_USD,
  lateFeeUsd: CANCEL_LATE_FEE_USD,
  text: `You can cancel within ${CANCEL_WINDOW_HOURS} hours of ordering. We refund the full price minus a $${CANCEL_EARLY_FEE_USD} fee, which covers payment processing fees and costs. After ${CANCEL_WINDOW_HOURS} hours, until we send your shipping notice, you can still cancel, and we refund the price minus a $${CANCEL_LATE_FEE_USD} fee. Once we've sent your shipping notice, orders can't be cancelled. These fees apply only when you change your mind. ${lateDelivery.text}`,
  /** For the buyer's email and confirmation page (orders inside the delivery area). */
  shortText: `Changed your mind? You can cancel within ${CANCEL_WINDOW_HOURS} hours of ordering for a refund of the price minus a $${CANCEL_EARLY_FEE_USD} fee. See Returns and warranty for the full rule.`,
} as const;

export const deliveryBooking = {
  text: 'The carrier will contact you by phone or email to book your delivery time, so please give us a correct phone number and email.',
  /** For the shipping notice email, owner's wording (2026-12-09). */
  shippedText: 'The carrier will contact you by phone or email to book your delivery time, so keep an eye on your phone and inbox.',
} as const;

/** Supplier's rule, owner's wording word for word (2026-12-06). */
export const registration = {
  text: "Need paperwork to register your bike? Contact us after you order and we'll send a letter.",
} as const;

export const battery = {
  text: 'Your battery arrives with a low charge for safe shipping. Charge it fully as soon as it arrives.',
} as const;

/** Owner, 2026-12-09: shown on every bike page; the Terms say the same. */
export const offRoad = {
  text: 'Intended for off-road use.',
} as const;

export const specsNotice = {
  text: 'Specs and appearance may change without notice.',
} as const;

// ---- Privacy and terms (owner's answers of 2026-12-08) ----------------------
// Drafts and the checks behind them: notes/2026-12-08-privacy-terms/.
// Pages /privacy and /terms show these sections in order; never type legal
// wording into a page.

/** Who the business legally is (owner, 2026-12-08). */
export const business = {
  owner: 'Max Pilich',
  form: 'sole proprietor',
  state: 'Minnesota',
  country: 'USA',
} as const;

/** How long records are kept (owner, 2026-12-08). */
export const retention = {
  orderYears: 7,
  messageYears: 2,
  /** "Get notified when ordering opens" sign-ups (owner, 2026-12-11). */
  notifyMonths: 12,
  /** Daily visit totals (owner, 2026-12-09). */
  visitYears: 2,
  /** Nightly backups; backups made before a release are kept until we delete them (owner, 2026-12-09). */
  nightlyBackupDays: 14,
} as const;

/** One section of a legal page: a heading, paragraphs, and optional links to our other pages. */
export interface LegalSection {
  heading: string;
  paragraphs: string[];
  links?: { href: string; text: string }[];
}

const includedText = [pricing.includesTax && 'tax', pricing.includesShipping && 'shipping'].filter(Boolean).join(' and ');

export const privacy = {
  updated: '2026-12-11',
  sections: [
    {
      heading: 'What we collect',
      paragraphs: [
        'If you write to us: your name, email address and message.',
        'If you ask to be told when ordering opens: your email address and the bike you were looking at.',
        "If you order: your name, email address, phone number and delivery address. You pay on Stripe's checkout page, and your card details go to Stripe, never to us.",
      ],
    },
    {
      heading: 'How we use it',
      paragraphs: ['Only to answer you, to process and deliver your order, and to email you once when ordering opens if you asked us to.'],
    },
    {
      heading: 'Who sees it',
      paragraphs: [
        'Stripe, to take your payment.',
        "Google: Gmail, where our email is kept, and Google Drive, where we keep a private backup copy of our records.",
        "Maton, which sends our website's email through Gmail.",
        'Our supplier and the delivery carrier, to deliver your bike.',
        "Cloudflare, which carries our website's traffic and keeps it secure.",
        'We never sell or rent your information.',
      ],
    },
    {
      // Owner's wording, approved 2026-12-09 (notes/2026-12-09-team-login/README.md), plus
      // "and whether a page had an error" (owner, 2026-12-09).
      heading: 'Cookies and visit counts',
      paragraphs: [
        'Our website sets no cookies for visitors and uses no outside analytics or advertising trackers. The only cookie is the one that keeps our own team logged in to our private pages.',
        'To see how the site is used, our own server keeps daily totals: which pages were viewed, which site linked to us (its name only, such as Google), the type of device (phone, tablet or computer), how long a page stayed open, how far it was scrolled, and which of our buttons were pressed, and whether a page had an error. These totals contain nothing about you: we keep no IP address and no identifier for any visitor, and we never share them.',
      ],
    },
    {
      heading: 'How long we keep it',
      paragraphs: [
        `Order records: ${retention.orderYears} years, for tax purposes. Messages you send us: ${retention.messageYears} years. Requests to be told when ordering opens: ${retention.notifyMonths} months. Daily visit totals: ${retention.visitYears} years.`,
        // Backups and deletion requests: owner's yes 2026-12-10 (notes/2026-12-10-pre-launch-audit-results/09-legal.md, B1 and B2).
        `We also keep backup copies of our records, on our own computer and in a private Google Drive folder, so we can recover from a fault. Daily backups are kept ${retention.nightlyBackupDays} days. Backups made before a website update, and a weekly copy in Google Drive, are kept until we delete them.`,
      ],
    },
    {
      heading: 'Your choices',
      paragraphs: [
        `Email ${contact.email} to ask what we hold about you, or to have it corrected or deleted. We'll delete what we can. Order records we must keep for tax stay for ${retention.orderYears} years, and copies in our backups stay until those backups are deleted.`,
      ],
    },
  ] satisfies LegalSection[],
} as const;

export const terms = {
  updated: '2026-12-10',
  sections: [
    {
      heading: 'Who we are',
      paragraphs: [
        `${contact.businessName} is the trading name of ${business.owner}, a ${business.form} in ${business.state}, ${business.country}. ${about.independentText}`,
        `You can reach us at ${contact.email}.`,
      ],
    },
    {
      heading: 'Prices',
      paragraphs: [`Prices are in US dollars and include ${includedText}.${salesTax.collect ? ' Sales tax, where it applies, is worked out from the delivery address and added at checkout.' : ''} You pay the total shown at checkout.`],
    },
    {
      heading: 'Your order',
      paragraphs: [
        'Your order is confirmed once your payment goes through.',
        delivery.madeToOrderText,
        supplierCantFill.text,
      ],
    },
    {
      heading: 'Delivery',
      paragraphs: [deliveryTimeText, lateDelivery.text, 'The cancellation fee applies only when you change your mind.', shipping.destination, shipping.outsideArea],
      links: [{ href: '/shipping', text: 'Shipping and delivery' }],
    },
    {
      heading: 'Returns, damage, warranty and cancelling',
      paragraphs: ['These are set out on our Returns and warranty page, which is part of these terms.'],
      links: [{ href: '/returns', text: 'Returns and warranty' }],
    },
    {
      heading: 'Riding safely',
      paragraphs: [
        'Our bikes are intended for off-road use.',
        'Before you ride, check and follow the laws where you ride, including rules on where you may ride, rider age, registration and licensing.',
        'Always wear protective gear: a certified helmet, eye protection, gloves, boots and protective clothing.',
        'The rider is responsible for using the bike safely, within their ability, and for keeping it in good working order.',
      ],
    },
    {
      heading: 'Law',
      paragraphs: [`These terms are governed by the laws of the State of ${business.state}.`],
    },
    {
      heading: 'Changes',
      paragraphs: ['We may update these terms. The version on this website when you place your order applies to that order.'],
    },
  ] satisfies LegalSection[],
} as const;
