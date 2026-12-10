// Asks Stripe (TEST mode only) whether it accepts our Checkout request with sales tax switched
// on, then closes the session at once. No money moves; nothing is saved in any site data folder.
//   node notes/2026-12-10-sales-tax/stripe-test-session.ts
import os from 'node:os';
import path from 'node:path';
import { mkdtempSync, rmSync } from 'node:fs';
import Stripe from 'stripe';
import { products } from '../../src/data/products.ts';
import { sessionParams } from '../../src/lib/checkout.ts';
import { openDatabase } from '../../src/lib/db.ts';
import { startOrder } from '../../src/lib/orders.ts';
import { STRIPE_API_VERSION } from '../../src/lib/stripe.ts';

const key = process.env.SK_STRIPE_TEST_SECRET_KEY;
if (!key || !/^(sk|rk)_test_/.test(key)) throw new Error('SK_STRIPE_TEST_SECRET_KEY must be a test key');
const stripe = new Stripe(key, { apiVersion: STRIPE_API_VERSION });
const dir = mkdtempSync(path.join(os.tmpdir(), 'tax-test-'));
const db = openDatabase(dir);
try {
  const bike = products[0]!;
  for (const collectTax of [false, true]) {
    const { order, key: k } = startOrder(db, bike, bike.colours[0]!.name);
    try {
      const s = await stripe.checkout.sessions.create(sessionParams(order, k, bike, 'https://example.com', collectTax));
      console.log(`tax ${collectTax ? 'on ' : 'off'}: Stripe accepted it: automatic_tax ${JSON.stringify(s.automatic_tax)}, subtotal ${s.amount_subtotal}, total ${s.amount_total}`);
      await stripe.checkout.sessions.expire(s.id);
      console.log('         session closed');
    } catch (e) {
      console.log(`tax ${collectTax ? 'on ' : 'off'}: Stripe refused: ${(e as Error).message}`);
    }
  }
} finally {
  db.close();
  rmSync(dir, { recursive: true, force: true });
}
