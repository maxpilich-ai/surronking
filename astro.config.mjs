// @ts-check
import { defineConfig, fontProviders } from 'astro/config';
import node from '@astrojs/node';

// No settings are written here. They come from the environment when the
// program starts (see .env.example). The same build runs as dev, stage or live.
export default defineConfig({
  output: 'server',
  adapter: node({ mode: 'standalone' }),
  // Astro's own forged-form check compares the browser's Origin with
  // "http://localhost:8080" behind the Cloudflare Tunnel, so it would refuse our
  // own forms in older browsers. src/middleware.ts does the check instead
  // (isCrossSiteSubmission in src/lib/request-guard.ts, tested).
  security: { checkOrigin: false },
  // The one font (design plan, Module 8). Downloaded once at build time and
  // served from this site, so visitors never contact a font service.
  fonts: [
    {
      provider: fontProviders.fontsource(),
      name: 'Inter',
      cssVariable: '--font-inter',
      weights: [400, 500, 600],
      styles: ['normal'],
      subsets: ['latin'],
      fallbacks: ['system-ui', 'sans-serif'],
      // No swap after the page shows (real-world audit, 2026-12-10): on a slow first visit the
      // fallback stays for that page, so a heading never rewraps and the page never jumps. The
      // font is preloaded, so on a normal connection Inter is there from the start.
      display: 'optional',
    },
  ],
  // Every script goes to the browser as its own file in /_astro/, never written into
  // the page, so the content security policy can say "scripts from this site only"
  // (script-src 'self', src/lib/request-guard.ts; Module 13). Astro would otherwise
  // copy small scripts into the page. Other files keep Astro's normal rule (undefined).
  vite: {
    build: { assetsInlineLimit: (/** @type {string} */ file) => (file.endsWith('.js') ? false : undefined) },
  },
  // The dev-only toolbar would cover the review screenshots (notes/2026-12-07-design/).
  devToolbar: { enabled: false },
  // Only used by `npm run dev`. The built server reads HOST and PORT itself.
  server: {
    host: process.env.HOST || undefined,
    port: process.env.PORT ? Number(process.env.PORT) : undefined,
  },
});
