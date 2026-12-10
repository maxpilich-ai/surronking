// POST /api/visit: the visit report from src/components/VisitReport.astro
// (Module 11 step 3; src/lib/visits.ts). Always answers 204 with nothing in it,
// counted or not, so it tells a sender nothing. Small reports only, a limited
// number per visitor per hour (counted in memory, never stored).
import type { APIRoute } from 'astro';
import { createRateLimiter } from '../../lib/contact.ts';
import { loadConfig } from '../../lib/config.ts';
import { getDatabase } from '../../lib/db.ts';
import { REPORT_MAX_BYTES, countReport, safely } from '../../lib/visits.ts';

/** Reports one visitor may send per hour: far more than a person browsing makes. */
export const REPORTS_PER_HOUR = 300;
const limiter = createRateLimiter(REPORTS_PER_HOUR);
const nothing = () => new Response(null, { status: 204, headers: { 'Cache-Control': 'no-store' } });

export const POST: APIRoute = async ({ request, locals }) => {
  const type = request.headers.get('content-type') ?? '';
  const length = Number(request.headers.get('content-length') ?? NaN);
  if (!/^(application\/json|text\/plain)/i.test(type) || !(length <= REPORT_MAX_BYTES)) return nothing();
  if (!limiter.allowed(locals.visitorIp)) return nothing();
  limiter.record(locals.visitorIp);
  let body: unknown;
  try {
    const text = await request.text();
    if (text.length > REPORT_MAX_BYTES) return nothing();
    body = JSON.parse(text);
  } catch {
    return nothing();
  }
  safely('a visit report', () => {
    countReport(getDatabase(), body, { ownHosts: loadConfig().allowedHosts, userAgent: request.headers.get('user-agent') ?? '' });
  });
  return nothing();
};
