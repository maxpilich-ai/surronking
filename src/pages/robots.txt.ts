// /robots.txt: points crawlers to the sitemap and keeps them out of private
// addresses (src/lib/seo.ts). Made once at build time.
import type { APIRoute } from 'astro';
import { robotsTxt } from '../lib/seo.ts';

export const prerender = true;

export const GET: APIRoute = () => new Response(robotsTxt(), { headers: { 'Content-Type': 'text/plain; charset=utf-8' } });
