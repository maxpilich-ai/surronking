import type { APIRoute } from 'astro';
import { checkDatabase, getDatabase } from '../lib/db.ts';

const plain = { 'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': 'no-store' };

// Answers "ok" when the server is running AND the database can be read.
// On a problem it answers 503 with a short message; the details go to the
// server's own log, never to the visitor.
export const GET: APIRoute = () => {
  try {
    checkDatabase(getDatabase());
    return new Response('ok', { headers: plain });
  } catch (error) {
    console.error('healthz: database check failed:', error);
    return new Response('database unavailable', { status: 503, headers: plain });
  }
};
