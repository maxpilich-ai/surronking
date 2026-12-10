// What happens to a paid order after payment (Module 11 step 2; owner's steps,
// 2026-12-09): Paid -> Sent to supplier -> Shipped -> Delivered, one step at a
// time, or Cancelled before it ships. Stored in orders.progress (db.ts version 5);
// orders.status stays Stripe's. Shipped needs the carrier, tracking number and website,
// and emails the buyer the shipping notice the Shipping page promises; Delivered
// emails the return and warranty dates. Every change goes in the action log.
// Each change is one UPDATE that only matches the expected earlier step, so two
// tabs (or a double click) can never move an order twice.
import type { DatabaseSync } from 'node:sqlite';
import { battery, cancelling, contact, damage, delivery, deliveryBooking, returns, warranty, wearParts } from '../data/policies.ts';
import { isoTime, logAction } from './auth.ts';
import { formatCents } from './format.ts';
import type { MailMessage } from './mail.ts';
import { getOrder, paidCents, type Order } from './orders.ts';

export type Step = 'paid' | 'sent_to_supplier' | 'shipped' | 'delivered' | 'cancelled';

export const STEP_LABEL: Record<Step, string> = {
  paid: 'Paid',
  sent_to_supplier: 'Sent to supplier',
  shipped: 'Shipped',
  delivered: 'Delivered',
  cancelled: 'Cancelled',
};

/** The same steps as the buyer reads them on their order page. */
export const BUYER_STEP_LABEL: Record<Step, string> = {
  paid: 'Order paid',
  sent_to_supplier: 'Ordered from our supplier',
  shipped: 'Shipped',
  delivered: 'Delivered',
  cancelled: 'Cancelled',
};

/** The main line, in order (Cancelled is off to the side). */
export const MAIN_STEPS: readonly Step[] = ['paid', 'sent_to_supplier', 'shipped', 'delivered'];

const NEXT: Record<Step, readonly Step[]> = {
  paid: ['sent_to_supplier', 'cancelled'],
  sent_to_supplier: ['shipped', 'cancelled'],
  shipped: ['delivered'],
  delivered: [],
  cancelled: [],
};

/** When each step happened (column in orders). */
export const STEP_TIME: Record<Exclude<Step, 'paid'>, keyof Order> = {
  sent_to_supplier: 'supplier_at',
  shipped: 'shipped_at',
  delivered: 'delivered_at',
  cancelled: 'cancelled_at',
};

/** Where a paid order is now. */
export const stepOf = (o: Pick<Order, 'progress'>): Step => o.progress ?? 'paid';

/**
 * The steps the team may choose next. Only for paid orders. An address outside
 * the delivery area can only be cancelled (and refunded in full, policies.ts).
 */
export function nextSteps(o: Pick<Order, 'status' | 'progress' | 'outside_area'>): Step[] {
  if (o.status !== 'paid') return [];
  const next = NEXT[stepOf(o)];
  return o.outside_area === 1 ? next.filter((s) => s === 'cancelled') : [...next];
}

// ---- Tracking ---------------------------------------------------------------

export const TRACKING_LIMITS = { carrierMax: 60, numberMax: 60, urlMax: 500 } as const;

export interface Tracking {
  /** The carrier's name, e.g. "UPS". Older shipped orders may have none. */
  carrier: string;
  number: string;
  url: string;
}

/** Checks the carrier, tracking number and website. Returns the cleaned values, or what is wrong with each. */
export function readTracking(carrierIn: string, numberIn: string, urlIn: string): { tracking: Tracking; errors: Partial<Record<keyof Tracking, string>> } {
  const carrier = carrierIn.trim().replace(/\s+/g, ' ');
  const number = numberIn.trim().replace(/\s+/g, ' ');
  const url = urlIn.trim();
  const errors: Partial<Record<keyof Tracking, string>> = {};
  if (!carrier) errors.carrier = 'Enter the carrier, for example UPS or FedEx.';
  else if (carrier.length > TRACKING_LIMITS.carrierMax) errors.carrier = `Keep it under ${TRACKING_LIMITS.carrierMax} characters.`;
  else if (!/^[A-Za-z0-9 &.,'()-]+$/.test(carrier)) errors.carrier = 'Use only letters, numbers, spaces and simple punctuation.';
  if (!number) errors.number = 'Enter the tracking number.';
  else if (number.length > TRACKING_LIMITS.numberMax) errors.number = `Keep it under ${TRACKING_LIMITS.numberMax} characters.`;
  else if (!/^[A-Za-z0-9 -]+$/.test(number)) errors.number = 'Use only letters, numbers, spaces and dashes.';
  if (!url) errors.url = 'Enter the tracking website.';
  else {
    let parsed: URL | undefined;
    try { parsed = new URL(url); } catch { /* checked below */ }
    if (!parsed || parsed.protocol !== 'https:' || parsed.username || parsed.password || !parsed.hostname.includes('.')) {
      errors.url = 'Enter the full website address, starting with https://';
    } else if (url.length > TRACKING_LIMITS.urlMax) errors.url = `Keep it under ${TRACKING_LIMITS.urlMax} characters.`;
  }
  return { tracking: { carrier, number, url }, errors };
}

// ---- The emails (owner's wording, 2026-12-09) ---------------------------------

// First name only (owner, 2026-12-09): "Hi Riley", not "Hi Riley Brooks".
const firstName = (name: string | null): string => (name ?? '').trim().split(/\s+/)[0] ?? '';
/** Like the order confirmation: the business name and the site's address (SITE_URL). */
const signOff = (siteUrl: string) => (siteUrl ? `${contact.businessName}, ${siteUrl.replace(/\/$/, '')}` : contact.businessName);
/** The full Returns and warranty rules on the site, when the address is known. */
const returnsLink = (siteUrl: string) => (siteUrl ? [`The full rules: ${siteUrl.replace(/\/$/, '')}/returns`] : []);

const hi = (o: Order) => (firstName(o.customer_name) ? `Hi ${firstName(o.customer_name)}` : 'Hi');

/** The shipping notice (policies.ts shipping.noticeText promises it). */
export function shippedEmail(o: Order, t: Tracking, siteUrl: string): MailMessage {
  return {
    to: o.customer_email ?? '',
    subject: `Your ${contact.businessName} order ${o.id} has shipped`,
    text: [
      `${hi(o)}, your ${o.bike_name} in ${o.colour} is on its way.`,
      '',
      ...(t.carrier ? [`Carrier: ${t.carrier}`] : []),
      `Tracking number: ${t.number}`,
      `Track it here: ${t.url}`,
      '',
      deliveryBooking.shippedText,
      '',
      `Questions? Reply to this email or write to ${contact.email}.`,
      signOff(siteUrl),
    ].join('\n'),
  };
}

/**
 * Sent when the order is marked delivered. The warranty counts from delivery, not from
 * the day the team marks it (owner, 2026-12-10: "runs from today" was wrong when marked
 * late). Reminds the buyer of the damage rule and signs off like the order confirmation.
 */
export function deliveredEmail(o: Order, siteUrl: string): MailMessage {
  return {
    to: o.customer_email ?? '',
    subject: `Your ${contact.businessName} order ${o.id} was delivered`,
    text: [
      `${hi(o)}, your ${o.bike_name} was delivered. ${battery.text}`,
      '',
      damage.text,
      '',
      `${returns.text} Your warranty counts from delivery: ${warranty.months} months on the main parts, ${wearParts.withinDays} days on wear parts.`,
      ...returnsLink(siteUrl),
      '',
      `Questions? Reply to this email or write to ${contact.email}.`,
      signOff(siteUrl),
    ].join('\n'),
  };
}

/** The email a step sends, or undefined (Sent to supplier and Cancelled send none; neither does an order without an email address). */
export function emailFor(o: Order, step: Step, siteUrl: string, tracking?: Tracking): MailMessage | undefined {
  if (!o.customer_email) return undefined;
  if (step === 'shipped' && tracking) return shippedEmail(o, tracking, siteUrl);
  if (step === 'delivered') return deliveredEmail(o, siteUrl);
  return undefined;
}

/** The email of the step the order is at now, for "send it again". */
export function currentEmail(o: Order, siteUrl: string): MailMessage | undefined {
  const step = stepOf(o);
  if (step === 'shipped' && o.tracking_number && o.tracking_url) return emailFor(o, 'shipped', siteUrl, { carrier: o.carrier ?? '', number: o.tracking_number, url: o.tracking_url });
  return emailFor(o, step, siteUrl);
}

// ---- Saving a step --------------------------------------------------------------

export type SaveResult = { ok: true; order: Order } | { ok: false; reason: string };

/**
 * Moves a paid order from `from` to `to`, if it is still at `from`. Shipped needs
 * checked tracking (readTracking); Cancelled needs `refunded` (done in Stripe first).
 */
export function saveStep(
  db: DatabaseSync,
  input: { id: string; from: Step; to: Step; actor: string; tracking?: Tracking; refunded?: boolean },
  now = new Date(),
): SaveResult {
  const order = getOrder(db, input.id);
  if (!order || order.status !== 'paid') return { ok: false, reason: 'This order is not paid.' };
  if (stepOf(order) !== input.from) return { ok: false, reason: 'Someone changed this order in the meantime. Here it is as it is now.' };
  if (!nextSteps(order).includes(input.to)) return { ok: false, reason: `${STEP_LABEL[input.to]} can't follow ${STEP_LABEL[input.from]}.` };
  if (input.to === 'shipped') {
    const t = input.tracking;
    if (!t || Object.keys(readTracking(t.carrier, t.number, t.url).errors).length) return { ok: false, reason: 'Shipped needs the carrier, tracking number and website.' };
  }
  if (input.to === 'cancelled' && !input.refunded) return { ok: false, reason: 'Refund the order in Stripe first, then tick the box.' };

  const at = isoTime(now);
  const column = STEP_TIME[input.to as Exclude<Step, 'paid'>];
  // A savepoint, so this also works inside a bigger transaction (tools/stage-seed.ts).
  db.exec('SAVEPOINT save_step');
  try {
    const result = db.prepare(
      `UPDATE orders SET progress = ?, ${column} = ?,
         carrier = CASE WHEN ? = 'shipped' THEN ? ELSE carrier END,
         tracking_number = CASE WHEN ? = 'shipped' THEN ? ELSE tracking_number END,
         tracking_url = CASE WHEN ? = 'shipped' THEN ? ELSE tracking_url END,
         updated_at = ?
       WHERE id = ? AND status = 'paid' AND progress IS ?`,
    ).run(
      input.to, at,
      input.to, input.tracking?.carrier ?? null,
      input.to, input.tracking?.number ?? null,
      input.to, input.tracking?.url ?? null,
      at, input.id, input.from === 'paid' ? null : input.from,
    );
    if (Number(result.changes) !== 1) {
      db.exec('ROLLBACK TO save_step; RELEASE save_step');
      return { ok: false, reason: 'Someone changed this order in the meantime. Here it is as it is now.' };
    }
    const detail = input.to === 'shipped' ? `${input.id}: ${input.tracking!.carrier} tracking ${input.tracking!.number} ${input.tracking!.url}` : input.id;
    logAction(db, input.actor, `order-${input.to.replaceAll('_', '-')}`, detail, now);
    db.exec('RELEASE save_step');
  } catch (error) {
    db.exec('ROLLBACK TO save_step; RELEASE save_step');
    throw error;
  }
  return { ok: true, order: getOrder(db, input.id)! };
}

// ---- Cancelling, as the policy says (policies.ts cancelling) ------------------

/** What cancelling this order would mean today, in the policy's numbers. */
export function cancelStage(o: Order, now = new Date()): string {
  const step = stepOf(o);
  if (step === 'cancelled') return 'Cancelled.';
  if (step === 'shipped' || step === 'delivered') return "Shipped: it can't be cancelled.";
  // Refunds are of what the buyer paid: the price plus any sales tax (policies.ts salesTax).
  const paid = paidCents(o);
  const what = o.tax_cents > 0 ? 'what was paid, with sales tax,' : 'the price';
  if (o.outside_area === 1) return `Outside the delivery area: cancel and refund in full (${formatCents(paid)}).`;
  const ordered = Date.parse(o.paid_at ?? o.created_at);
  // The Terms promise a full refund when the supplier can't fill it (policies.ts supplierCantFill).
  const supplier = ` If the supplier can't fill it and the buyer doesn't want a different bike: refund in full (${formatCents(paid)}).`;
  // The 10-week promise (policies.ts lateDelivery): past it, the buyer may cancel with no fee.
  if (now.getTime() - ordered > delivery.latestWeeks * 7 * 86_400_000) {
    return `Past the ${delivery.latestWeeks}-week promise and not shipped: tell the buyer, give a new date; if they cancel, refund in full with no fee (${formatCents(paid)}).`;
  }
  if (now.getTime() - ordered < cancelling.windowHours * 3_600_000) {
    return `Within ${cancelling.windowHours} hours of ordering: refund ${what} minus $${cancelling.earlyFeeUsd} (${formatCents(paid - cancelling.earlyFeeUsd * 100)}).${supplier}`;
  }
  return `After ${cancelling.windowHours} hours, before shipping: refund ${what} minus $${cancelling.lateFeeUsd} (${formatCents(paid - cancelling.lateFeeUsd * 100)}).${supplier}`;
}
