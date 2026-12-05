import type { APIRoute } from 'astro';

// Answers "ok" when the server is running. Step 3 adds a database check.
export const GET: APIRoute = () =>
  new Response('ok', { headers: { 'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': 'no-store' } });
