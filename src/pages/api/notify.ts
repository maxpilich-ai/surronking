// POST /api/notify: "Get notified when checkout opens" on a bike page (src/lib/notify.ts).
// Works without JavaScript: saves the sign-up and sends the visitor back to the bike page,
// which shows the result next to the form.
import type { APIRoute } from 'astro';
import { getDatabase } from '../../lib/db.ts';
import { NOTIFY_FORM_MAX_BYTES, handleNotify, notifyLimiter, saveNotifyRequest } from '../../lib/notify.ts';

export const POST: APIRoute = async ({ request, locals, redirect }) => {
  const type = request.headers.get('content-type') ?? '';
  const length = Number(request.headers.get('content-length') ?? NaN);
  if (!/^(application\/x-www-form-urlencoded|multipart\/form-data)/i.test(type) || !(length <= NOTIFY_FORM_MAX_BYTES)) {
    return new Response('Not a sign-up form.', { status: 400 });
  }
  const outcome = handleNotify(await request.formData(), locals.visitorIp, {
    limiter: notifyLimiter,
    save: (email, bike) => saveNotifyRequest(getDatabase(), email, bike.slug),
  });
  if (outcome.status === 'no-bike') return redirect('/#bikes', 303);
  const status = outcome.status === 'trapped' ? 'saved' : outcome.status;
  // A fresh page shows the result, so reloading cannot send it twice.
  return redirect(`/bikes/${encodeURIComponent(outcome.bike.slug)}?notify=${status}#notify`, 303);
};
