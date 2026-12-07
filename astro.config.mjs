// @ts-check
import { defineConfig } from 'astro/config';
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
  // Only used by `npm run dev`. The built server reads HOST and PORT itself.
  server: {
    host: process.env.HOST || undefined,
    port: process.env.PORT ? Number(process.env.PORT) : undefined,
  },
});
