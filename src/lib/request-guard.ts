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
