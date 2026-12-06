// Runs before every page and endpoint (not before the static files in
// dist/client, which the Node adapter serves first). See src/lib/request-guard.ts.
import { defineMiddleware } from 'astro:middleware';
import { loadConfig } from './lib/config.ts';
import { guardRequest, hostnameFromHostHeader } from './lib/request-guard.ts';

const config = loadConfig();

export const onRequest = defineMiddleware(async (context, next) => {
  const result = guardRequest(
    {
      // Not context.url.hostname: Astro puts "localhost" there for any name
      // not in its security.allowedDomains, which would let every name through.
      hostname: hostnameFromHostHeader(context.request.headers.get('host')),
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
  context.locals.visitorIp = result.visitorIp;
  context.locals.secure = result.secure;
  const response = await next();
  if (result.noindex) response.headers.set('X-Robots-Tag', 'noindex');
  return response;
});
