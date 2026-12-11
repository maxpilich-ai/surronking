// POST /api/checkout: the Buy button. Starts a Stripe checkout for one bike and
// colour (src/lib/checkout.ts) and sends the visitor to Stripe's page.
import type { APIRoute } from 'astro';
import { checkoutLimiter, checkoutOpen, startCheckout } from '../../lib/checkout.ts';
import { loadConfig } from '../../lib/config.ts';
import { getDatabase } from '../../lib/db.ts';
import { sessionCreator } from '../../lib/stripe.ts';

const MAX_BODY = 2000;

export const POST: APIRoute = async ({ request, locals, redirect }) => {
  const type = request.headers.get('content-type') ?? '';
  const length = Number(request.headers.get('content-length') ?? NaN);
  if (!/^(application\/x-www-form-urlencoded|multipart\/form-data)/i.test(type) || !(length <= MAX_BODY)) {
    return new Response('Not a Buy form.', { status: 400 });
  }
  const form = await request.formData();
  const config = loadConfig();
  const outcome = await startCheckout(form, locals.visitorIp, {
    db: getDatabase(),
    // Closed on live until sales tax is collected: "Checkout opens soon" (lib/checkout.ts).
    createSession: checkoutOpen(config.siteCopy) ? sessionCreator() : undefined,
    siteUrl: config.siteUrl,
    limiter: checkoutLimiter,
  });
  const back = (problem: string) => redirect(`/bikes/${encodeURIComponent(String(form.get('bike') ?? ''))}?checkout=${problem}#buy`, 303);
  switch (outcome.kind) {
    case 'redirect':
      return redirect(outcome.url, 303);
    case 'not-open':
      // Checkout closed, or no Stripe keys on this copy: the "Checkout opens soon" page, which takes the same form (307 keeps the POST).
      return new Response(null, { status: 307, headers: { Location: '/checkout' } });
    case 'invalid':
      return redirect('/#bikes', 303);
    case 'limited':
      return back('busy');
    case 'failed':
      return back('failed');
  }
};
