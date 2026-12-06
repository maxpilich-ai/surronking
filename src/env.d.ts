// Values src/middleware.ts puts on every request, for pages and endpoints to read.
declare namespace App {
  interface Locals {
    /** The visitor's real address (CF-Connecting-IP when behind the tunnel). */
    visitorIp: string;
    /** true when the visitor reached Cloudflare over https. */
    secure: boolean;
  }
}
