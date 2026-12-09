// /llms.txt: a plain summary of the store for AI assistants (src/lib/seo.ts). Made at build time.
import type { APIRoute } from 'astro';
import { llmsTxt } from '../lib/seo.ts';

export const prerender = true;

export const GET: APIRoute = () => new Response(llmsTxt(), { headers: { 'Content-Type': 'text/plain; charset=utf-8' } });
