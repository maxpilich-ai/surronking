// Orders in the database (table `orders`, db.ts version 3). The price, bike and
// colour are copied from products.ts when the order starts, never taken from
// the browser. Status moves started -> paid | failed | expired, each change in
// one UPDATE that only matches the expected earlier status, so a webhook that
// arrives twice changes nothing the second time.
import { createHash, randomBytes, timingSafeEqual } from 'node:crypto';
import type { DatabaseSync } from 'node:sqlite';
import { shipping } from '../data/policies.ts';
import type { Product } from '../data/products.ts';

export type OrderStatus = 'started' | 'paid' | 'failed' | 'expired';

export interface Order {
  id: string;
  created_at: string;
  status: OrderStatus;
  bike_slug: string;
  bike_name: string;
  colour: string;
  amount_cents: number;
  /** Sales tax Stripe added on top of amount_cents (db.ts version 8); 0 while tax is off. */
  tax_cents: number;
  currency: string;
  stripe_session_id: string | null;
  paid_at: string | null;
  customer_name: string | null;
  customer_email: string | null;
  customer_phone: string | null;
  ship_name: string | null;
  ship_line1: string | null;
  ship_line2: string | null;
  ship_city: string | null;
  ship_state: string | null;
  ship_postal_code: string | null;
  ship_country: string | null;
  outside_area: number | null;
  /** What the team has done with a paid order (db.ts version 5; src/lib/fulfilment.ts). */
  progress: 'sent_to_supplier' | 'shipped' | 'delivered' | 'cancelled' | null;
  /** The carrier's name, typed by the team at Shipped (db.ts version 7). */
  carrier: string | null;
  tracking_number: string | null;
  tracking_url: string | null;
  supplier_at: string | null;
  shipped_at: string | null;
  delivered_at: string | null;
  cancelled_at: string | null;
}

// Order numbers people can read out: no 0/O or 1/I/L.
const ALPHABET = '23456789ABCDEFGHJKMNPQRSTUVWXYZ';
export const newOrderId = (): string => 'SK-' + Array.from(randomBytes(10), (b) => ALPHABET[b % ALPHABET.length]).join('');
/** The secret part of the confirmation link. */
export const newAccessKey = (): string => randomBytes(24).toString('base64url');
const hashKey = (key: string) => createHash('sha256').update(key).digest('hex');

/** Saves a new order (status "started") and returns it with its access key. */
export function startOrder(db: DatabaseSync, bike: Product, colour: string, ids = { id: newOrderId(), key: newAccessKey() }) {
  db.prepare(
    `INSERT INTO orders (id, status, bike_slug, bike_name, colour, amount_cents, currency, access_hash)
     VALUES (?, 'started', ?, ?, ?, ?, 'usd', ?)`,
  ).run(ids.id, bike.slug, bike.name, colour, Math.round(bike.priceUsd * 100), hashKey(ids.key));
  return { order: getOrder(db, ids.id)!, key: ids.key };
}

export function getOrder(db: DatabaseSync, id: string): Order | undefined {
  const row = db.prepare('SELECT * FROM orders WHERE id = ?').get(id);
  return row ? ({ ...row } as unknown as Order) : undefined;
}

/** The order, only if the key from the confirmation link matches. */
export function getOrderWithKey(db: DatabaseSync, id: string, key: string): Order | undefined {
  if (!id || !key) return undefined;
  const row = db.prepare('SELECT access_hash FROM orders WHERE id = ?').get(id) as { access_hash: string } | undefined;
  if (!row) return undefined;
  const given = Buffer.from(hashKey(key), 'hex');
  const stored = Buffer.from(row.access_hash, 'hex');
  return given.length === stored.length && timingSafeEqual(given, stored) ? getOrder(db, id) : undefined;
}

export function attachSession(db: DatabaseSync, id: string, sessionId: string): void {
  db.prepare(`UPDATE orders SET stripe_session_id = ?, updated_at = strftime('%Y-%m-%dT%H:%M:%SZ', 'now') WHERE id = ?`).run(sessionId, id);
}

/** What the buyer paid in all: the price plus any sales tax, in cents. */
export const paidCents = (o: Pick<Order, 'amount_cents' | 'tax_cents'>): number => o.amount_cents + (o.tax_cents ?? 0);

/** Lower 48 states and DC (policies.ts). */
export const inDeliveryArea = (country: string | null | undefined, state: string | null | undefined): boolean =>
  shipping.countries.includes((country ?? '').toUpperCase() as 'US') && (shipping.states as readonly string[]).includes((state ?? '').toUpperCase());

export interface PaidDetails {
  customerName: string | null;
  customerEmail: string | null;
  customerPhone: string | null;
  /** Sales tax in cents, from Stripe's total_details.amount_tax. */
  taxCents?: number;
  ship: { name: string | null; line1: string | null; line2: string | null; city: string | null; state: string | null; postalCode: string | null; country: string | null };
}

/** started -> paid, with the customer's details. True only the first time. */
export function markPaid(db: DatabaseSync, id: string, sessionId: string, d: PaidDetails): boolean {
  const result = db.prepare(
    `UPDATE orders SET status = 'paid', paid_at = strftime('%Y-%m-%dT%H:%M:%SZ', 'now'),
       customer_name = ?, customer_email = ?, customer_phone = ?,
       ship_name = ?, ship_line1 = ?, ship_line2 = ?, ship_city = ?, ship_state = ?, ship_postal_code = ?, ship_country = ?,
       outside_area = ?, tax_cents = ?, updated_at = strftime('%Y-%m-%dT%H:%M:%SZ', 'now')
     WHERE id = ? AND stripe_session_id = ? AND status = 'started'`,
  ).run(
    d.customerName, d.customerEmail, d.customerPhone,
    d.ship.name, d.ship.line1, d.ship.line2, d.ship.city, d.ship.state, d.ship.postalCode, d.ship.country,
    inDeliveryArea(d.ship.country, d.ship.state) ? 0 : 1, d.taxCents ?? 0,
    id, sessionId,
  );
  return Number(result.changes) === 1;
}

/** started -> failed or expired. True only the first time. */
export function markClosed(db: DatabaseSync, id: string, sessionId: string, status: 'failed' | 'expired'): boolean {
  const result = db.prepare(
    `UPDATE orders SET status = ?, updated_at = strftime('%Y-%m-%dT%H:%M:%SZ', 'now') WHERE id = ? AND stripe_session_id = ? AND status = 'started'`,
  ).run(status, id, sessionId);
  return Number(result.changes) === 1;
}
