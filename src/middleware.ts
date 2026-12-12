// Runs before every page and endpoint (not before the static files in
// dist/client, which the Node adapter serves first). See src/lib/request-guard.ts.
import { defineMiddleware } from 'astro:middleware';
import { LOGIN_PATH, SESSION_COOKIE, accountForToken, isTeamApi, isTeamPath } from './lib/auth.ts';
import { loadConfig } from './lib/config.ts';
import { getDatabase } from './lib/db.ts';
import { countRequest, safely } from './lib/visits.ts';
import { oldSiteGone, oldSiteRedirect } from './lib/seo.ts';
import { addSecurityHeaders, guardRequest, hostnameFromHostHeader, isCrossSiteSubmission, isUnusedBuiltIn } from './lib/request-guard.ts';

// Read on the first request, not at import: Astro also loads this file at build
// time to make the prerendered files (/sitemap.xml, /robots.txt), when no copy's
// settings exist. src/start.ts has checked the settings before the server starts.
let config: ReturnType<typeof loadConfig> | undefined;

export const onRequest = defineMiddleware(async (context, next) => {
  // Files made at build time are static: served before the middleware at runtime.
  if (context.isPrerendered) return next();
  config ??= loadConfig();
  // Not context.url.hostname: Astro puts "localhost" there for any name
  // not in its security.allowedDomains, which would let every name through.
  const hostname = hostnameFromHostHeader(context.request.headers.get('host'));
  const result = guardRequest(
    {
      hostname,
      clientAddress: context.clientAddress,
      headers: context.request.headers,
    },
    config,
  );
  if (!result.allowed) {
    return new Response('Unknown host name.\n', {
      status: 421,
      headers: { 'Content-Type': 'text/plain; charset=utf-8', 'X-Robots-Tag': 'noindex' },
    });
  }
  // Our own forged-form check (Astro's checkOrigin is off: see astro.config.mjs).
  if (isCrossSiteSubmission(context.request.method, context.request.headers, hostname)) {
    return new Response('Form submissions from other websites are not accepted.\n', {
      status: 403,
      headers: { 'Content-Type': 'text/plain; charset=utf-8', 'X-Robots-Tag': 'noindex' },
    });
  }
  // Astro's built-in endpoints we don't use (request-guard.ts): not found.
  if (isUnusedBuiltIn(context.url.pathname)) {
    const missing = new Response('Not found.\n', { status: 404, headers: { 'Content-Type': 'text/plain; charset=utf-8', 'X-Robots-Tag': 'noindex' } });
    addSecurityHeaders(missing.headers);
    return missing;
  }
  // Old-site files that will never come back (src/lib/seo.ts): gone, so search engines drop them.
  if (oldSiteGone(context.url.pathname)) {
    const gone = new Response('Gone.\n', { status: 410, headers: { 'Content-Type': 'text/plain; charset=utf-8', 'X-Robots-Tag': 'noindex' } });
    addSecurityHeaders(gone.headers);
    return gone;
  }
  // Old-site addresses search engines know (src/lib/seo.ts): moved for good.
  const moved = oldSiteRedirect(context.url.pathname);
  if (moved && (context.request.method === 'GET' || context.request.method === 'HEAD')) {
    const redirect = new Response(null, { status: 301, headers: { Location: moved } });
    addSecurityHeaders(redirect.headers);
    return redirect;
  }
  context.locals.visitorIp = result.visitorIp;
  context.locals.secure = result.secure;
  // Team addresses: checked here, on the server, on every request (Module 11).
  // Hiding a link is not security. The login page itself is the one exception.
  const team = isTeamPath(context.url.pathname);
  if (team) {
    const account = accountForToken(getDatabase(), context.cookies.get(SESSION_COOKIE)?.value);
    if (!account || account.role !== 'team') {
      const headers = { 'Cache-Control': 'no-store', 'X-Robots-Tag': 'noindex' };
      const denied = isTeamApi(context.url.pathname)
        ? new Response('{"error":"Log in as team first."}\n', { status: 401, headers: { ...headers, 'Content-Type': 'application/json' } })
        : new Response(null, { status: 303, headers: { ...headers, Location: LOGIN_PATH } });
      addSecurityHeaders(denied.headers);
      return denied;
    }
    context.locals.account = account;
  }
  const started = performance.now();
  let response: Response;
  try {
    response = await next();
  } catch (error) {
    safely('a failed request', () => countRequest(getDatabase(), context.url.pathname, 500, performance.now() - started));
    throw error;
  }
  // Every answered request, with failed and slow ones (src/lib/visits.ts): totals only.
  safely('a request', () => countRequest(getDatabase(), context.url.pathname, response.status, performance.now() - started));
  // A redirect made with Response.redirect() has locked headers: copy it first.
  try { response.headers.set('X-Probe', '1'); response.headers.delete('X-Probe'); }
  catch { response = new Response(response.body, response); }
  if (result.noindex || team || context.url.pathname.toLowerCase().startsWith(LOGIN_PATH)) {
    response.headers.set('X-Robots-Tag', 'noindex');
  }
  if (team) response.headers.set('Cache-Control', 'no-store');
  // Order pages carry their key in the address: never cached, never sent on as a referrer,
  // also when the page answers "not found" (pre-launch audit, 2026-12-10).
  if (context.url.pathname.startsWith('/order/')) {
    response.headers.set('Cache-Control', 'no-store');
    response.headers.set('Referrer-Policy', 'no-referrer');
  }
  addSecurityHeaders(response.headers);
  return response;
});
