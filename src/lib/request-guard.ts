// Decides, for one request, what the server should do behind a Cloudflare
// Tunnel (handbook, Module 5). Kept free of Astro so it can be tested on its own;
// src/middleware.ts applies the result.
import { isIP } from 'node:net';

/** The only names search engines may index. Every other name gets "noindex". */
export const PUBLIC_HOSTS: readonly string[] = ['surronking.com', 'www.surronking.com'];

export interface GuardSettings {
  allowedHosts: readonly string[];
  behindCloudflare: boolean;
}

export interface GuardInput {
  /** The host name the visitor asked for, without the port. */
  hostname: string;
  /** The address of the machine that connected to us (the tunnel's is this PC). */
  clientAddress: string;
  headers: Headers;
}

export interface GuardResult {
  /** false = refuse the request: the name is not one of ours. */
  allowed: boolean;
  /** The visitor's real address, for anything that counts tries per visitor. */
  visitorIp: string;
  /** true = the visitor reached Cloudflare over https. */
  secure: boolean;
  /** true = send "X-Robots-Tag: noindex". */
  noindex: boolean;
}

const LOOPBACK = new Set(['127.0.0.1', '::1', '::ffff:127.0.0.1']);

/** True if the connection came from this machine, which is where the tunnel delivers requests. */
export const isLoopback = (address: string) => LOOPBACK.has(address);

/** The host name from a Host header ("new.surronking.com:443" -> "new.surronking.com"); "" if missing or invalid. */
export function hostnameFromHostHeader(host: string | null | undefined): string {
  if (!host) return '';
  try {
    return new URL(`http://${host}`).hostname;
  } catch {
    return '';
  }
}

const SAFE_METHODS = ['GET', 'HEAD', 'OPTIONS'];

/**
 * True if this request is a form post from another website (a forged
 * submission), which must be refused. Replaces Astro's checkOrigin, which
 * compares against "http://localhost:8080" behind the tunnel and so refuses our
 * own forms in browsers without Sec-Fetch-Site.
 * - Sec-Fetch-Site (all current browsers): only "same-origin" and "none" pass.
 * - Older browsers: the Origin header, if any, must name the host that was asked for.
 * Applies to every unsafe method and content type, not only form types.
 */
export function isCrossSiteSubmission(method: string, headers: Headers, hostname: string): boolean {
  if (SAFE_METHODS.includes(method.toUpperCase())) return false;
  const site = headers.get('sec-fetch-site');
  if (site) return site !== 'same-origin' && site !== 'none';
  const origin = headers.get('origin');
  if (!origin) return false;
  try {
    return new URL(origin).hostname.toLowerCase() !== hostname.toLowerCase().replace(/\.$/, '');
  } catch {
    return true;
  }
}

export function guardRequest(input: GuardInput, settings: GuardSettings): GuardResult {
  const hostname = input.hostname.toLowerCase().replace(/\.$/, '');
  // Cloudflare's headers are trusted only when the setting is on AND the request
  // came from this machine. A direct outside connection could fake them.
  const trusted = settings.behindCloudflare && isLoopback(input.clientAddress);
  const cfIp = input.headers.get('cf-connecting-ip')?.trim() ?? '';
  const forwardedProto = input.headers.get('x-forwarded-proto')?.split(',')[0]?.trim().toLowerCase();
  return {
    allowed: settings.allowedHosts.includes(hostname),
    visitorIp: trusted && isIP(cfIp) ? cfIp : input.clientAddress,
    secure: trusted && forwardedProto === 'https',
    noindex: !PUBLIC_HOSTS.includes(hostname),
  };
}

/**
 * Headers on every page and endpoint answer (master audit, 2026-12-08). No other site may
 * show ours in a frame; forms may only post to us, and Buy's redirect to Stripe Checkout
 * (form-action also covers redirects); the browser may not guess file types; other sites
 * only learn our domain from links, never full addresses. A page that set its own value
 * (the order page's no-referrer) keeps it.
 * Scripts (Module 13): only files from this site run (script-src 'self'): no script
 * written into a page, no onclick= attributes, no other site's scripts. Our scripts are
 * files in /_astro/ (astro.config.mjs). The JSON-LD blocks for search engines are data
 * (type="application/ld+json"), which browsers never run, so this rule does not touch them.
 */
export const SECURITY_HEADERS: Readonly<Record<string, string>> = {
  'Content-Security-Policy':
    "script-src 'self'; script-src-attr 'none'; frame-ancestors 'none'; base-uri 'self'; object-src 'none'; form-action 'self' https://checkout.stripe.com",
  'X-Frame-Options': 'DENY',
  'X-Content-Type-Options': 'nosniff',
  'Referrer-Policy': 'strict-origin-when-cross-origin',
};

/** Adds SECURITY_HEADERS to a response, keeping any the page set itself. */
/**
 * Astro's built-in endpoints the site never uses. /_image resizes and re-encodes any of our
 * images on request, so anyone could make the server burn CPU; /_server-islands serves
 * page parts we don't have. Both answer 404 (second pre-launch audit, 2026-12-10).
 */
const UNUSED_BUILT_INS = ['/_image', '/_server-islands'];
export function isUnusedBuiltIn(pathname: string): boolean {
  const p = pathname.toLowerCase();
  return UNUSED_BUILT_INS.some((b) => p === b || p.startsWith(`${b}/`));
}

/**
 * Methods the server never hands to Astro. Node's Request refuses them, so the adapter
 * answered 500 and wrote a long error to the log for each one: an easy way to flood the log
 * (second pre-launch audit, 2026-12-10). src/start.ts answers these itself (405).
 */
export const REFUSED_METHODS: readonly string[] = ['TRACE', 'TRACK', 'CONNECT'];

/** The 405 answer for a refused method, or undefined if the method is fine. */
export function refusedMethod(method: string | undefined): { status: number; headers: Record<string, string>; body: string } | undefined {
  if (!REFUSED_METHODS.includes((method ?? '').toUpperCase())) return undefined;
  const headers = new Headers({ Allow: 'GET, HEAD, POST', 'Content-Type': 'text/plain; charset=utf-8', 'X-Robots-Tag': 'noindex' });
  addSecurityHeaders(headers);
  return { status: 405, headers: Object.fromEntries(headers), body: 'Method not allowed.\n' };
}

export function addSecurityHeaders(headers: Headers): void {
  for (const [name, value] of Object.entries(SECURITY_HEADERS)) if (!headers.has(name)) headers.set(name, value);
}
