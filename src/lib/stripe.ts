// The one place the site talks to Stripe. Keys come from the environment
// (stripe-keys.ts); without them, checkout stays closed and the webhook refuses.
import Stripe from 'stripe';
import { loadConfig } from './config.ts';
import { stripeKeys } from './stripe-keys.ts';

/** Pinned, so a Stripe change can't silently change our requests (checked 2026-12-08, stripe 23.3.0). */
export const STRIPE_API_VERSION = '2026-11-18.endive';

let cached: { client: Stripe; webhookSecret: string } | null | undefined;

function connect() {
  if (cached === undefined) {
    const keys = stripeKeys(loadConfig().siteCopy);
    if (!keys.ok) {
      console.error(`stripe: checkout is closed on this copy.\n  - ${keys.problems.join('\n  - ')}`);
      cached = null;
    } else {
      cached = {
        client: new Stripe(keys.secretKey, { apiVersion: STRIPE_API_VERSION, maxNetworkRetries: 1, timeout: 20_000 }),
        webhookSecret: keys.webhookSecret,
      };
    }
  }
  return cached;
}

/** Whether this copy has usable Stripe keys (without them checkout stays closed). */
export function hasCheckoutKeys(): boolean {
  return connect() !== null;
}

/** Creates a Checkout Session, or undefined when this copy has no usable keys. */
export function sessionCreator() {
  const s = connect();
  return s ? (params: Stripe.Checkout.SessionCreateParams) => s.client.checkout.sessions.create(params) : undefined;
}

/** Checks a webhook's signature and returns the event, or undefined when this copy has no usable keys. */
export function eventVerifier() {
  const s = connect();
  return s ? (rawBody: string, signature: string) => s.client.webhooks.constructEvent(rawBody, signature, s.webhookSecret) : undefined;
}
