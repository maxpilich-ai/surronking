// The checkout (Module 8, step 6; handbook "a checkout that carries the order").
//
// 1. Buy posts bike + colour to /api/checkout. startCheckout() checks them
//    against products.ts, saves an order ("started") with the price from
//    products.ts, asks Stripe for a Checkout Session and sends the visitor there.
// 2. Stripe calls /api/stripe/webhook. handleStripeEvent() only trusts events
//    whose signature checks out, marks the order paid (once, even if the event
//    arrives twice) and returns the two emails to send: the customer's
//    confirmation and the owner's notice.
// Stripe itself is passed in (deps), so tests never call Stripe.
import type { DatabaseSync } from 'node:sqlite';
import type Stripe from 'stripe';
import { cancelling, contact, delivery, deliveryBooking, deliveryTimeText, salesTax, shipping, battery } from '../data/policies.ts';
import { products, type Product } from '../data/products.ts';
import { createRateLimiter, type RateLimiter } from './contact.ts';
import { formatCents, formatUsd } from './format.ts';
import { deliveryShort, includedNote } from './help.ts';
import { OWNER_MAILBOX, type MailMessage } from './mail.ts';
import { countEvent, safely } from './visits.ts';
import { attachSession, getOrder, markClosed, markPaid, paidCents, startOrder, type Order } from './orders.ts';

/** Checkouts one visitor may start per hour. */
export const CHECKOUTS_PER_HOUR = 10;
export const checkoutLimiter = createRateLimiter(CHECKOUTS_PER_HOUR);

/**
 * Whether Buy may open Stripe's checkout on this copy (owner, 2026-12-11): on the live copy only
 * once sales tax is collected (policies.ts salesTax.collect, after the Minnesota sales tax
 * permit), even if live Stripe keys are set before then. Until then the bike page shows "Get
 * notified when ordering opens" instead of Buy (buyOpen). Stage and dev keep testing checkout
 * with Stripe's test keys.
 */
export function checkoutOpen(siteCopy: string, collectTax: boolean = salesTax.collect): boolean {
  return siteCopy !== 'live' || collectTax;
}

/** Whether the bike page shows Buy: checkout is open on this copy and it has Stripe keys. */
export function buyOpen(siteCopy: string, hasKeys: boolean, collectTax: boolean = salesTax.collect): boolean {
  return checkoutOpen(siteCopy, collectTax) && hasKeys;
}

const text = (form: FormData, name: string) => {
  const v = form.get(name);
  return typeof v === 'string' ? v.trim() : '';
};

/** The bike and colour from the Buy form, only if both exist in products.ts. */
/**
 * The message the bike page shows after /api/checkout sent the buyer back with
 * ?checkout=<problem>. Only these two words: anything else (e.g. "toString",
 * "__proto__", from a made-up link) shows nothing (pre-launch audit, 2026-12-10).
 */
export const CHECKOUT_PROBLEMS = {
  busy: "Too many checkouts were started from here in the last hour. Please try again later, or write to us.",
  failed: "We couldn't open the payment page just now. Nothing was charged. Please try again in a moment.",
} as const;

export function checkoutProblemText(problem: string | null): string | undefined {
  return problem && Object.hasOwn(CHECKOUT_PROBLEMS, problem) ? CHECKOUT_PROBLEMS[problem as keyof typeof CHECKOUT_PROBLEMS] : undefined;
}

export function readBuyForm(form: FormData): { bike: Product; colour: string } | undefined {
  const bike = products.find((p) => p.slug === text(form, 'bike'));
  const colour = bike?.colours.find((c) => c.name === text(form, 'colour'))?.name;
  return bike && colour ? { bike, colour } : undefined;
}

/** What Stripe is asked for. Everything comes from products.ts and the order. */
export function sessionParams(order: Order, key: string, bike: Product, siteUrl: string, collectTax: boolean = salesTax.collect): Stripe.Checkout.SessionCreateParams {
  const base = siteUrl.replace(/\/$/, '');
  const metadata = { order_id: order.id, bike: bike.slug, colour: order.colour };
  return {
    mode: 'payment',
    client_reference_id: order.id,
    metadata,
    payment_intent_data: { metadata, description: `${order.id}: ${bike.name}, ${order.colour}` },
    // Sales tax (policies.ts salesTax): only when switched on. Stripe then adds it on top of the
    // price ("exclusive"), from the delivery address. Off: nothing about tax is sent, no tax.
    ...(collectTax ? { automatic_tax: { enabled: true } } : {}),
    line_items: [{
      quantity: 1,
      price_data: {
        currency: order.currency,
        unit_amount: order.amount_cents,
        ...(collectTax ? { tax_behavior: 'exclusive' as const } : {}),
        product_data: {
          name: `${bike.name}, ${order.colour}`,
          ...(collectTax ? { tax_code: salesTax.stripeTaxCode } : {}),
          description: `${includedNote}. ${delivery.madeToOrder ? 'Made to order, usually delivered' : 'Usually delivered'} ${deliveryShort}. ${shipping.areaShort}.`,
        },
      },
    }],
    shipping_address_collection: { allowed_countries: ['US'] },
    // The carrier books delivery by phone or email (policies.ts deliveryBooking).
    phone_number_collection: { enabled: true },
    success_url: `${base}/order/${order.id}?key=${encodeURIComponent(key)}`,
    cancel_url: `${base}/bikes/${bike.slug}`,
  };
}

export interface StartDeps {
  db: DatabaseSync;
  /** Creates the Stripe Checkout Session; undefined when this copy has no Stripe keys. */
  createSession?: (params: Stripe.Checkout.SessionCreateParams) => Promise<{ id: string; url: string | null }>;
  siteUrl: string;
  limiter: RateLimiter;
}

export type StartOutcome =
  | { kind: 'redirect'; url: string; orderId: string }
  | { kind: 'invalid' }
  | { kind: 'limited' }
  | { kind: 'not-open' }
  | { kind: 'failed'; orderId?: string };

export async function startCheckout(form: FormData, visitor: string, deps: StartDeps): Promise<StartOutcome> {
  const picked = readBuyForm(form);
  if (!picked) return { kind: 'invalid' };
  safely('press-buy', () => countEvent(deps.db, 'press-buy'));
  if (!deps.createSession) return { kind: 'not-open' };
  if (!deps.limiter.allowed(visitor)) return { kind: 'limited' };
  deps.limiter.record(visitor);
  const { order, key } = startOrder(deps.db, picked.bike, picked.colour);
  try {
    const session = await deps.createSession(sessionParams(order, key, picked.bike, deps.siteUrl));
    if (!session.url) return { kind: 'failed', orderId: order.id };
    attachSession(deps.db, order.id, session.id);
    safely('checkout-started', () => countEvent(deps.db, 'checkout-started'));
    return { kind: 'redirect', url: session.url, orderId: order.id };
  } catch (error) {
    console.error(`checkout: Stripe refused to start order ${order.id}: ${(error as Error).message}`);
    return { kind: 'failed', orderId: order.id };
  }
}

// ---- After payment ---------------------------------------------------------

const address = (o: Order) =>
  [o.ship_name, o.ship_line1, o.ship_line2, [o.ship_city, o.ship_state, o.ship_postal_code].filter(Boolean).join(' '), o.ship_country]
    .filter(Boolean).join('\n');

/**
 * The lines of "What happens next", for the buyer's email and the confirmation page.
 * An address outside the delivery area gets only the cancel-and-refund line: no made-to-order
 * or battery lines for a bike that won't come (owner, 2026-12-08).
 */
export function nextSteps(o: Pick<Order, 'outside_area'>): string[] {
  if (o.outside_area === 1) return [shipping.outsideAreaOrder];
  return [
    deliveryTimeText, deliveryBooking.text, shipping.noticeText, cancelling.shortText, battery.text,
  ];
}

/**
 * What the buyer paid, for emails and the order page: "$3,100 (shipping included)", or with sales
 * tax "$3,317.25: $3,100 (shipping included) plus $217.25 sales tax".
 */
export function paidText(o: Pick<Order, 'amount_cents' | 'tax_cents'>): string {
  const price = `${formatUsd(o.amount_cents / 100)}${includedNote ? ` (${includedNote.toLowerCase()})` : ''}`;
  return o.tax_cents > 0 ? `${formatCents(paidCents(o))}: ${price} plus ${formatCents(o.tax_cents)} sales tax` : price;
}

/** The customer's confirmation and the owner's notice for a paid order. */
export function orderEmails(o: Order, siteUrl: string): MailMessage[] {
  const what = `${o.bike_name}, ${o.colour}`;
  const price = paidText(o);
  const customer: MailMessage = {
    to: o.customer_email ?? '',
    subject: `Your ${contact.businessName} order ${o.id}`,
    text: [
      `Thank you${o.customer_name ? `, ${o.customer_name}` : ''}. We have your order and your payment.`,
      '',
      `Order: ${o.id}`,
      `Bike: ${what}`,
      `Paid: ${price}`,
      '',
      'Delivery to:',
      address(o),
      '',
      'What happens next',
      ...nextSteps(o),
      '',
      `Questions? Reply to this email or write to ${contact.email}.`,
      `${contact.businessName}, ${siteUrl.replace(/\/$/, '')}`,
    ].join('\n'),
  };
  const outside = o.outside_area === 1;
  const owner: MailMessage = {
    to: OWNER_MAILBOX,
    ...(o.customer_email ? { replyTo: o.customer_email } : {}),
    subject: `${outside ? 'CHECK: outside delivery area. ' : ''}New order ${o.id}: ${what}`,
    text: [
      ...(outside ? [
        `This address is outside the delivery area (${shipping.areaShort}).`,
        'Cancel this order and refund it in full in the Stripe Dashboard.',
        '',
      ] : []),
      `Order: ${o.id}`,
      `Bike: ${what}`,
      `Paid: ${price}`,
      '',
      `Customer: ${o.customer_name ?? '(no name)'}`,
      `Email: ${o.customer_email ?? '(none)'}`,
      `Phone: ${o.customer_phone ?? '(none)'}`,
      '',
      'Deliver to:',
      address(o),
      '',
      `Stripe Checkout Session: ${o.stripe_session_id}`,
    ].join('\n'),
  };
  return o.customer_email ? [customer, owner] : [owner];
}

export interface WebhookDeps {
  db: DatabaseSync;
  /** Checks the signature and parses the event; throws if it doesn't check out. */
  verify: (rawBody: string, signature: string) => Stripe.Event;
  siteUrl: string;
  /** Whether sales tax is collected; policies.ts salesTax.collect unless a test says otherwise. */
  collectTax?: boolean;
}

export interface WebhookOutcome {
  status: number;
  note: string;
  /** Emails to send after answering Stripe (Stripe waits for the answer). */
  emails: MailMessage[];
}

const details = (s: Stripe.Checkout.Session) => {
  const ship = s.collected_information?.shipping_details;
  const a = ship?.address;
  return {
    customerName: s.customer_details?.name ?? null,
    customerEmail: s.customer_details?.email ?? null,
    customerPhone: s.customer_details?.phone ?? null,
    taxCents: s.total_details?.amount_tax ?? 0,
    ship: {
      name: ship?.name ?? null, line1: a?.line1 ?? null, line2: a?.line2 ?? null, city: a?.city ?? null,
      state: a?.state ?? null, postalCode: a?.postal_code ?? null, country: a?.country ?? null,
    },
  };
};

export function handleStripeEvent(rawBody: string, signature: string, deps: WebhookDeps): WebhookOutcome {
  let event: Stripe.Event;
  try {
    event = deps.verify(rawBody, signature);
  } catch {
    return { status: 400, note: 'signature did not check out', emails: [] };
  }
  const done = (note: string, emails: MailMessage[] = []): WebhookOutcome => ({ status: 200, note: `${event.type}: ${note}`, emails });
  if (!event.type.startsWith('checkout.session.')) return done('not handled');

  const session = event.data.object as Stripe.Checkout.Session;
  const orderId = session.client_reference_id ?? session.metadata?.order_id ?? '';
  const order = getOrder(deps.db, orderId);
  if (!order || order.stripe_session_id !== session.id) return done(`no matching order for ${orderId || 'this session'}`);

  switch (event.type) {
    case 'checkout.session.completed':
    case 'checkout.session.async_payment_succeeded': {
      if (session.payment_status !== 'paid') return done(`${order.id} not paid yet (${session.payment_status})`);
      // The bike's price must match exactly; on top of it only sales tax, and only while it is
      // switched on (policies.ts salesTax).
      const tax = session.total_details?.amount_tax ?? 0;
      const collectTax = deps.collectTax ?? salesTax.collect;
      const taxOk = tax === 0 || (collectTax && tax > 0);
      if (session.amount_subtotal !== order.amount_cents || session.amount_total !== order.amount_cents + tax || !taxOk || session.currency !== order.currency) {
        console.error(`checkout: order ${order.id} paid ${session.amount_total} ${session.currency} (tax ${tax}), expected ${order.amount_cents} ${order.currency}${collectTax ? ' plus tax' : ''}`);
        return done(`${order.id} amount does not match; not marked paid`);
      }
      if (!markPaid(deps.db, order.id, session.id, details(session))) return done(`${order.id} already handled`);
      safely('paid', () => countEvent(deps.db, 'paid'));
      return done(`${order.id} paid`, orderEmails(getOrder(deps.db, order.id)!, deps.siteUrl));
    }
    case 'checkout.session.async_payment_failed':
      return done(markClosed(deps.db, order.id, session.id, 'failed') ? `${order.id} failed` : `${order.id} already handled`);
    case 'checkout.session.expired':
      return done(markClosed(deps.db, order.id, session.id, 'expired') ? `${order.id} expired` : `${order.id} already handled`);
    default:
      return done('not handled');
  }
}
