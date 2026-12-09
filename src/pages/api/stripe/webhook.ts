// POST /api/stripe/webhook: Stripe tells us about checkouts. Only events with a
// valid Stripe signature are used (src/lib/checkout.ts). The answer goes back
// at once; the order emails are sent after.
import type { APIRoute } from 'astro';
import { handleStripeEvent } from '../../../lib/checkout.ts';
import { loadConfig } from '../../../lib/config.ts';
import { getDatabase } from '../../../lib/db.ts';
import { sendMail } from '../../../lib/mail.ts';
import { eventVerifier } from '../../../lib/stripe.ts';

const MAX_BODY = 1_000_000;

export const POST: APIRoute = async ({ request }) => {
  const verify = eventVerifier();
  if (!verify) return new Response('Webhook not set up on this copy.', { status: 503 });
  const length = Number(request.headers.get('content-length') ?? NaN);
  if (!(length <= MAX_BODY)) return new Response('Too large.', { status: 413 });
  // The signature covers the exact bytes Stripe sent, so read the raw text.
  const raw = await request.text();
  const outcome = handleStripeEvent(raw, request.headers.get('stripe-signature') ?? '', {
    db: getDatabase(),
    verify,
    siteUrl: loadConfig().siteUrl,
  });
  console.log(`stripe webhook: ${outcome.status} ${outcome.note}`);
  for (const email of outcome.emails) {
    sendMail(email).then(
      (result) => { if (!result.ok) console.error(`stripe webhook: email "${email.subject}" failed: ${result.error}`); },
      (error) => console.error(`stripe webhook: email "${email.subject}" failed: ${(error as Error).message}`),
    );
  }
  return new Response(outcome.note, { status: outcome.status, headers: { 'Content-Type': 'text/plain' } });
};
