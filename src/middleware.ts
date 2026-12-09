// Runs before every page and endpoint (not before the static files in
// dist/client, which the Node adapter serves first). See src/lib/request-guard.ts.
import { defineMiddleware } from 'astro:middleware';
import { loadConfig } from './lib/config.ts';
import { addSecurityHeaders, guardRequest, hostnameFromHostHeader, isCrossSiteSubmission } from './lib/request-guard.ts';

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
  context.locals.visitorIp = result.visitorIp;
  context.locals.secure = result.secure;
  let response = await next();
  // A redirect made with Response.redirect() has locked headers: copy it first.
  try { response.headers.set('X-Probe', '1'); response.headers.delete('X-Probe'); }
  catch { response = new Response(response.body, response); }
  if (result.noindex) response.headers.set('X-Robots-Tag', 'noindex');
  addSecurityHeaders(response.headers);
  return response;
});
