// /sitemap.xml: every public page of surronking.com (src/lib/seo.ts), with the
// date its content last really changed: the newest commit touching the page's
// own file or the data it shows. Made once at build time (prerender), where Git
// is at hand; if Git can't be asked, the date is left out rather than guessed.
import type { APIRoute } from 'astro';
import { execFileSync } from 'node:child_process';
import { publicPages, sitemapXml } from '../lib/seo.ts';

export const prerender = true;

const SHARED = ['src/data/products.ts', 'src/data/policies.ts', 'src/lib/help.ts', 'src/lib/specs.ts'];
const pageFile = (path: string) =>
  path === '/' ? 'src/pages/index.astro' : path.startsWith('/bikes/') ? 'src/pages/bikes/[slug].astro' : `src/pages${path}.astro`;

function lastChanged(files: string[]): string | undefined {
  try {
    const date = execFileSync('git', ['log', '-1', '--format=%cs', '--', ...files], { encoding: 'utf8' }).trim();
    return /^\d{4}-\d{2}-\d{2}$/.test(date) ? date : undefined;
  } catch {
    return undefined;
  }
}

export const GET: APIRoute = () =>
  new Response(sitemapXml(publicPages.map((p) => ({ path: p.path, lastmod: lastChanged([pageFile(p.path), ...SHARED]) }))), {
    headers: { 'Content-Type': 'application/xml; charset=utf-8' },
  });
