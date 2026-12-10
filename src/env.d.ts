// Values src/middleware.ts puts on every request, for pages and endpoints to read.
declare namespace App {
  interface Locals {
    /** The visitor's real address (CF-Connecting-IP when behind the tunnel). */
    visitorIp: string;
    /** true when the visitor reached Cloudflare over https. */
    secure: boolean;
    /** The logged-in team account, set by the middleware on /team and /api/team addresses only. */
    account?: import('./lib/auth.ts').Account;
  }
}
